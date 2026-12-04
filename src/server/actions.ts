'use server';

import { revalidatePath } from 'next/cache';
import crypto from 'node:crypto';
import { z } from 'zod';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { auth, signOut } from '@/auth';
import { requireUser } from '@/lib/session';
import { communitySchema, needFormErrorCode, needSchema, slugify } from '@/lib/validation';
import { communityErrorCode } from '@/lib/messages';
import { awardBadge } from '@/server/badges';
import { parseDateInput, parseDateTimeInput } from '@/lib/dates';
import { appLink, getNotificationSettings, notifyUser } from '@/lib/notifications';
import {
  canCommitToNeed,
  canDiscussNeed,
  canEditNeed,
  getApprovedMembership,
  isCommunityManager,
  needsReviewAfterEdit,
} from '@/lib/access';

export async function acceptTerms(formData: FormData) {
  const session = await auth();
  if (!session?.user) redirect('/connexion');
  if (formData.get('terms') !== 'on') redirect('/app/bienvenue?erreur=cgu');
  await prisma.user.update({
    where: { id: session.user.id },
    data: {
      termsAcceptedAt: new Date(),
      sensitiveConsentAt: formData.get('sensitive') === 'on' ? new Date() : null,
    },
  });
  redirect('/app');
}
async function notifyCommitment(
  need: { id: string; title: string; authorId: string },
  volunteerId: string,
) {
  const [settings, volunteer] = await Promise.all([
    getNotificationSettings(),
    prisma.user.findUnique({ where: { id: volunteerId }, select: { name: true } }),
  ]);
  await Promise.all([
    notifyUser(
      volunteerId,
      'notifyMissionAccepted',
      `Votre engagement pour « ${need.title} »`,
      `Bonjour ${volunteer?.name ?? ''},\n\nVotre engagement pour la mission « ${need.title} » a bien été enregistré.${appLink(`/app/besoins/${need.id}`)}`,
      settings,
    ),
    notifyUser(
      need.authorId,
      'notifyMissionAccepted',
      `Un bénévole rejoint « ${need.title} »`,
      `${volunteer?.name ?? 'Un bénévole'} a rejoint votre mission « ${need.title} ».${appLink(`/app/besoins/${need.id}`)}`,
      settings,
    ),
  ]);
}

type CommitResult = 'created' | 'already' | 'full';

/**
 * Crée l'engagement de manière atomique : la ligne du besoin est verrouillée
 * (SELECT … FOR UPDATE) le temps de compter les places, ce qui empêche deux
 * bénévoles simultanés de dépasser `slots`.
 */
async function commitAtomically(userId: string, needId: string): Promise<CommitResult> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ slots: number }[]>`
      SELECT "slots" FROM "Need" WHERE "id" = ${needId} AND "status" = 'PUBLISHED' FOR UPDATE`;
    if (locked.length === 0) return 'full';
    const existing = await tx.commitment.findUnique({
      where: { userId_needId: { userId, needId } },
      select: { id: true },
    });
    if (existing) return 'already';
    const taken = await tx.commitment.count({ where: { needId } });
    if (taken >= locked[0].slots) return 'full';
    await tx.commitment.create({ data: { userId, needId } });
    return 'created';
  });
}

/**
 * « J'aide ! » (RIGHT) ou « Passer » (LEFT), depuis le fil ou la fiche du besoin.
 * Redirige vers la page d'origine avec un message (`?ok=engage`, `?erreur=complet`…).
 */
export async function swipe(needId: string, direction: 'LEFT' | 'RIGHT', from: 'fil' | 'fiche') {
  const user = await requireUser();
  const back = from === 'fiche' ? `/app/besoins/${encodeURIComponent(needId)}` : '/app';
  const need = await prisma.need.findUnique({ where: { id: needId } });
  if (!need || !(await canCommitToNeed(user, need))) redirect(`${back}?erreur=indisponible`);

  if (direction === 'RIGHT') {
    const result = await commitAtomically(user.id, needId);
    // Mission complète : on n'enregistre pas le « oui », le besoin reste dans le fil.
    if (result === 'full') redirect(`${back}?erreur=complet`);
    if (result === 'created') {
      await awardBadge(user.id, 'FIRST_YES');
      await notifyCommitment(need, user.id);
    }
  }

  await prisma.swipe.upsert({
    where: { userId_needId: { userId: user.id, needId } },
    update: { direction },
    create: { userId: user.id, needId, direction },
  });
  revalidatePath('/app/mes-engagements');
  revalidatePath('/app');
  revalidatePath(`/app/besoins/${needId}`);
  if (direction === 'RIGHT') redirect(`${back}?ok=engage`);
  // « Passer » : le fil propose aussitôt d'annuler (?passe=<id>).
  redirect(from === 'fil' ? `/app?passe=${encodeURIComponent(needId)}` : back);
}
/** Remet dans le fil une mission passée (bouton « Annuler » du fil ou liste « Missions passées »). */
export async function unskip(needId: string, from: 'fil' | 'liste') {
  const user = await requireUser();
  // Seul un « Passer » s'annule ici : un engagement se retire depuis « Mes engagements ».
  await prisma.swipe.deleteMany({ where: { userId: user.id, needId, direction: 'LEFT' } });
  revalidatePath('/app');
  revalidatePath('/app/missions-passees');
  redirect(`${from === 'liste' ? '/app/missions-passees' : '/app'}?ok=remise`);
}
export async function withdraw(needId: string) {
  const user = await requireUser();
  const { count } = await prisma.commitment.deleteMany({
    where: { userId: user.id, needId, completedAt: null },
  });
  if (count > 0) {
    // Le besoin redevient proposable dans le fil après un désistement.
    await prisma.swipe.deleteMany({ where: { userId: user.id, needId } });
    const need = await prisma.need.findUnique({
      where: { id: needId },
      select: {
        title: true,
        authorId: true,
        slots: true,
        _count: { select: { commitments: true } },
      },
    });
    const volunteer = await prisma.user.findUnique({
      where: { id: user.id },
      select: { name: true },
    });
    if (need && need.authorId !== user.id)
      await notifyUser(
        need.authorId,
        'notifyWithdrawal',
        `Désistement pour « ${need.title} »`,
        `${volunteer?.name ?? 'Un bénévole'} s’est désisté de votre mission « ${need.title} ». Inscrits : ${need._count.commitments}/${need.slots}.${appLink(`/app/besoins/${needId}`)}`,
      );
  }
  revalidatePath('/app/mes-engagements');
  revalidatePath('/app');
  revalidatePath(`/app/besoins/${needId}`);
}
export async function createNeed(formData: FormData) {
  const user = await requireUser();
  const parsed = needSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    redirect(`/app/besoins/nouveau?erreur=formulaire&detail=${needFormErrorCode(parsed.error)}`);
  const d = parsed.data;
  let communityId: string | null = null;
  let status: 'PUBLISHED' | 'PENDING' = 'PUBLISHED';
  if (d.communityId) {
    const member = await getApprovedMembership(user.id, d.communityId);
    if (!member) redirect('/app/besoins/nouveau?erreur=formulaire&detail=communaute');
    communityId = d.communityId;
    status = member.role === 'MEMBER' ? 'PENDING' : 'PUBLISHED';
  }
  await prisma.need.create({
    data: {
      title: d.title,
      description: d.description,
      category: d.category,
      points: d.points,
      city: d.city || null,
      startsAt: parseDateTimeInput(d.startsAt),
      slots: d.slots,
      minSlots: d.minSlots ? Number(d.minSlots) : null,
      recurrence: d.recurrence,
      recurrenceEnd: parseDateInput(d.recurrenceEnd),
      authorId: user.id,
      communityId,
      status,
    },
  });
  await awardBadge(user.id, 'ASKER');
  redirect(`/app/mes-besoins?ok=${status === 'PENDING' ? 'attente' : 'publie'}`);
}
export async function reviewNeed(needId: string, approve: boolean) {
  const user = await requireUser();
  const need = await prisma.need.findUnique({ where: { id: needId } });
  if (!need?.communityId || need.status !== 'PENDING') return;
  if (user.role !== 'ADMIN' && !(await isCommunityManager(user.id, need.communityId))) return;
  const { count } = await prisma.need.updateMany({
    where: { id: needId, status: 'PENDING' },
    data: { status: approve ? 'PUBLISHED' : 'REJECTED', reviewedById: user.id },
  });
  // Seul le passage effectif d'un statut à l'autre prévient l'auteur (pas de doublon sur un double clic).
  if (count > 0)
    await notifyUser(
      need.authorId,
      'notifyNeedReviewed',
      approve
        ? `Votre besoin « ${need.title} » est publié`
        : `Votre besoin « ${need.title} » n’a pas été retenu`,
      (approve
        ? `Les responsables de la communauté ont validé votre besoin « ${need.title} » : il est maintenant visible et les bénévoles peuvent s’y engager.`
        : `Les responsables de la communauté n’ont pas retenu votre besoin « ${need.title} ». Vous pouvez le modifier : il leur sera de nouveau soumis.`) +
        appLink(`/app/besoins/${needId}`),
    );
  revalidatePath(`/app/communautes/${need.communityId}`);
  revalidatePath('/app/mes-besoins');
  revalidatePath('/app');
}
export async function confirmCommitment(commitmentId: string) {
  const user = await requireUser();
  const c = await prisma.commitment.findUnique({
    where: { id: commitmentId },
    include: { need: true },
  });
  if (!c || c.completedAt) return;
  const allowed =
    c.need.authorId === user.id ||
    user.role === 'ADMIN' ||
    (c.need.communityId ? await isCommunityManager(user.id, c.need.communityId) : false);
  if (!allowed) return;
  // updateMany conditionnel : un double clic ne peut pas créditer les points deux fois.
  const confirmed = await prisma.$transaction(async (tx) => {
    const { count } = await tx.commitment.updateMany({
      where: { id: c.id, completedAt: null },
      data: { completedAt: new Date() },
    });
    if (count === 0) return false;
    await tx.user.update({
      where: { id: c.userId },
      data: { points: { increment: c.need.points } },
    });
    return true;
  });
  if (!confirmed) return;
  const done = await prisma.commitment.count({
    where: { userId: c.userId, completedAt: { not: null } },
  });
  await awardBadge(c.userId, 'FIRST_DONE');
  if (done >= 5) await awardBadge(c.userId, 'FIVE_DONE');
  revalidatePath('/app/mes-besoins');
}
export async function closeNeed(needId: string) {
  const user = await requireUser();
  await prisma.need.updateMany({
    where: { id: needId, authorId: user.id },
    data: { status: 'DONE' },
  });
  revalidatePath('/app/mes-besoins');
}
export async function createCommunity(formData: FormData) {
  const user = await requireUser();
  const parsed = communitySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/app/communautes?erreur=${communityErrorCode(parsed.error)}`);
  const base = slugify(parsed.data.name) || 'communaute';
  const slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  const community = await prisma.community.create({
    data: {
      name: parsed.data.name,
      description: parsed.data.description || null,
      city: parsed.data.city || null,
      latitude: parsed.data.latitude ?? null,
      longitude: parsed.data.longitude ?? null,
      slug,
      visibility: 'PUBLIC',
      accessCodeRequired: false,
      memberApprovalRequired: false,
      members: { create: { userId: user.id, role: 'OWNER' } },
    },
  });
  await awardBadge(user.id, 'BUILDER');
  revalidatePath('/app/communautes');
  redirect(`/app/communautes/${community.id}?ok=communaute-creee`);
}
export async function joinCommunity(formData: FormData) {
  const user = await requireUser();
  const code = String(formData.get('code') ?? '').trim();
  const community = await prisma.community.findUnique({ where: { inviteCode: code } });
  if (!community) redirect('/app/communautes?erreur=code');
  const membership = await prisma.membership.upsert({
    where: { userId_communityId: { userId: user.id, communityId: community.id } },
    update: {},
    create: {
      userId: user.id,
      communityId: community.id,
      approved: !community.memberApprovalRequired,
    },
  });
  revalidatePath('/app/communautes');
  redirect(
    `/app/communautes/${community.id}?ok=${membership.approved ? 'bienvenue' : 'demande-envoyee'}`,
  );
}
/** Adhésion directe à une communauté publique qui n'exige pas de code d'accès. */
export async function joinPublicCommunity(communityId: string) {
  const user = await requireUser();
  const community = await prisma.community.findUnique({ where: { id: communityId } });
  if (!community || community.visibility !== 'PUBLIC' || community.accessCodeRequired)
    redirect('/app/communautes?erreur=adhesion');
  const membership = await prisma.membership.upsert({
    where: { userId_communityId: { userId: user.id, communityId } },
    update: {},
    create: { userId: user.id, communityId, approved: !community.memberApprovalRequired },
  });
  revalidatePath('/app/communautes');
  redirect(
    `/app/communautes/${communityId}?ok=${membership.approved ? 'bienvenue' : 'demande-envoyee'}`,
  );
}
export async function setMemberRole(membershipId: string, role: 'MEMBER' | 'MANAGER') {
  const user = await requireUser();
  const m = await prisma.membership.findUnique({ where: { id: membershipId } });
  if (!m || m.role === 'OWNER') return;
  const me = await prisma.membership.findUnique({
    where: { userId_communityId: { userId: user.id, communityId: m.communityId } },
  });
  if (me?.role !== 'OWNER' && user.role !== 'ADMIN') return;
  await prisma.membership.update({ where: { id: membershipId }, data: { role } });
  revalidatePath('/app/communautes');
}
export async function leaveCommunity(communityId: string) {
  const user = await requireUser();
  const m = await prisma.membership.findUnique({
    where: { userId_communityId: { userId: user.id, communityId } },
  });
  if (!m || m.role === 'OWNER') return;
  await prisma.membership.delete({ where: { id: m.id } });
  revalidatePath('/app/communautes');
  revalidatePath(`/app/communautes/${communityId}`);
}
export async function updateProfile(formData: FormData) {
  const user = await requireUser();
  const firstName =
    String(formData.get('firstName') ?? '')
      .trim()
      .slice(0, 60) || null;
  const lastName =
    String(formData.get('lastName') ?? '')
      .trim()
      .slice(0, 60) || null;
  const displayName = [firstName, lastName].filter(Boolean).join(' ').trim();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      firstName,
      lastName,
      ...(displayName ? { name: displayName } : {}),
      bio:
        String(formData.get('bio') ?? '')
          .trim()
          .slice(0, 280) || null,
      city:
        String(formData.get('city') ?? '')
          .trim()
          .slice(0, 80) || null,
      // Cases à cocher : absentes du formulaire quand elles sont décochées.
      showOnLeaderboard: formData.get('leaderboard') === 'on',
      emailNotificationsEnabled: formData.get('emailNotifications') === 'on',
    },
  });
  revalidatePath('/app/profil');
}
export async function deleteAccount() {
  const user = await requireUser();
  await prisma.user.delete({ where: { id: user.id } });
  await signOut({ redirectTo: '/?compte=supprime' });
}
export async function logout() {
  await signOut({ redirectTo: '/' });
}
async function requireCommunityManager(communityId: string) {
  const user = await requireUser();
  if (user.role !== 'ADMIN' && !(await isCommunityManager(user.id, communityId)))
    throw new Error('Accès non autorisé');
  return user;
}
export async function updateCommunity(communityId: string, formData: FormData) {
  await requireCommunityManager(communityId);
  const parsed = communitySchema
    .extend({
      visibility: z.enum(['PUBLIC', 'PRIVATE']),
      accessCodeRequired: z.coerce.boolean().default(false),
      memberApprovalRequired: z.coerce.boolean().default(false),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    redirect(
      `/app/communautes/${communityId}/parametres?erreur=${communityErrorCode(parsed.error)}`,
    );
  await prisma.community.update({
    where: { id: communityId },
    data: {
      name: parsed.data.name,
      description: parsed.data.description || null,
      city: parsed.data.city || null,
      latitude: parsed.data.latitude ?? null,
      longitude: parsed.data.longitude ?? null,
      visibility: parsed.data.visibility,
      accessCodeRequired: parsed.data.accessCodeRequired,
      memberApprovalRequired: parsed.data.memberApprovalRequired,
    },
  });
  revalidatePath(`/app/communautes/${communityId}`);
  revalidatePath(`/app/communautes/${communityId}/parametres`);
  redirect(`/app/communautes/${communityId}/parametres?ok=parametres`);
}
export async function regenerateCommunityCode(communityId: string) {
  await requireCommunityManager(communityId);
  await prisma.community.update({
    where: { id: communityId },
    data: { inviteCode: crypto.randomUUID() },
  });
  revalidatePath(`/app/communautes/${communityId}/parametres`);
}
export async function approveMember(membershipId: string) {
  const m = await prisma.membership.findUniqueOrThrow({ where: { id: membershipId } });
  await requireCommunityManager(m.communityId);
  const { count } = await prisma.membership.updateMany({
    where: { id: membershipId, approved: false },
    data: { approved: true },
  });
  if (count > 0) {
    const community = await prisma.community.findUnique({
      where: { id: m.communityId },
      select: { name: true },
    });
    await notifyUser(
      m.userId,
      'notifyMembershipApproved',
      `Bienvenue dans « ${community?.name ?? 'la communauté'} »`,
      `Votre demande d’adhésion à « ${community?.name ?? 'la communauté'} » a été acceptée. Vous pouvez maintenant voir ses besoins et vous y engager.${appLink(`/app/communautes/${m.communityId}`)}`,
    );
  }
  revalidatePath(`/app/communautes/${m.communityId}/parametres`);
}
export async function removeMember(membershipId: string) {
  const m = await prisma.membership.findUniqueOrThrow({ where: { id: membershipId } });
  await requireCommunityManager(m.communityId);
  if (m.role !== 'OWNER') await prisma.membership.delete({ where: { id: m.id } });
  revalidatePath(`/app/communautes/${m.communityId}/parametres`);
}
export async function deleteCommunity(communityId: string) {
  const user = await requireUser();
  const m = await prisma.membership.findUnique({
    where: { userId_communityId: { userId: user.id, communityId } },
  });
  if (!m || (m.role !== 'OWNER' && user.role !== 'ADMIN')) throw new Error('Accès non autorisé');
  await prisma.community.delete({ where: { id: communityId } });
  redirect('/app/communautes');
}
export async function sendMessage(needId: string, formData: FormData) {
  const user = await requireUser();
  const need = await prisma.need.findUnique({ where: { id: needId } });
  if (!need || !(await canDiscussNeed(user, need))) return;
  const content = String(formData.get('content') ?? '')
    .trim()
    .slice(0, 2000);
  if (!content) return;
  await prisma.message.create({ data: { needId, authorId: user.id, content } });
  revalidatePath(`/app/besoins/${needId}`);
  revalidatePath('/app/discussions');
}
export async function updateNeed(needId: string, formData: FormData) {
  const user = await requireUser();
  const need = await prisma.need.findUnique({ where: { id: needId } });
  if (!need || !(await canEditNeed(user, need))) return;
  const parsed = needSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    redirect(
      `/app/besoins/${needId}/modifier?erreur=formulaire&detail=${needFormErrorCode(parsed.error)}`,
    );
  const d = parsed.data;
  const startsAt = parseDateTimeInput(d.startsAt);
  // Nouvelle date : les rappels déjà envoyés pour l'ancienne date doivent repartir.
  const dateChanged = (startsAt?.getTime() ?? null) !== (need.startsAt?.getTime() ?? null);
  const backToReview = await needsReviewAfterEdit(user, need);
  await prisma.$transaction([
    prisma.need.update({
      where: { id: needId },
      data: {
        title: d.title,
        description: d.description,
        category: d.category,
        points: d.points,
        city: d.city || null,
        startsAt,
        slots: d.slots,
        minSlots: d.minSlots ? Number(d.minSlots) : null,
        recurrence: d.recurrence,
        recurrenceEnd: parseDateInput(d.recurrenceEnd),
        ...(dateChanged ? { lowTurnoutAlertSentAt: null } : {}),
        ...(backToReview ? { status: 'PENDING', reviewedById: null } : {}),
      },
    }),
    ...(dateChanged
      ? [prisma.commitment.updateMany({ where: { needId }, data: { reminderSentAt: null } })]
      : []),
  ]);
  if (need.authorId !== user.id)
    await notifyNeedEdited({ ...need, title: d.title }, need.title, user.id, backToReview);
  revalidatePath(`/app/besoins/${needId}`);
  revalidatePath('/app/mes-besoins');
  if (backToReview) {
    revalidatePath('/app');
    revalidatePath(`/app/communautes/${need.communityId}`);
  }
  redirect(`/app/besoins/${needId}?ok=${backToReview ? 'modifie-attente' : 'modifie'}`);
}

/** Prévient l'auteur qu'un responsable ou un administrateur a modifié son besoin. */
async function notifyNeedEdited(
  need: { id: string; title: string; authorId: string },
  previousTitle: string,
  editorId: string,
  backToReview: boolean,
) {
  const editor = await prisma.user.findUnique({ where: { id: editorId }, select: { name: true } });
  await notifyUser(
    need.authorId,
    'notifyNeedEdited',
    `Votre besoin « ${need.title} » a été modifié`,
    `${editor?.name ?? 'Un responsable'} a modifié votre besoin « ${need.title} »` +
      (previousTitle !== need.title ? ` (auparavant « ${previousTitle} »).` : '.') +
      (backToReview
        ? ' Il est de nouveau soumis à la validation des responsables de la communauté.'
        : '') +
      appLink(`/app/besoins/${need.id}`),
  );
}

import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

/**
 * Règles d'accès centralisées.
 *
 * Un besoin est « visible » par un utilisateur quand il est publié et :
 * - qu'il n'appartient à aucune communauté (besoin public), ou
 * - que sa communauté est publique, ou
 * - que l'utilisateur est membre approuvé de sa communauté.
 *
 * L'auteur, les bénévoles engagés, les responsables approuvés de la communauté
 * et les administrateurs voient le besoin quel que soit son statut.
 */

type Viewer = { id: string; role?: string | null };

export function isAdminUser(user: Viewer) {
  return user.role === 'ADMIN';
}

/** Filtre Prisma : besoins publiés visibles par l'utilisateur. */
export function visiblePublishedNeedsWhere(userId: string): Prisma.NeedWhereInput {
  return {
    status: 'PUBLISHED',
    OR: [
      { communityId: null },
      { community: { visibility: 'PUBLIC' } },
      { community: { members: { some: { userId, approved: true } } } },
    ],
  };
}

export async function getApprovedMembership(userId: string, communityId: string) {
  const membership = await prisma.membership.findUnique({
    where: { userId_communityId: { userId, communityId } },
  });
  return membership?.approved ? membership : null;
}

export async function isCommunityManager(userId: string, communityId: string) {
  const membership = await getApprovedMembership(userId, communityId);
  return membership?.role === 'MANAGER' || membership?.role === 'OWNER';
}

type NeedForAccess = {
  id: string;
  status: string;
  authorId: string;
  communityId: string | null;
};

/** Accès « privilégié » : auteur, admin ou responsable de la communauté. */
async function hasPrivilegedAccess(user: Viewer, need: NeedForAccess) {
  if (need.authorId === user.id || isAdminUser(user)) return true;
  return need.communityId ? isCommunityManager(user.id, need.communityId) : false;
}

async function isCommitted(userId: string, needId: string) {
  const commitment = await prisma.commitment.findUnique({
    where: { userId_needId: { userId, needId } },
    select: { id: true },
  });
  return Boolean(commitment);
}

/** Besoin pas encore commencé (ou sans date) : on peut encore s'y engager. */
export function notStartedWhere(now = new Date()): Prisma.NeedWhereInput {
  return { OR: [{ startsAt: null }, { startsAt: { gt: now } }] };
}

/** Besoin publié et visible pour cet utilisateur (public, ou dans une de ses communautés). */
async function isVisiblePublished(
  user: Viewer,
  need: NeedForAccess,
  extra?: Prisma.NeedWhereInput,
) {
  if (need.status !== 'PUBLISHED') return false;
  const visible = await prisma.need.count({
    where: { id: need.id, AND: [visiblePublishedNeedsWhere(user.id), extra ?? {}] },
  });
  return visible > 0;
}

/**
 * Un utilisateur peut-il s'engager sur ce besoin (hors question des places) ?
 * Pas sur le sien, et plus une fois la date passée.
 */
export async function canCommitToNeed(user: Viewer, need: NeedForAccess) {
  if (need.authorId === user.id) return false;
  return isVisiblePublished(user, need, notStartedWhere());
}

/** Un utilisateur peut-il consulter la fiche de ce besoin ? (même une fois la date passée) */
export async function canViewNeed(user: Viewer, need: NeedForAccess) {
  if (await hasPrivilegedAccess(user, need)) return true;
  if (await isCommitted(user.id, need.id)) return true;
  return isVisiblePublished(user, need);
}

/** Un utilisateur peut-il lire et écrire dans la discussion de ce besoin ? */
export async function canDiscussNeed(user: Viewer, need: NeedForAccess) {
  if (await hasPrivilegedAccess(user, need)) return true;
  return isCommitted(user.id, need.id);
}

/**
 * Qui peut modifier un besoin : son auteur, les administrateurs et les responsables
 * (OWNER / MANAGER approuvés) de sa communauté.
 */
export async function canEditNeed(user: Viewer, need: NeedForAccess) {
  return hasPrivilegedAccess(user, need);
}

/**
 * Après modification, le besoin doit-il repasser en validation ?
 * - un besoin hors communauté : jamais ;
 * - un besoin refusé : toujours, quel que soit l'auteur de la modification
 *   (c'est une nouvelle soumission, qui revient dans la file « Besoins à valider ») ;
 * - un besoin publié : seulement si la modification vient d'un simple membre ;
 *   celle d'un administrateur ou d'un responsable de la communauté ne demande pas de revalidation.
 */
export async function needsReviewAfterEdit(
  editor: Viewer,
  need: { status: string; communityId: string | null },
) {
  if (!need.communityId) return false;
  if (need.status === 'REJECTED') return true;
  if (need.status !== 'PUBLISHED') return false;
  if (isAdminUser(editor)) return false;
  return !(await isCommunityManager(editor.id, need.communityId));
}

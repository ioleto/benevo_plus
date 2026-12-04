import { describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import {
  confirmCommitment,
  createNeed,
  joinPublicCommunity,
  reviewNeed,
  sendMessage,
  swipe,
  updateNeed,
  withdraw,
} from '@/server/actions';
import { act, as } from './context';
import { addMember, makeCommunity, makeNeed, makeUser, needForm } from './fixtures';

const needOf = (id: string) => prisma.need.findUniqueOrThrow({ where: { id } });

describe('swipe (« J’aide ! »)', () => {
  it('des engagements simultanés ne dépassent jamais le nombre de places', async () => {
    const author = await makeUser();
    const needId = await makeNeed({ authorId: author.id, slots: 2 });
    const volunteers = await Promise.all(Array.from({ length: 8 }, () => makeUser()));

    await Promise.all(volunteers.map((v) => act(v, () => swipe(needId, 'RIGHT', 'fil'))));

    expect(await prisma.commitment.count({ where: { needId } })).toBe(2);
    // Les refusés faute de place n'ont pas de « oui » enregistré : le besoin reste dans leur fil.
    expect(await prisma.swipe.count({ where: { needId } })).toBe(2);
  });

  it("ne crée rien sur un besoin d'une communauté privée pour un non-membre", async () => {
    const author = await makeUser();
    const outsider = await makeUser();
    const priv = await makeCommunity({ visibility: 'PRIVATE' });
    const needId = await makeNeed({ authorId: author.id, communityId: priv });
    await act(outsider, () => swipe(needId, 'RIGHT', 'fil'));
    expect(await prisma.commitment.count({ where: { needId } })).toBe(0);
  });

  it('ne crée rien sur un besoin en attente de validation', async () => {
    const author = await makeUser();
    const user = await makeUser();
    const needId = await makeNeed({ authorId: author.id, status: 'PENDING' });
    await act(user, () => swipe(needId, 'RIGHT', 'fil'));
    expect(await prisma.commitment.count({ where: { needId } })).toBe(0);
  });

  it('un double clic ne crée qu’un engagement', async () => {
    const author = await makeUser();
    const user = await makeUser();
    const needId = await makeNeed({ authorId: author.id });
    await Promise.all([
      act(user, () => swipe(needId, 'RIGHT', 'fil')),
      act(user, () => swipe(needId, 'RIGHT', 'fil')),
    ]);
    expect(await prisma.commitment.count({ where: { needId } })).toBe(1);
  });
});

describe('withdraw', () => {
  it('supprime l’engagement et le « oui » : le besoin revient dans le fil', async () => {
    const author = await makeUser();
    const user = await makeUser();
    const needId = await makeNeed({ authorId: author.id });
    await act(user, () => swipe(needId, 'RIGHT', 'fil'));
    await as(user, () => withdraw(needId));
    expect(await prisma.commitment.count({ where: { needId } })).toBe(0);
    expect(await prisma.swipe.count({ where: { needId } })).toBe(0);
  });
});

describe('confirmCommitment', () => {
  it('crédite les points une seule fois, même en cas de clics simultanés', async () => {
    const author = await makeUser();
    const volunteer = await makeUser();
    const needId = await makeNeed({ authorId: author.id, points: 15 });
    const c = await prisma.commitment.create({ data: { userId: volunteer.id, needId } });

    await Promise.all([1, 2, 3].map(() => as(author, () => confirmCommitment(c.id))));

    const user = await prisma.user.findUniqueOrThrow({ where: { id: volunteer.id } });
    expect(user.points).toBe(15);
  });

  it("refuse la confirmation par quelqu'un d'autre que l'auteur ou un responsable", async () => {
    const author = await makeUser();
    const volunteer = await makeUser();
    const other = await makeUser();
    const needId = await makeNeed({ authorId: author.id });
    const c = await prisma.commitment.create({ data: { userId: volunteer.id, needId } });
    await as(other, () => confirmCommitment(c.id));
    await as(volunteer, () => confirmCommitment(c.id));
    const after = await prisma.commitment.findUniqueOrThrow({ where: { id: c.id } });
    expect(after.completedAt).toBeNull();
  });
});

describe('createNeed et reviewNeed (modération)', () => {
  it("le besoin d'un MEMBER est en attente, celui d'un responsable est publié", async () => {
    const member = await makeUser();
    const manager = await makeUser();
    const c = await makeCommunity();
    await addMember(member.id, c);
    await addMember(manager.id, c, 'MANAGER');
    await expect(as(member, () => createNeed(needForm({ communityId: c })))).rejects.toThrow(
      'REDIRECT:/app/mes-besoins?ok=attente',
    );
    await expect(as(manager, () => createNeed(needForm({ communityId: c })))).rejects.toThrow(
      'REDIRECT:/app/mes-besoins?ok=publie',
    );
  });

  it('un membre en attente ne peut pas publier dans la communauté', async () => {
    const pending = await makeUser();
    const c = await makeCommunity();
    await addMember(pending.id, c, 'MEMBER', false);
    await expect(as(pending, () => createNeed(needForm({ communityId: c })))).rejects.toThrow(
      'REDIRECT:/app/besoins/nouveau?erreur=formulaire&detail=communaute',
    );
    expect(await prisma.need.count()).toBe(0);
  });

  it('seul un responsable approuvé (ou un admin) peut publier ou refuser', async () => {
    const author = await makeUser();
    const member = await makeUser();
    const pendingManager = await makeUser();
    const manager = await makeUser();
    const c = await makeCommunity();
    await addMember(author.id, c);
    await addMember(member.id, c);
    await addMember(pendingManager.id, c, 'MANAGER', false);
    await addMember(manager.id, c, 'MANAGER');
    const a = await makeNeed({ authorId: author.id, communityId: c, status: 'PENDING' });
    const b = await makeNeed({ authorId: author.id, communityId: c, status: 'PENDING' });

    await as(member, () => reviewNeed(a, true));
    await as(pendingManager, () => reviewNeed(a, true));
    expect((await needOf(a)).status).toBe('PENDING');

    await as(manager, () => reviewNeed(a, true));
    await as(manager, () => reviewNeed(b, false));
    expect(await needOf(a)).toMatchObject({ status: 'PUBLISHED', reviewedById: manager.id });
    expect(await needOf(b)).toMatchObject({ status: 'REJECTED', reviewedById: manager.id });
  });
});

describe('updateNeed', () => {
  it('un MEMBER qui modifie un besoin communautaire publié le renvoie en validation', async () => {
    const member = await makeUser();
    const manager = await makeUser();
    const c = await makeCommunity();
    await addMember(member.id, c);
    await addMember(manager.id, c, 'MANAGER');
    const id = await makeNeed({ authorId: member.id, communityId: c });
    await prisma.need.update({ where: { id }, data: { reviewedById: manager.id } });

    await act(member, () => updateNeed(id, needForm({ title: 'Nouveau contenu' })));

    expect(await needOf(id)).toMatchObject({
      title: 'Nouveau contenu',
      status: 'PENDING',
      reviewedById: null,
    });
  });

  it('un besoin refusé modifié par son auteur repasse en validation, quel que soit son rôle', async () => {
    const member = await makeUser();
    const manager = await makeUser();
    const c = await makeCommunity();
    await addMember(member.id, c);
    await addMember(manager.id, c, 'MANAGER');
    const a = await makeNeed({ authorId: member.id, communityId: c, status: 'REJECTED' });
    const b = await makeNeed({ authorId: manager.id, communityId: c, status: 'REJECTED' });
    await prisma.need.updateMany({ data: { reviewedById: manager.id } });

    await act(member, () => updateNeed(a, needForm()));
    await act(manager, () => updateNeed(b, needForm()));

    expect(await needOf(a)).toMatchObject({ status: 'PENDING', reviewedById: null });
    expect(await needOf(b)).toMatchObject({ status: 'PENDING', reviewedById: null });
  });

  it('un besoin en attente, terminé ou annulé garde son statut', async () => {
    const member = await makeUser();
    const c = await makeCommunity();
    await addMember(member.id, c);
    for (const status of ['PENDING', 'DONE', 'CANCELLED'] as const) {
      const id = await makeNeed({ authorId: member.id, communityId: c, status });
      await act(member, () => updateNeed(id, needForm()));
      expect((await needOf(id)).status).toBe(status);
    }
  });

  it('un responsable qui modifie son besoin le laisse publié', async () => {
    const manager = await makeUser();
    const c = await makeCommunity();
    await addMember(manager.id, c, 'OWNER');
    const id = await makeNeed({ authorId: manager.id, communityId: c });
    await act(manager, () => updateNeed(id, needForm()));
    expect((await needOf(id)).status).toBe('PUBLISHED');
  });

  it('un besoin public (sans communauté) reste publié', async () => {
    const user = await makeUser();
    const id = await makeNeed({ authorId: user.id });
    await act(user, () => updateNeed(id, needForm()));
    expect((await needOf(id)).status).toBe('PUBLISHED');
  });

  it('refuse la modification par un utilisateur sans droit sur le besoin', async () => {
    const author = await makeUser();
    const other = await makeUser();
    const id = await makeNeed({ authorId: author.id });
    await act(other, () => updateNeed(id, needForm({ title: 'Piratage' })));
    expect((await needOf(id)).title).not.toBe('Piratage');
  });

  it('réarme les rappels si la date change, pas sinon', async () => {
    const author = await makeUser();
    const v = await makeUser();
    const startsAt = new Date('2030-01-01T10:00:00Z');
    const id = await makeNeed({ authorId: author.id, startsAt });
    const sent = new Date();
    const c = await prisma.commitment.create({
      data: { userId: v.id, needId: id, reminderSentAt: sent },
    });
    await prisma.need.update({ where: { id }, data: { lowTurnoutAlertSentAt: sent } });

    await act(author, () =>
      // Le navigateur renvoie l'heure de Paris du formulaire pré-rempli : 11:00 pour 10:00 UTC en hiver.
      updateNeed(id, needForm({ startsAt: '2030-01-01T11:00', title: 'Même date' })),
    );
    expect(
      (await prisma.commitment.findUniqueOrThrow({ where: { id: c.id } })).reminderSentAt,
    ).not.toBeNull();
    expect((await needOf(id)).title).toBe('Même date');

    await act(author, () => updateNeed(id, needForm({ startsAt: '2030-01-02T11:00' })));
    expect(
      (await prisma.commitment.findUniqueOrThrow({ where: { id: c.id } })).reminderSentAt,
    ).toBeNull();
    expect((await needOf(id)).lowTurnoutAlertSentAt).toBeNull();
  });
});

describe('adhésion', () => {
  it('rejoint une communauté publique sans code', async () => {
    const user = await makeUser();
    const c = await makeCommunity();
    await expect(as(user, () => joinPublicCommunity(c))).rejects.toThrow(
      `REDIRECT:/app/communautes/${c}`,
    );
    const m = await prisma.membership.findFirstOrThrow({ where: { userId: user.id } });
    expect(m).toMatchObject({ role: 'MEMBER', approved: true });
  });

  it("une demande d'adhésion soumise à validation reste en attente", async () => {
    const user = await makeUser();
    const c = await makeCommunity({ memberApprovalRequired: true });
    await expect(as(user, () => joinPublicCommunity(c))).rejects.toThrow('REDIRECT:');
    const m = await prisma.membership.findFirstOrThrow({ where: { userId: user.id } });
    expect(m.approved).toBe(false);
  });

  it('refuse une communauté privée ou à code', async () => {
    const user = await makeUser();
    const priv = await makeCommunity({ visibility: 'PRIVATE' });
    const coded = await makeCommunity({ accessCodeRequired: true });
    for (const c of [priv, coded])
      await expect(as(user, () => joinPublicCommunity(c))).rejects.toThrow(
        'REDIRECT:/app/communautes?erreur=adhesion',
      );
    expect(await prisma.membership.count()).toBe(0);
  });
});

describe('sendMessage', () => {
  it('seules les personnes autorisées écrivent dans la discussion', async () => {
    const author = await makeUser();
    const committed = await makeUser();
    const outsider = await makeUser();
    const needId = await makeNeed({ authorId: author.id });
    await prisma.commitment.create({ data: { userId: committed.id, needId } });
    const form = (content: string) => {
      const f = new FormData();
      f.set('content', content);
      return f;
    };
    await as(outsider, () => sendMessage(needId, form('intrus')));
    await as(committed, () => sendMessage(needId, form('bonjour')));
    const messages = await prisma.message.findMany({ where: { needId } });
    expect(messages.map((m) => m.content)).toEqual(['bonjour']);
  });
});

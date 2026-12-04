import { describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import {
  canCommitToNeed,
  canDiscussNeed,
  canViewNeed,
  getApprovedMembership,
  isCommunityManager,
  visiblePublishedNeedsWhere,
} from '@/lib/access';
import { addMember, makeCommunity, makeNeed, makeUser } from './fixtures';

const load = (id: string) =>
  prisma.need.findUniqueOrThrow({
    where: { id },
    select: { id: true, status: true, authorId: true, communityId: true },
  });

async function visibleIds(userId: string) {
  const needs = await prisma.need.findMany({
    where: visiblePublishedNeedsWhere(userId),
    select: { id: true },
  });
  return needs.map((n) => n.id).sort();
}

describe('visiblePublishedNeedsWhere (fil)', () => {
  it('montre les besoins publics et ceux des communautés publiques, pas ceux des privées', async () => {
    const author = await makeUser();
    const outsider = await makeUser();
    const pub = await makeCommunity({ visibility: 'PUBLIC' });
    const priv = await makeCommunity({ visibility: 'PRIVATE' });
    const open = await makeNeed({ authorId: author.id });
    const inPub = await makeNeed({ authorId: author.id, communityId: pub });
    await makeNeed({ authorId: author.id, communityId: priv });

    expect(await visibleIds(outsider.id)).toEqual([open, inPub].sort());
  });

  it("montre les besoins d'une communauté privée à ses membres approuvés seulement", async () => {
    const author = await makeUser();
    const member = await makeUser();
    const pending = await makeUser();
    const priv = await makeCommunity({ visibility: 'PRIVATE' });
    await addMember(member.id, priv);
    await addMember(pending.id, priv, 'MANAGER', false);
    const need = await makeNeed({ authorId: author.id, communityId: priv });

    expect(await visibleIds(member.id)).toEqual([need]);
    expect(await visibleIds(pending.id)).toEqual([]);
  });

  it('ne montre jamais un besoin non publié', async () => {
    const author = await makeUser();
    const viewer = await makeUser();
    for (const status of ['PENDING', 'REJECTED', 'DONE', 'CANCELLED'] as const)
      await makeNeed({ authorId: author.id, status });
    expect(await visibleIds(viewer.id)).toEqual([]);
  });
});

describe('adhésions', () => {
  it('une adhésion en attente ne donne aucun droit, même avec le rôle MANAGER', async () => {
    const user = await makeUser();
    const c = await makeCommunity();
    await addMember(user.id, c, 'MANAGER', false);
    expect(await getApprovedMembership(user.id, c)).toBeNull();
    expect(await isCommunityManager(user.id, c)).toBe(false);
  });

  it('MANAGER et OWNER approuvés sont responsables, pas MEMBER', async () => {
    const [m, mg, ow] = [await makeUser(), await makeUser(), await makeUser()];
    const c = await makeCommunity();
    await addMember(m.id, c, 'MEMBER');
    await addMember(mg.id, c, 'MANAGER');
    await addMember(ow.id, c, 'OWNER');
    expect(await isCommunityManager(m.id, c)).toBe(false);
    expect(await isCommunityManager(mg.id, c)).toBe(true);
    expect(await isCommunityManager(ow.id, c)).toBe(true);
  });
});

describe('canViewNeed (fiche besoin)', () => {
  it("un besoin en attente n'est visible que par l'auteur, les responsables, les admins et les engagés", async () => {
    const author = await makeUser();
    const manager = await makeUser();
    const pendingManager = await makeUser();
    const member = await makeUser();
    const admin = await makeUser({ role: 'ADMIN' });
    const committed = await makeUser();
    const outsider = await makeUser();
    const c = await makeCommunity({ visibility: 'PUBLIC' });
    await addMember(author.id, c);
    await addMember(manager.id, c, 'MANAGER');
    await addMember(pendingManager.id, c, 'MANAGER', false);
    await addMember(member.id, c);
    const id = await makeNeed({ authorId: author.id, communityId: c, status: 'PENDING' });
    await prisma.commitment.create({ data: { userId: committed.id, needId: id } });
    const need = await load(id);

    expect(await canViewNeed(author, need)).toBe(true);
    expect(await canViewNeed(manager, need)).toBe(true);
    expect(await canViewNeed(admin, need)).toBe(true);
    expect(await canViewNeed(committed, need)).toBe(true);
    expect(await canViewNeed(member, need)).toBe(false);
    expect(await canViewNeed(pendingManager, need)).toBe(false);
    expect(await canViewNeed(outsider, need)).toBe(false);
  });

  it('un besoin refusé reste invisible pour les autres', async () => {
    const author = await makeUser();
    const outsider = await makeUser();
    const id = await makeNeed({ authorId: author.id, status: 'REJECTED' });
    expect(await canViewNeed(outsider, await load(id))).toBe(false);
    expect(await canViewNeed(author, await load(id))).toBe(true);
  });

  it("un besoin publié d'une communauté privée est invisible hors de la communauté", async () => {
    const author = await makeUser();
    const outsider = await makeUser();
    const member = await makeUser();
    const priv = await makeCommunity({ visibility: 'PRIVATE' });
    await addMember(member.id, priv);
    const need = await load(await makeNeed({ authorId: author.id, communityId: priv }));
    expect(await canViewNeed(outsider, need)).toBe(false);
    expect(await canViewNeed(member, need)).toBe(true);
  });
});

describe('canCommitToNeed et canDiscussNeed', () => {
  it("l'auteur ne peut pas s'engager sur son propre besoin", async () => {
    const author = await makeUser();
    expect(await canCommitToNeed(author, await load(await makeNeed({ authorId: author.id })))).toBe(
      false,
    );
  });

  it('impossible de s’engager sur un besoin non publié ou invisible', async () => {
    const author = await makeUser();
    const user = await makeUser();
    const priv = await makeCommunity({ visibility: 'PRIVATE' });
    const pending = await load(await makeNeed({ authorId: author.id, status: 'PENDING' }));
    const hidden = await load(await makeNeed({ authorId: author.id, communityId: priv }));
    const open = await load(await makeNeed({ authorId: author.id }));
    expect(await canCommitToNeed(user, pending)).toBe(false);
    expect(await canCommitToNeed(user, hidden)).toBe(false);
    expect(await canCommitToNeed(user, open)).toBe(true);
  });

  it('la discussion est réservée à l’auteur, aux engagés, aux responsables et aux admins', async () => {
    const author = await makeUser();
    const committed = await makeUser();
    const viewer = await makeUser();
    const admin = await makeUser({ role: 'ADMIN' });
    const id = await makeNeed({ authorId: author.id });
    await prisma.commitment.create({ data: { userId: committed.id, needId: id } });
    const need = await load(id);
    expect(await canDiscussNeed(author, need)).toBe(true);
    expect(await canDiscussNeed(committed, need)).toBe(true);
    expect(await canDiscussNeed(admin, need)).toBe(true);
    expect(await canDiscussNeed(viewer, need)).toBe(false);
  });
});

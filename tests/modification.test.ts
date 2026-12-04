import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { updateNeed } from '@/server/actions';
import ModifierBesoin from '@/app/app/besoins/[id]/modifier/page';
import Mission from '@/app/app/besoins/[id]/page';
import { act, as, sentEmails, type TestUser } from './context';
import { addMember, makeCommunity, makeNeed, makeUser, needForm } from './fixtures';

const needOf = (id: string) => prisma.need.findUniqueOrThrow({ where: { id } });
const mailsTo = (user: TestUser) => sentEmails.filter((e) => e.to === user.email);

type Props = { children?: ReactNode; href?: string };
function* walk(node: ReactNode): Generator<ReactElement<Props> | string> {
  if (Array.isArray(node)) for (const child of node) yield* walk(child);
  else if (typeof node === 'string' || typeof node === 'number') yield String(node);
  else if (isValidElement<Props>(node)) {
    yield node;
    yield* walk(node.props.children);
  }
}
const textOf = (node: ReactNode) =>
  [...walk(node)].filter((n): n is string => typeof n === 'string').join(' ');
const hasEditLink = (node: ReactNode, id: string) =>
  [...walk(node)].some(
    (el) => typeof el !== 'string' && el.props.href === `/app/besoins/${id}/modifier`,
  );

/** Une communauté avec un auteur simple membre et un besoin publié. */
async function setup(status: 'PUBLISHED' | 'REJECTED' = 'PUBLISHED') {
  const author = await makeUser();
  const c = await makeCommunity();
  await addMember(author.id, c);
  const id = await makeNeed({ authorId: author.id, communityId: c, status });
  return { author, c, id };
}

describe('qui peut modifier un besoin', () => {
  it('l’auteur, un OWNER ou un MANAGER approuvé, un administrateur', async () => {
    const { c, id } = await setup();
    const owner = await makeUser();
    const manager = await makeUser();
    const admin = await makeUser({ role: 'ADMIN' });
    await addMember(owner.id, c, 'OWNER');
    await addMember(manager.id, c, 'MANAGER');
    for (const [who, title] of [
      [owner, 'Par le propriétaire'],
      [manager, 'Par le responsable'],
      [admin, 'Par l’admin'],
    ] as const) {
      await act(who, () => updateNeed(id, needForm({ title })));
      expect((await needOf(id)).title).toBe(title);
    }
  });

  it('personne d’autre : membre, responsable non approuvé ou d’une autre communauté, inconnu', async () => {
    const { c, id } = await setup();
    const member = await makeUser();
    const pendingManager = await makeUser();
    const otherManager = await makeUser();
    const stranger = await makeUser();
    await addMember(member.id, c);
    await addMember(pendingManager.id, c, 'MANAGER', false);
    await addMember(otherManager.id, await makeCommunity(), 'OWNER');
    for (const who of [member, pendingManager, otherManager, stranger]) {
      await act(who, () => updateNeed(id, needForm({ title: 'Piratage' })));
      await expect(
        as(who, () => ModifierBesoin({ params: Promise.resolve({ id }) })),
      ).rejects.toThrow('NOT_FOUND');
    }
    expect((await needOf(id)).title).not.toBe('Piratage');
    expect(sentEmails).toEqual([]);
  });

  it('un besoin public (sans communauté) : l’auteur et les administrateurs seulement', async () => {
    const author = await makeUser();
    const admin = await makeUser({ role: 'ADMIN' });
    const manager = await makeUser();
    await addMember(manager.id, await makeCommunity(), 'OWNER');
    const id = await makeNeed({ authorId: author.id });
    await act(manager, () => updateNeed(id, needForm({ title: 'Piratage' })));
    expect((await needOf(id)).title).not.toBe('Piratage');
    await act(admin, () => updateNeed(id, needForm({ title: 'Par l’admin' })));
    expect(await needOf(id)).toMatchObject({ title: 'Par l’admin', status: 'PUBLISHED' });
  });

  it('le lien « Modifier » n’apparaît que pour ceux qui peuvent modifier', async () => {
    const { author, c, id } = await setup();
    const manager = await makeUser();
    const member = await makeUser();
    await addMember(manager.id, c, 'MANAGER');
    await addMember(member.id, c);
    const page = (who: TestUser) => as(who, () => Mission({ params: Promise.resolve({ id }) }));
    expect(hasEditLink(await page(author), id)).toBe(true);
    expect(hasEditLink(await page(manager), id)).toBe(true);
    expect(hasEditLink(await page(member), id)).toBe(false);
  });
});

describe('statut après modification', () => {
  it('publié : reste publié si un responsable ou un administrateur modifie', async () => {
    const { c, id } = await setup();
    const manager = await makeUser();
    const admin = await makeUser({ role: 'ADMIN' });
    await addMember(manager.id, c, 'MANAGER');
    await prisma.need.update({ where: { id }, data: { reviewedById: manager.id } });
    await act(manager, () => updateNeed(id, needForm({ title: 'Corrigé' })));
    expect(await needOf(id)).toMatchObject({ status: 'PUBLISHED', reviewedById: manager.id });
    await act(admin, () => updateNeed(id, needForm({ title: 'Corrigé encore' })));
    expect(await needOf(id)).toMatchObject({ status: 'PUBLISHED', reviewedById: manager.id });
  });

  it('publié : repasse en validation si l’auteur, simple membre, modifie', async () => {
    const { author, id } = await setup();
    await act(author, () => updateNeed(id, needForm()));
    expect((await needOf(id)).status).toBe('PENDING');
  });

  it('refusé : repasse en validation, quel que soit l’auteur de la modification', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const manager = await makeUser();
    for (const who of [admin, manager]) {
      const { c, id } = await setup('REJECTED');
      await addMember(manager.id, c, 'MANAGER');
      await act(who, () => updateNeed(id, needForm()));
      expect(await needOf(id)).toMatchObject({ status: 'PENDING', reviewedById: null });
    }
  });

  it('le formulaire annonce la revalidation seulement quand elle aura lieu', async () => {
    const warning = 'soumis à la validation';
    const { author, c, id } = await setup();
    const manager = await makeUser();
    await addMember(manager.id, c, 'MANAGER');
    const form = (who: TestUser, needId = id) =>
      as(who, async () =>
        textOf(await ModifierBesoin({ params: Promise.resolve({ id: needId }) })),
      );
    expect(await form(author)).toContain(warning);
    expect(await form(manager)).not.toContain(warning);
    const rejected = await makeNeed({ authorId: author.id, communityId: c, status: 'REJECTED' });
    expect(await form(manager, rejected)).toContain(warning);
  });
});

describe('e-mail à l’auteur', () => {
  const setToggle = (value: boolean) =>
    prisma.setting.upsert({
      where: { key: 'notifyNeedEdited' },
      update: { value },
      create: { key: 'notifyNeedEdited', value },
    });

  it('quand un responsable modifie son besoin, une fois par modification', async () => {
    const { author, c, id } = await setup();
    const manager = await makeUser();
    await addMember(manager.id, c, 'MANAGER');
    await act(manager, () => updateNeed(id, needForm({ title: 'Corrigé' })));
    const [mail, ...others] = mailsTo(author);
    expect(others).toEqual([]);
    expect(mail.subject).toBe('Votre besoin « Corrigé » a été modifié');
    expect(mail.text).toContain(
      `${manager.id} a modifié votre besoin « Corrigé » (auparavant « Besoin ${id} »).`,
    );
    expect(mail.text).not.toContain('validation');
    expect(sentEmails).toHaveLength(1);
  });

  it('précise quand le besoin repart en validation', async () => {
    const { author, id } = await setup('REJECTED');
    const admin = await makeUser({ role: 'ADMIN' });
    await act(admin, () => updateNeed(id, needForm()));
    expect(mailsTo(author)[0].text).toContain('de nouveau soumis à la validation');
  });

  it('pas d’e-mail quand l’auteur modifie lui-même, ni quand la modification est refusée', async () => {
    const { author, c, id } = await setup();
    const manager = await makeUser();
    await addMember(manager.id, c, 'MANAGER');
    await act(author, () => updateNeed(id, needForm()));
    await expect(as(manager, () => updateNeed(id, needForm({ points: '15' })))).rejects.toThrow(
      'REDIRECT:',
    );
    expect(sentEmails).toEqual([]);
  });

  it('coupé par son interrupteur dans l’admin, et par la préférence de l’auteur', async () => {
    const { author, c, id } = await setup();
    const manager = await makeUser();
    await addMember(manager.id, c, 'MANAGER');
    await setToggle(false);
    await act(manager, () => updateNeed(id, needForm()));
    expect(sentEmails).toEqual([]);

    await setToggle(true);
    await prisma.user.update({
      where: { id: author.id },
      data: { emailNotificationsEnabled: false },
    });
    await act(manager, () => updateNeed(id, needForm()));
    expect(sentEmails).toEqual([]);
  });
});

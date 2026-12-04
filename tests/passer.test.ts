import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { feedNeeds } from '@/lib/feed';
import { activeTab } from '@/lib/navigation';
import { swipe, unskip } from '@/server/actions';
import AppHome from '@/app/app/page';
import MissionsPassees from '@/app/app/missions-passees/page';
import { act, as, type TestUser } from './context';
import { makeNeed, makeUser } from './fixtures';
import { noticeOf, textOf, walk } from './render';

const DAY = 24 * 3600 * 1000;
const at = (offset: number) => new Date(Date.now() + offset);
const feedIds = async (user: TestUser, now?: Date) =>
  (await feedNeeds(user.id, 120, now)).needs.map((n) => n.id);
const forms = (node: ReactNode) =>
  [...walk(node)].filter((el) => typeof el !== 'string' && el.type === 'form');

async function setup() {
  const author = await makeUser();
  const viewer = await makeUser();
  const needId = await makeNeed({ authorId: author.id, title: 'Tri des dons' });
  return { author, viewer, needId };
}

describe('« Passer » annulable', () => {
  it('après « Passer », le fil affiche « Mission passée » avec un bouton « Annuler »', async () => {
    const { viewer, needId } = await setup();
    const url = await act(viewer, () => swipe(needId, 'LEFT', 'fil'));
    expect(url).toBe(`/app?passe=${needId}`);
    expect(await feedIds(viewer)).not.toContain(needId);

    const page = await as(viewer, () =>
      AppHome({ searchParams: Promise.resolve({ passe: needId }) }),
    );
    const notice = noticeOf(page);
    expect(notice?.role).toBe('status');
    expect(notice?.text).toContain('Mission passée : « Tri des dons »');
    expect(forms(page).some((form) => textOf(form).includes('Annuler'))).toBe(true);
  });

  it('« Annuler » remet la mission dans le fil', async () => {
    const { viewer, needId } = await setup();
    await act(viewer, () => swipe(needId, 'LEFT', 'fil'));
    expect(await act(viewer, () => unskip(needId, 'fil'))).toBe('/app?ok=remise');
    expect(await feedIds(viewer)).toContain(needId);
    const page = await as(viewer, () =>
      AppHome({ searchParams: Promise.resolve({ ok: 'remise' }) }),
    );
    expect(noticeOf(page)?.text).toBe('La mission est de retour dans votre fil.');
  });

  it('pas de bouton « Annuler » pour une mission qu’on n’a pas passée (lien bricolé)', async () => {
    const { viewer, needId } = await setup();
    await act(viewer, () => swipe(needId, 'RIGHT', 'fil'));
    const page = await as(viewer, () =>
      AppHome({ searchParams: Promise.resolve({ passe: needId }) }),
    );
    expect(textOf(page)).not.toContain('Mission passée');
    // Et « annuler » n'efface jamais un engagement.
    await act(viewer, () => unskip(needId, 'fil'));
    expect(await prisma.swipe.count({ where: { userId: viewer.id, needId } })).toBe(1);
  });

  it('« Passer » est définitif : pas d’expiration', async () => {
    const { viewer, needId } = await setup();
    await act(viewer, () => swipe(needId, 'LEFT', 'fil'));
    expect(await feedIds(viewer, at(365 * DAY))).not.toContain(needId);
  });
});

describe('liste « Missions passées »', () => {
  it('liste les missions passées encore proposables, les plus récentes d’abord', async () => {
    const author = await makeUser();
    const viewer = await makeUser();
    const first = await makeNeed({ authorId: author.id, title: 'Première passée' });
    const second = await makeNeed({ authorId: author.id, title: 'Seconde passée' });
    const helped = await makeNeed({ authorId: author.id, title: 'Engagée' });
    const over = await makeNeed({ authorId: author.id, title: 'Date dépassée', startsAt: at(DAY) });
    await act(viewer, () => swipe(first, 'LEFT', 'fil'));
    await act(viewer, () => swipe(second, 'LEFT', 'fil'));
    await act(viewer, () => swipe(helped, 'RIGHT', 'fil'));
    await act(viewer, () => swipe(over, 'LEFT', 'fil'));
    // La date de « over » est désormais passée : on ne peut plus la récupérer.
    await prisma.need.update({ where: { id: over }, data: { startsAt: at(-DAY) } });
    await prisma.swipe.updateMany({
      where: { needId: first },
      data: { createdAt: at(-DAY) },
    });

    const page = await as(viewer, () => MissionsPassees({}));
    const text = textOf(page);
    expect(text).toContain('Seconde passée');
    expect(text).toContain('Première passée');
    expect(text.indexOf('Seconde passée')).toBeLessThan(text.indexOf('Première passée'));
    expect(text).not.toContain('Engagée');
    expect(text).not.toContain('Date dépassée');
    expect(forms(page).filter((f) => textOf(f).includes('Remettre dans le fil'))).toHaveLength(2);

    // Une autre personne ne voit pas les missions passées de quelqu'un d'autre.
    const other = await makeUser();
    expect(textOf(await as(other, () => MissionsPassees({})))).toContain(
      'Aucune mission passée à récupérer',
    );
  });

  it('« Remettre dans le fil » depuis la liste', async () => {
    const { viewer, needId } = await setup();
    await act(viewer, () => swipe(needId, 'LEFT', 'fil'));
    expect(await act(viewer, () => unskip(needId, 'liste'))).toBe(
      '/app/missions-passees?ok=remise',
    );
    expect(await feedIds(viewer)).toContain(needId);
  });

  it('le fil mène à la liste quand il y a des missions passées', async () => {
    const { viewer, needId } = await setup();
    const link = async () =>
      [...walk(await as(viewer, () => AppHome({})))].find(
        (el) => typeof el !== 'string' && el.props.href === '/app/missions-passees',
      );
    expect(await link()).toBeUndefined();
    await act(viewer, () => swipe(needId, 'LEFT', 'fil'));
    const found = await link();
    expect(found && textOf(found)).toBe('Missions passées (1)');
    expect(activeTab('/app/missions-passees')).toBe('fil');
  });
});

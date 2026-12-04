import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { canCommitToNeed, canViewNeed } from '@/lib/access';
import { CLOSE_AFTER_DAYS, FEED_PAGE, closePastNeeds, feedLimit, feedNeeds } from '@/lib/feed';
import { generateNextOccurrences } from '@/lib/recurrence';
import { formatCardDateTime } from '@/lib/dates';
import { swipe } from '@/server/actions';
import { POST as cron } from '@/app/api/cron/reminders/route';
import AppHome from '@/app/app/page';
import Mission from '@/app/app/besoins/[id]/page';
import { as, type TestUser } from './context';
import { makeCommunity, makeNeed, makeUser } from './fixtures';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const at = (offset: number) => new Date(Date.now() + offset);
const access = (id: string) =>
  prisma.need.findUniqueOrThrow({
    where: { id },
    select: { id: true, status: true, authorId: true, communityId: true },
  });

type Props = { children?: ReactNode; href?: string; disabled?: boolean };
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
const elements = (node: ReactNode) =>
  [...walk(node)].filter((n): n is ReactElement<Props> => typeof n !== 'string');
/** Identifiants des cartes du fil, tel que la page l'affiche à cet utilisateur. */
const ids = async (user: TestUser) => {
  const page = await as(user, () => AppHome({}));
  return elements(page)
    .filter((el) => el.type === 'article')
    .map((el) => String(el.key));
};
/** Ignore la redirection éventuelle d'une action (mock : erreur « REDIRECT:… »). */
const quiet = (p: Promise<unknown>) =>
  p.catch((error: Error) => {
    if (!error.message.startsWith('REDIRECT:')) throw error;
  });

describe('fil : missions passées', () => {
  it('une mission ponctuelle disparaît du fil dès que sa date est passée', async () => {
    const author = await makeUser();
    const viewer = await makeUser();
    const past = await makeNeed({ authorId: author.id, startsAt: at(-HOUR) });
    const justPast = await makeNeed({ authorId: author.id, startsAt: at(-1000) });
    const future = await makeNeed({ authorId: author.id, startsAt: at(HOUR) });
    const undated = await makeNeed({ authorId: author.id, startsAt: null });
    const feed = await ids(viewer);
    expect(feed).toContain(future);
    expect(feed).toContain(undated);
    expect(feed).not.toContain(past);
    expect(feed).not.toContain(justPast);
  });

  it('engagement refusé côté serveur une fois la date passée, mais la fiche reste consultable', async () => {
    const author = await makeUser();
    const viewer = await makeUser();
    const past = await makeNeed({ authorId: author.id, startsAt: at(-HOUR) });
    const future = await makeNeed({ authorId: author.id, startsAt: at(HOUR) });
    expect(await canCommitToNeed(viewer, await access(past))).toBe(false);
    expect(await canCommitToNeed(viewer, await access(future))).toBe(true);
    expect(await canViewNeed(viewer, await access(past))).toBe(true);

    await quiet(as(viewer, () => swipe(past, 'RIGHT', 'fil')));
    expect(await prisma.commitment.count({ where: { needId: past } })).toBe(0);
    await quiet(as(viewer, () => swipe(future, 'RIGHT', 'fil')));
    expect(await prisma.commitment.count({ where: { needId: future } })).toBe(1);
  });

  it('fiche d’une mission passée : « Date dépassée », pas de bouton « J’aide ! »', async () => {
    const author = await makeUser();
    const viewer = await makeUser();
    const past = await makeNeed({ authorId: author.id, startsAt: at(-HOUR) });
    const page = await as(viewer, () => Mission({ params: Promise.resolve({ id: past }) }));
    expect(textOf(page)).toContain('Date dépassée');
    expect(textOf(page)).not.toContain('J’aide');
  });

  it('une mission privée reste invisible, même future', async () => {
    const author = await makeUser();
    const outsider = await makeUser();
    const community = await makeCommunity({ visibility: 'PRIVATE' });
    const id = await makeNeed({ authorId: author.id, communityId: community, startsAt: at(DAY) });
    expect(await ids(outsider)).not.toContain(id);
    expect(await canCommitToNeed(outsider, await access(id))).toBe(false);
  });
});

describe('fil : séries récurrentes', () => {
  const weekly = (authorId: string, startsAt: Date, recurrenceEnd: Date | null = null) =>
    makeNeed({ authorId, startsAt, recurrence: 'WEEKLY', recurrenceEnd });

  it('une série ne disparaît jamais : la date commencée reste en attendant la suivante', async () => {
    const author = await makeUser();
    const viewer = await makeUser();
    const started = await weekly(author.id, at(-HOUR));
    expect(await ids(viewer)).toContain(started);
    // Engagement refusé sur la date commencée.
    expect(await canCommitToNeed(viewer, await access(started))).toBe(false);

    // Le cron crée la date suivante : elle remplace la date commencée dans le fil.
    expect(await generateNextOccurrences()).toBe(1);
    const next = await prisma.need.findFirstOrThrow({ where: { previousOccurrenceId: started } });
    const feed = await ids(viewer);
    expect(feed).toContain(next.id);
    expect(feed).not.toContain(started);
  });

  it('série terminée : sa dernière date sort du fil comme une ponctuelle', async () => {
    const author = await makeUser();
    const viewer = await makeUser();
    // Fin de récurrence avant la date suivante (dans 7 jours) : plus rien à venir.
    const last = await weekly(author.id, at(-HOUR), at(2 * DAY));
    expect(await ids(viewer)).not.toContain(last);
    expect(await generateNextOccurrences()).toBe(0);
  });

  it('une série à venir reste dans le fil', async () => {
    const author = await makeUser();
    const viewer = await makeUser();
    const upcoming = await weekly(author.id, at(DAY), at(60 * DAY));
    expect(await ids(viewer)).toContain(upcoming);
  });
});

describe('fil : ordre, date, lien, « Voir plus »', () => {
  it('sans date d’abord (plus récentes en premier), puis par date la plus proche', async () => {
    const author = await makeUser();
    const viewer = await makeUser();
    const later = await makeNeed({ authorId: author.id, startsAt: at(10 * DAY) });
    const undatedOld = await makeNeed({ authorId: author.id, startsAt: null });
    const sooner = await makeNeed({ authorId: author.id, startsAt: at(DAY) });
    await prisma.need.update({ where: { id: undatedOld }, data: { createdAt: at(-DAY) } });
    const undatedNew = await makeNeed({ authorId: author.id, startsAt: null });
    expect(await ids(viewer)).toEqual([undatedNew, undatedOld, sooner, later]);
  });

  it('pages de 12, « Voir plus » tant qu’il en reste', async () => {
    const author = await makeUser();
    const viewer = await makeUser();
    for (let i = 0; i < FEED_PAGE + 1; i++)
      await makeNeed({ authorId: author.id, startsAt: at((i + 1) * HOUR) });
    expect(await feedNeeds(viewer.id)).toMatchObject({ hasMore: true });
    expect((await feedNeeds(viewer.id)).needs).toHaveLength(FEED_PAGE);
    const more = await feedNeeds(viewer.id, feedLimit('24'));
    expect(more.needs).toHaveLength(FEED_PAGE + 1);
    expect(more.hasMore).toBe(false);
    expect([feedLimit(undefined), feedLimit('abc'), feedLimit('-5'), feedLimit('13')]).toEqual([
      12, 12, 12, 24,
    ]);
    expect(feedLimit('100000')).toBe(120);

    const page = await as(viewer, () => AppHome({}));
    const link = elements(page).find(
      (el) => el.props.href && textOf(el.props.children) === 'Voir plus de missions',
    );
    expect(link?.props.href).toBe('/app?n=24');
  });

  it('la carte affiche la date et son titre mène à la fiche', async () => {
    const author = await makeUser();
    const viewer = await makeUser();
    const startsAt = at(3 * DAY);
    const id = await makeNeed({ authorId: author.id, startsAt });
    const page = await as(viewer, () => AppHome({}));
    const title = elements(page).find((el) => el.props.href === `/app/besoins/${id}`);
    expect(textOf(title)).toBe(`Besoin ${id}`);
    expect(textOf(page)).toContain(formatCardDateTime(startsAt));
    expect(formatCardDateTime(new Date('2026-12-09T17:00:00Z'), new Date('2026-12-01'))).toBe(
      'mer. 9 déc. à 18:00',
    );
    expect(formatCardDateTime(new Date('2027-07-01T08:00:00Z'), new Date('2026-12-01'))).toBe(
      'jeu. 1 juil. 2027 à 10:00',
    );
  });
});

describe('cron : clôture 7 jours après la date', () => {
  it('clôture les missions publiées passées depuis 7 jours, et elles seules', async () => {
    const author = await makeUser();
    const old = await makeNeed({
      authorId: author.id,
      startsAt: at(-CLOSE_AFTER_DAYS * DAY - HOUR),
    });
    const recent = await makeNeed({ authorId: author.id, startsAt: at(-6 * DAY) });
    const undated = await makeNeed({ authorId: author.id, startsAt: null });
    const pending = await makeNeed({
      authorId: author.id,
      status: 'PENDING',
      startsAt: at(-30 * DAY),
    });
    expect(await closePastNeeds()).toBe(1);
    const status = async (id: string) =>
      (await prisma.need.findUniqueOrThrow({ where: { id } })).status;
    expect(await status(old)).toBe('DONE');
    expect(await status(recent)).toBe('PUBLISHED');
    expect(await status(undated)).toBe('PUBLISHED');
    expect(await status(pending)).toBe('PENDING');
    expect(await closePastNeeds()).toBe(0);
  });

  it('le cron (route appelée toutes les 5 minutes) fait la clôture', async () => {
    process.env.CRON_SECRET = 's';
    const author = await makeUser();
    const old = await makeNeed({ authorId: author.id, startsAt: at(-8 * DAY) });
    const response = await cron(
      new Request('http://localhost/api/cron/reminders', {
        method: 'POST',
        headers: { authorization: 'Bearer s' },
      }),
    );
    expect(await response.json()).toMatchObject({ closed: 1 });
    expect((await prisma.need.findUniqueOrThrow({ where: { id: old } })).status).toBe('DONE');
    delete process.env.CRON_SECRET;
  });

  it('une date de série clôturée n’arrête pas la série', async () => {
    const author = await makeUser();
    const old = await makeNeed({
      authorId: author.id,
      startsAt: at(-8 * DAY),
      recurrence: 'WEEKLY',
    });
    await closePastNeeds();
    expect((await prisma.need.findUniqueOrThrow({ where: { id: old } })).status).toBe('DONE');
    expect(await generateNextOccurrences()).toBe(1);
    const next = await prisma.need.findFirstOrThrow({ where: { previousOccurrenceId: old } });
    expect(next.status).toBe('PUBLISHED');
    expect(next.startsAt!.getTime()).toBeGreaterThan(Date.now());
  });
});

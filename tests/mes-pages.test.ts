import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { splitByDate } from '@/lib/agenda';
import { formatCardDateTime } from '@/lib/dates';
import MesBesoins from '@/app/app/mes-besoins/page';
import MesEngagements from '@/app/app/mes-engagements/page';
import { as } from './context';
import { makeCommunity, makeNeed, makeUser } from './fixtures';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const at = (offset: number) => new Date(Date.now() + offset);

type Props = { children?: ReactNode; href?: string; 'aria-labelledby'?: string };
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
const section = (page: ReactNode, id: string) =>
  [...walk(page)].find(
    (el): el is ReactElement<Props> => typeof el !== 'string' && el.props['aria-labelledby'] === id,
  );
/** Besoins listés dans une section, dans l'ordre d'affichage. */
const listed = (page: ReactNode, id: string) =>
  [...walk(section(page, id))]
    .filter((el): el is ReactElement<Props> => typeof el !== 'string')
    .map((el) => el.props.href)
    .filter((href): href is string => /^\/app\/besoins\/[^/]+$/.test(href ?? ''))
    .map((href) => href.replace('/app/besoins/', ''));

describe('splitByDate', () => {
  it('à venir : sans date puis la plus proche ; passés : le plus récent d’abord', () => {
    const now = new Date('2026-12-04T12:00:00Z');
    const need = (id: string, startsAt: string | null, status = 'PUBLISHED') => ({
      id,
      startsAt: startsAt ? new Date(startsAt) : null,
      status: status as 'PUBLISHED',
    });
    const { upcoming, past } = splitByDate(
      [
        need('loin', '2026-12-20T10:00:00Z'),
        need('hier', '2026-12-03T10:00:00Z'),
        need('sans-date', null),
        need('demain', '2026-12-05T10:00:00Z'),
        need('mois-dernier', '2026-11-04T10:00:00Z'),
        need('termine-sans-date', null, 'DONE'),
        need('annule-futur', '2026-12-30T10:00:00Z', 'CANCELLED'),
      ],
      (n) => n,
      now,
    );
    expect(upcoming.map((n) => n.id)).toEqual(['sans-date', 'demain', 'loin']);
    expect(past.map((n) => n.id)).toEqual([
      'annule-futur',
      'hier',
      'mois-dernier',
      'termine-sans-date',
    ]);
  });
});

describe('Mes besoins', () => {
  it('date, statut et récurrence en français ; à venir et passés séparés', async () => {
    const user = await makeUser();
    const community = await makeCommunity();
    const soon = at(2 * DAY);
    const future = await makeNeed({ authorId: user.id, startsAt: soon, recurrence: 'WEEKLY' });
    const undated = await makeNeed({
      authorId: user.id,
      startsAt: null,
      status: 'PENDING',
      communityId: community,
    });
    const past = await makeNeed({ authorId: user.id, startsAt: at(-DAY) });
    const done = await makeNeed({ authorId: user.id, startsAt: at(-10 * DAY), status: 'DONE' });

    const page = await as(user, () => MesBesoins({}));
    const text = textOf(page);
    expect(text).not.toMatch(/PUBLISHED|PENDING|DONE|weekly/);
    expect(text).toContain('Publié');
    expect(text).toContain('En attente de validation');
    expect(text).toContain('Terminé');
    expect(text).toContain('Chaque semaine');
    expect(text).toContain(formatCardDateTime(soon));
    expect(text).toContain('Sans date fixe');
    expect(listed(page, 'a-venir')).toEqual([undated, future]);
    expect(listed(page, 'passes')).toEqual([past, done]);
  });
});

describe('Mes engagements', () => {
  it('date, lien vers la fiche, état de l’engagement ; à venir et passés séparés', async () => {
    const author = await makeUser();
    const user = await makeUser();
    const soon = at(3 * DAY);
    const future = await makeNeed({ authorId: author.id, startsAt: soon });
    const undated = await makeNeed({ authorId: author.id, startsAt: null });
    const waiting = await makeNeed({ authorId: author.id, startsAt: at(-DAY) });
    const confirmed = await makeNeed({
      authorId: author.id,
      startsAt: at(-5 * DAY),
      status: 'DONE',
    });
    for (const needId of [future, undated, waiting, confirmed])
      await prisma.commitment.create({
        data: { userId: user.id, needId, completedAt: needId === confirmed ? new Date() : null },
      });

    const page = await as(user, () => MesEngagements());
    expect(listed(page, 'a-venir')).toEqual([undated, future]);
    expect(listed(page, 'passes')).toEqual([waiting, confirmed]);
    const upcoming = textOf(section(page, 'a-venir'));
    expect(upcoming).toContain(formatCardDateTime(soon));
    expect(upcoming).toContain('Inscription enregistrée');
    const past = textOf(section(page, 'passes'));
    expect(past).toContain('En attente de confirmation par l’auteur');
    expect(past).toContain('Participation confirmée');
  });
});

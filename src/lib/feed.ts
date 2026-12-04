import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { visiblePublishedNeedsWhere } from '@/lib/access';
import { upcomingOccurrenceDate } from '@/lib/recurrence';

/** Nombre de missions affichées par « page » du fil. */
export const FEED_PAGE = 12;
export const FEED_MAX = 120;

/** Nombre de missions à afficher pour le paramètre `?n=` (multiple de FEED_PAGE, borné). */
export function feedLimit(param: string | undefined) {
  const n = Math.ceil(Number(param) / FEED_PAGE) * FEED_PAGE;
  return Number.isFinite(n) && n > FEED_PAGE ? Math.min(n, FEED_MAX) : FEED_PAGE;
}

/**
 * Séries terminées : dernière date déjà commencée, sans date suivante à venir
 * (fin de récurrence atteinte). Elles sortent du fil comme une mission ponctuelle passée.
 * Peu nombreuses : le cron crée la date suivante dès qu'une date commence, et clôture
 * les dates passées au bout de 7 jours.
 */
async function finishedSeriesIds(now: Date) {
  const started = await prisma.need.findMany({
    where: {
      status: 'PUBLISHED',
      recurrence: { not: 'NONE' },
      startsAt: { lte: now },
      nextOccurrence: null,
    },
    select: { id: true, startsAt: true, recurrence: true, recurrenceEnd: true },
  });
  return started.filter((need) => !upcomingOccurrenceDate(need, now)).map((need) => need.id);
}

/**
 * Missions proposables : visibles, pas les siennes, et pas encore commencées (voir feedNeeds).
 */
async function availableNeedsWhere(userId: string, now: Date): Promise<Prisma.NeedWhereInput> {
  const finished = await finishedSeriesIds(now);
  return {
    AND: [
      visiblePublishedNeedsWhere(userId),
      { authorId: { not: userId } },
      {
        OR: [
          { startsAt: null },
          { startsAt: { gt: now } },
          { recurrence: { not: 'NONE' }, nextOccurrence: null, id: { notIn: finished } },
        ],
      },
    ],
  };
}

/**
 * Missions du fil : visibles, ni les siennes ni déjà vues, et pas encore commencées.
 * - mission sans date : toujours visible ;
 * - série récurrente : ne disparaît jamais tant qu'elle continue. La date commencée reste
 *   affichée jusqu'à ce que le cron crée la suivante (quelques minutes au plus).
 * Ordre : sans date d'abord (les plus récentes en premier), puis par date, la plus proche
 * en premier.
 */
export async function feedNeeds(userId: string, limit = FEED_PAGE, now = new Date()) {
  const where: Prisma.NeedWhereInput = {
    AND: [await availableNeedsWhere(userId, now), { swipes: { none: { userId } } }],
  };
  const needs = await prisma.need.findMany({
    where,
    include: { community: true, commitments: true },
    orderBy: [{ startsAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'desc' }],
    take: limit + 1,
  });
  return { needs: needs.slice(0, limit), hasMore: needs.length > limit };
}

/**
 * « Missions passées » : celles que la personne a passées et qu'elle peut encore remettre
 * dans son fil (toujours proposables). « Passer » est définitif, sans expiration : une
 * mission passée ne revient que si on la remet. Les plus récemment passées d'abord.
 */
export async function skippedNeeds(userId: string, now = new Date()) {
  const needs = await prisma.need.findMany({
    where: {
      AND: [
        await availableNeedsWhere(userId, now),
        { swipes: { some: { userId, direction: 'LEFT' } } },
      ],
    },
    include: { community: true, swipes: { where: { userId }, select: { createdAt: true } } },
    take: FEED_MAX,
  });
  const skippedAt = (need: (typeof needs)[number]) => need.swipes[0]?.createdAt.getTime() ?? 0;
  return needs.sort((a, b) => skippedAt(b) - skippedAt(a));
}

/** Nombre de missions passées encore récupérables (lien depuis le fil). */
export async function skippedCount(userId: string, now = new Date()) {
  return prisma.need.count({
    where: {
      AND: [
        await availableNeedsWhere(userId, now),
        { swipes: { some: { userId, direction: 'LEFT' } } },
      ],
    },
  });
}

/** Nombre de jours après sa date au bout duquel le cron clôture une mission. */
export const CLOSE_AFTER_DAYS = 7;

/**
 * Clôture (DONE) les missions publiées dont la date est passée depuis 7 jours : l'auteur a eu
 * le temps de confirmer les participations. Vaut aussi pour les dates passées d'une série :
 * une date clôturée transmet le statut « publié » à la suivante, la série continue.
 */
export async function closePastNeeds(now = new Date()) {
  const limit = new Date(now.getTime() - CLOSE_AFTER_DAYS * 24 * 60 * 60 * 1000);
  const { count } = await prisma.need.updateMany({
    where: { status: 'PUBLISHED', startsAt: { lte: limit } },
    data: { status: 'DONE' },
  });
  return count;
}

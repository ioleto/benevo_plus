import type { NeedStatus, Recurrence } from '@prisma/client';

/** Statut d'un besoin, en français. */
export const NEED_STATUS_LABELS: Record<NeedStatus, string> = {
  PENDING: 'En attente de validation',
  PUBLISHED: 'Publié',
  REJECTED: 'Refusé',
  DONE: 'Terminé',
  CANCELLED: 'Annulé',
};

export const RECURRENCE_LABELS: Record<Recurrence, string> = {
  NONE: '',
  DAILY: 'Chaque jour',
  WEEKLY: 'Chaque semaine',
  BIWEEKLY: 'Toutes les deux semaines',
  MONTHLY: 'Chaque mois',
};

type Dated = { startsAt: Date | null; status: NeedStatus };

/** Besoin passé : terminé, refusé, annulé, ou dont la date est passée. */
export function isPastNeed(need: Dated, now = new Date()) {
  if (need.status === 'DONE' || need.status === 'REJECTED' || need.status === 'CANCELLED')
    return true;
  return need.startsAt !== null && need.startsAt <= now;
}

const time = (date: Date | null) => date?.getTime() ?? null;

/**
 * Sépare des éléments en « à venir » et « passés ».
 * À venir : sans date d'abord, puis la date la plus proche. Passés : le plus récent d'abord.
 */
export function splitByDate<T>(items: T[], needOf: (item: T) => Dated, now = new Date()) {
  const upcoming: T[] = [];
  const past: T[] = [];
  for (const item of items) (isPastNeed(needOf(item), now) ? past : upcoming).push(item);
  upcoming.sort((a, b) => {
    const [x, y] = [time(needOf(a).startsAt), time(needOf(b).startsAt)];
    if (x === y) return 0;
    if (x === null) return -1;
    if (y === null) return 1;
    return x - y;
  });
  past.sort((a, b) => {
    const [x, y] = [time(needOf(a).startsAt), time(needOf(b).startsAt)];
    if (x === y) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return y - x;
  });
  return { upcoming, past };
}

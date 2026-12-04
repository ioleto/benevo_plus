import { Prisma, type Need, type NeedStatus, type Recurrence } from '@prisma/client';
import { prisma } from '@/lib/prisma';

/**
 * Récurrence des besoins.
 *
 * Chaque occurrence est un besoin à part entière (ses propres engagements, sa discussion)
 * qui pointe vers la précédente (`previousOccurrenceId`, unique). Dès qu'une occurrence
 * commence, le cron crée la suivante, pour qu'on puisse s'y inscrire à l'avance :
 * une seule occurrence est donc ouverte aux inscriptions à la fois.
 *
 * Les dates sont calculées en heure de Paris : une mission hebdomadaire à 10 h reste à 10 h
 * après un changement d'heure.
 */

export const TIME_ZONE = 'Europe/Paris';

type Parts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function partsIn(date: Date, timeZone: string): Parts {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
      .formatToParts(date)
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, Number(p.value)]),
  );
  return values as Parts;
}

/** Instant UTC correspondant à une heure « murale » dans le fuseau donné. */
function fromWallClock(p: Parts, ms: number, timeZone: string) {
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, ms);
  let guess = asUtc;
  // Deux itérations suffisent pour converger sur le décalage, y compris aux changements d'heure.
  for (let i = 0; i < 2; i++) {
    const seen = partsIn(new Date(guess), timeZone);
    const seenAsUtc = Date.UTC(
      seen.year,
      seen.month - 1,
      seen.day,
      seen.hour,
      seen.minute,
      seen.second,
      ms,
    );
    guess += asUtc - seenAsUtc;
  }
  return new Date(guess);
}

const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Date de l'occurrence qui suit `start`, ou null si le besoin n'est pas récurrent. */
export function nextOccurrenceDate(start: Date, recurrence: Recurrence, timeZone = TIME_ZONE) {
  if (recurrence === 'NONE') return null;
  const p = partsIn(start, timeZone);
  const date = new Date(Date.UTC(p.year, p.month - 1, p.day));
  if (recurrence === 'MONTHLY') {
    // Le 31 janvier est suivi du 28 (ou 29) février, pas du 3 mars.
    const month = p.month === 12 ? 1 : p.month + 1;
    const year = p.month === 12 ? p.year + 1 : p.year;
    return fromWallClock(
      { ...p, year, month, day: Math.min(p.day, daysInMonth(year, month)) },
      start.getUTCMilliseconds(),
      timeZone,
    );
  }
  const days = { DAILY: 1, WEEKLY: 7, BIWEEKLY: 14 }[recurrence];
  date.setUTCDate(date.getUTCDate() + days);
  return fromWallClock(
    { ...p, year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() },
    start.getUTCMilliseconds(),
    timeZone,
  );
}

/** Jour calendaire (AAAA-MM-JJ) d'un instant, à Paris. */
function dayIn(date: Date, timeZone: string) {
  const p = partsIn(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * `recurrenceEnd` vient d'un champ date (minuit UTC du jour choisi) et la fin est incluse :
 * une occurrence le jour même est encore créée.
 */
export function isWithinRecurrenceEnd(
  start: Date,
  recurrenceEnd: Date | null,
  timeZone = TIME_ZONE,
) {
  if (!recurrenceEnd) return true;
  return dayIn(start, timeZone) <= recurrenceEnd.toISOString().slice(0, 10);
}

/**
 * Statuts qui prolongent la série, et statut hérité par l'occurrence suivante :
 * la validation n'est pas redemandée à chaque occurrence. Un besoin refusé ou annulé arrête la série.
 */
const INHERITED_STATUS: Partial<Record<NeedStatus, NeedStatus>> = {
  PUBLISHED: 'PUBLISHED',
  DONE: 'PUBLISHED',
  PENDING: 'PENDING',
};

/**
 * Prochaine date strictement future (au cas où le cron aurait été arrêté plusieurs périodes)
 * et dans la limite de `recurrenceEnd`.
 */
export function upcomingOccurrenceDate(
  need: Pick<Need, 'startsAt' | 'recurrence' | 'recurrenceEnd'>,
  now: Date,
) {
  if (!need.startsAt) return null;
  let next = nextOccurrenceDate(need.startsAt, need.recurrence);
  while (next && next <= now) next = nextOccurrenceDate(next, need.recurrence);
  if (!next || !isWithinRecurrenceEnd(next, need.recurrenceEnd)) return null;
  return next;
}

/**
 * Crée l'occurrence suivante de chaque besoin récurrent qui a commencé.
 * Idempotent : l'index unique sur `previousOccurrenceId` empêche les doublons si deux
 * passages du cron se chevauchent.
 */
export async function generateNextOccurrences(now = new Date()) {
  const started = await prisma.need.findMany({
    where: {
      recurrence: { not: 'NONE' },
      startsAt: { lte: now },
      status: { in: Object.keys(INHERITED_STATUS) as NeedStatus[] },
      nextOccurrence: null,
    },
  });

  let created = 0;
  for (const need of started) {
    const startsAt = upcomingOccurrenceDate(need, now);
    const status = INHERITED_STATUS[need.status];
    if (!startsAt || !status) continue;
    try {
      await prisma.need.create({
        data: {
          title: need.title,
          description: need.description,
          category: need.category,
          city: need.city,
          startsAt,
          slots: need.slots,
          minSlots: need.minSlots,
          recurrence: need.recurrence,
          recurrenceEnd: need.recurrenceEnd,
          points: need.points,
          status,
          reviewedById: need.reviewedById,
          authorId: need.authorId,
          communityId: need.communityId,
          previousOccurrenceId: need.id,
        },
      });
      created++;
    } catch (error) {
      // Un autre passage du cron vient de créer cette occurrence.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') continue;
      throw error;
    }
  }
  return created;
}

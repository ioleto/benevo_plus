import { describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import {
  generateNextOccurrences,
  isWithinRecurrenceEnd,
  nextOccurrenceDate,
} from '@/lib/recurrence';
import { createNeed, swipe } from '@/server/actions';
import { act, as } from './context';
import { addMember, makeCommunity, makeNeed, makeUser, needForm } from './fixtures';

const paris = (date: Date) =>
  date.toLocaleString('fr-FR', {
    timeZone: 'Europe/Paris',
    dateStyle: 'short',
    timeStyle: 'short',
  });
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

describe('calcul de la date suivante (heure de Paris)', () => {
  it('quotidienne, hebdomadaire, toutes les deux semaines', () => {
    const start = new Date('2026-03-02T09:00:00Z'); // lundi 2 mars, 10 h à Paris
    expect(paris(nextOccurrenceDate(start, 'DAILY')!)).toBe('03/03/2026 10:00');
    expect(paris(nextOccurrenceDate(start, 'WEEKLY')!)).toBe('09/03/2026 10:00');
    expect(paris(nextOccurrenceDate(start, 'BIWEEKLY')!)).toBe('16/03/2026 10:00');
    expect(nextOccurrenceDate(start, 'NONE')).toBeNull();
  });

  it('garde l’heure locale à travers les changements d’heure', () => {
    // Passage à l'heure d'été le 29 mars 2026, à l'heure d'hiver le 25 octobre 2026.
    const spring = nextOccurrenceDate(new Date('2026-03-23T09:00:00Z'), 'WEEKLY')!;
    expect(paris(spring)).toBe('30/03/2026 10:00');
    expect(spring.toISOString()).toBe('2026-03-30T08:00:00.000Z');
    const autumn = nextOccurrenceDate(new Date('2026-10-19T08:00:00Z'), 'WEEKLY')!;
    expect(paris(autumn)).toBe('26/10/2026 10:00');
    expect(autumn.toISOString()).toBe('2026-10-26T09:00:00.000Z');
  });

  it('mensuelle : même jour, ou dernier jour du mois s’il n’existe pas', () => {
    expect(paris(nextOccurrenceDate(new Date('2026-01-15T17:30:00Z'), 'MONTHLY')!)).toBe(
      '15/02/2026 18:30',
    );
    expect(paris(nextOccurrenceDate(new Date('2026-01-31T09:00:00Z'), 'MONTHLY')!)).toBe(
      '28/02/2026 10:00',
    );
    expect(paris(nextOccurrenceDate(new Date('2028-01-31T09:00:00Z'), 'MONTHLY')!)).toBe(
      '29/02/2028 10:00',
    );
    expect(paris(nextOccurrenceDate(new Date('2026-12-10T09:00:00Z'), 'MONTHLY')!)).toBe(
      '10/01/2027 10:00',
    );
  });

  it('la date de fin est incluse', () => {
    const end = new Date('2026-03-09T00:00:00Z'); // champ date « 2026-03-09 »
    expect(isWithinRecurrenceEnd(new Date('2026-03-09T21:00:00Z'), end)).toBe(true); // 22 h à Paris
    expect(isWithinRecurrenceEnd(new Date('2026-03-09T23:30:00Z'), end)).toBe(false); // 10 mars à Paris
    expect(isWithinRecurrenceEnd(new Date('2030-01-01T00:00:00Z'), null)).toBe(true);
  });
});

describe('création des occurrences par le cron', () => {
  const occurrencesAfter = (id: string) =>
    prisma.need.findMany({ where: { previousOccurrenceId: id } });

  it('rien tant que l’occurrence n’a pas commencé ; la suivante dès qu’elle commence', async () => {
    const author = await makeUser();
    const startsAt = new Date(Date.now() + HOUR);
    const id = await makeNeed({ authorId: author.id, startsAt, recurrence: 'WEEKLY' });

    expect(await generateNextOccurrences(new Date())).toBe(0);
    expect(await generateNextOccurrences(new Date(startsAt.getTime() + 1000))).toBe(1);

    const [next] = await occurrencesAfter(id);
    expect(next.startsAt?.getTime()).toBe(nextOccurrenceDate(startsAt, 'WEEKLY')!.getTime());
  });

  it('copie le besoin, avec ses propres engagements', async () => {
    const author = await makeUser();
    const volunteer = await makeUser();
    const c = await makeCommunity();
    await addMember(author.id, c, 'MANAGER');
    const id = await makeNeed({
      authorId: author.id,
      communityId: c,
      startsAt: new Date(Date.now() - HOUR),
      recurrence: 'DAILY',
      slots: 4,
      minSlots: 2,
      points: 20,
    });
    await prisma.commitment.create({ data: { userId: volunteer.id, needId: id } });

    await generateNextOccurrences();
    const [next] = await occurrencesAfter(id);
    expect(next).toMatchObject({
      title: `Besoin ${id}`,
      communityId: c,
      authorId: author.id,
      slots: 4,
      minSlots: 2,
      points: 20,
      recurrence: 'DAILY',
      status: 'PUBLISHED',
    });
    expect(await prisma.commitment.count({ where: { needId: next.id } })).toBe(0);
    // On peut s'y inscrire à l'avance.
    await act(volunteer, () => swipe(next.id, 'RIGHT', 'fil'));
    expect(await prisma.commitment.count({ where: { needId: next.id } })).toBe(1);
  });

  it('hérite du statut de modération, sans revalidation ; refusé ou annulé arrête la série', async () => {
    const author = await makeUser();
    const startsAt = new Date(Date.now() - HOUR);
    const ids = Object.fromEntries(
      await Promise.all(
        (['PUBLISHED', 'PENDING', 'DONE', 'REJECTED', 'CANCELLED'] as const).map(
          async (status) =>
            [
              status,
              await makeNeed({ authorId: author.id, startsAt, recurrence: 'WEEKLY', status }),
            ] as const,
        ),
      ),
    );
    await generateNextOccurrences();
    const statusOf = async (id: string) => (await occurrencesAfter(id))[0]?.status ?? null;
    expect(await statusOf(ids.PUBLISHED)).toBe('PUBLISHED');
    expect(await statusOf(ids.DONE)).toBe('PUBLISHED');
    expect(await statusOf(ids.PENDING)).toBe('PENDING');
    expect(await statusOf(ids.REJECTED)).toBeNull();
    expect(await statusOf(ids.CANCELLED)).toBeNull();
  });

  it('idempotent : passages simultanés ou répétés ne créent qu’une occurrence', async () => {
    const author = await makeUser();
    const id = await makeNeed({
      authorId: author.id,
      startsAt: new Date(Date.now() - HOUR),
      recurrence: 'WEEKLY',
    });
    const counts = await Promise.all(Array.from({ length: 6 }, () => generateNextOccurrences()));
    await generateNextOccurrences();
    expect(counts.reduce((a, b) => a + b, 0)).toBe(1);
    expect(await occurrencesAfter(id)).toHaveLength(1);
    expect(await prisma.need.count()).toBe(2);
  });

  it('une seule occurrence ouverte : la série avance d’un cran à chaque début', async () => {
    const author = await makeUser();
    const t0 = new Date(Date.now() - HOUR);
    await makeNeed({ authorId: author.id, startsAt: t0, recurrence: 'DAILY' });
    await generateNextOccurrences();
    expect(await prisma.need.count()).toBe(2);
    // Le lendemain, la 2e occurrence commence : la 3e est créée.
    await generateNextOccurrences(new Date(t0.getTime() + DAY + 1000));
    expect(await prisma.need.count()).toBe(3);
    const future = await prisma.need.count({
      where: { startsAt: { gt: new Date(t0.getTime() + DAY + 1000) } },
    });
    expect(future).toBe(1);
  });

  it('après une interruption du cron, crée directement la prochaine date future', async () => {
    const author = await makeUser();
    const startsAt = new Date(Date.now() - 20 * DAY);
    const id = await makeNeed({ authorId: author.id, startsAt, recurrence: 'WEEKLY' });
    await generateNextOccurrences();
    const next = await occurrencesAfter(id);
    expect(next).toHaveLength(1);
    expect(next[0].startsAt!.getTime()).toBeGreaterThan(Date.now());
    expect(next[0].startsAt!.getTime()).toBeLessThanOrEqual(Date.now() + 7 * DAY);
  });

  it('s’arrête à la date de fin', async () => {
    const author = await makeUser();
    const startsAt = new Date(Date.now() - HOUR);
    const today = new Date(Date.now()).toISOString().slice(0, 10);
    const id = await makeNeed({
      authorId: author.id,
      startsAt,
      recurrence: 'WEEKLY',
      recurrenceEnd: new Date(`${today}T00:00:00Z`),
    });
    expect(await generateNextOccurrences()).toBe(0);
    expect(await occurrencesAfter(id)).toHaveLength(0);
  });

  it('ignore les besoins non récurrents ou sans date', async () => {
    const author = await makeUser();
    await makeNeed({ authorId: author.id, startsAt: new Date(Date.now() - HOUR) });
    await makeNeed({ authorId: author.id, startsAt: null, recurrence: 'WEEKLY' });
    expect(await generateNextOccurrences()).toBe(0);
  });
});

describe('formulaire', () => {
  it('un besoin récurrent sans date de début est refusé', async () => {
    const user = await makeUser();
    await expect(
      as(user, () => createNeed(needForm({ recurrence: 'WEEKLY', startsAt: '' }))),
    ).rejects.toThrow('REDIRECT:/app/besoins/nouveau?erreur=formulaire');
    expect(await prisma.need.count()).toBe(0);
  });
});

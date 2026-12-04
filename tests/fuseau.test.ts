import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { createNeed, updateNeed } from '@/server/actions';
import { POST as cron } from '@/app/api/cron/reminders/route';
import ModifierBesoin from '@/app/app/besoins/[id]/modifier/page';
import AdminBesoin from '@/app/app/admin/besoins/[id]/page';
import {
  formatCalendarDate,
  formatDateTime,
  parseDateTimeInput,
  toDateTimeInput,
} from '@/lib/dates';
import { act, as, sentEmails } from './context';
import { makeNeed, makeUser, needForm } from './fixtures';

const iso = (value: string) => parseDateTimeInput(value)?.toISOString() ?? null;

type Props = { children?: ReactNode; name?: string; defaultValue?: unknown };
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

// Le résultat ne doit pas dépendre du fuseau du serveur : en production le conteneur est en UTC.
const SERVER_ZONES = ['UTC', 'America/New_York', 'Pacific/Auckland'];
const initialZone = process.env.TZ;
afterEach(() => {
  if (initialZone === undefined) delete process.env.TZ;
  else process.env.TZ = initialZone;
});

for (const zone of SERVER_ZONES) {
  describe(`saisie lue en heure de Paris (serveur en ${zone})`, () => {
    beforeEach(() => {
      process.env.TZ = zone;
    });

    it('le fuseau du processus est bien changé', () => {
      const offset = new Date('2026-01-15T12:00:00Z').getTimezoneOffset();
      expect(offset).toBe({ UTC: 0, 'America/New_York': 300, 'Pacific/Auckland': -780 }[zone]);
    });

    it('heure d’hiver : UTC+1', () => {
      expect(iso('2026-01-15T10:00')).toBe('2026-01-15T09:00:00.000Z');
      expect(iso('2026-12-24T23:30')).toBe('2026-12-24T22:30:00.000Z');
    });

    it('heure d’été : UTC+2', () => {
      expect(iso('2026-07-01T10:00')).toBe('2026-07-01T08:00:00.000Z');
      expect(iso('2026-08-15T00:15')).toBe('2026-08-14T22:15:00.000Z');
    });

    it('autour du passage à l’heure d’été (29 mars 2026)', () => {
      expect(iso('2026-03-28T10:00')).toBe('2026-03-28T09:00:00.000Z');
      expect(iso('2026-03-29T01:59')).toBe('2026-03-29T00:59:00.000Z');
      expect(iso('2026-03-29T03:00')).toBe('2026-03-29T01:00:00.000Z');
      expect(iso('2026-03-29T10:00')).toBe('2026-03-29T08:00:00.000Z');
      // 2 h 30 n'existe pas ce jour-là : 3 h 30.
      expect(iso('2026-03-29T02:30')).toBe('2026-03-29T01:30:00.000Z');
    });

    it('autour du passage à l’heure d’hiver (25 octobre 2026)', () => {
      expect(iso('2026-10-24T10:00')).toBe('2026-10-24T08:00:00.000Z');
      expect(iso('2026-10-25T01:59')).toBe('2026-10-24T23:59:00.000Z');
      expect(iso('2026-10-25T10:00')).toBe('2026-10-25T09:00:00.000Z');
      // 2 h 30 existe deux fois ce jour-là : la seconde (heure d'hiver).
      expect(iso('2026-10-25T02:30')).toBe('2026-10-25T01:30:00.000Z');
    });

    it('les valeurs invalides sont rejetées', () => {
      for (const value of [
        '',
        'abc',
        '2026-01-15',
        '2026-02-30T10:00',
        '2026-13-01T10:00',
        '2026-01-15T24:00',
        '2026-01-15T10:60',
        '2026-01-15T10:00Z',
      ])
        expect(parseDateTimeInput(value)).toBeNull();
    });

    it('le formulaire est pré-rempli avec l’heure saisie, été comme hiver', () => {
      for (const value of [
        '2026-01-15T10:00',
        '2026-07-01T10:00',
        '2026-03-29T03:00',
        '2026-10-25T01:59',
        '2026-12-31T23:45',
      ])
        expect(toDateTimeInput(parseDateTimeInput(value))).toBe(value);
      expect(toDateTimeInput(null)).toBe('');
    });

    it('affichage en heure de Paris', () => {
      expect(formatDateTime(new Date('2026-07-01T08:00:00Z'))).toBe('01/07/2026 10:00');
      expect(formatDateTime(new Date('2026-01-15T09:00:00Z'))).toBe('15/01/2026 10:00');
      expect(formatDateTime(new Date('2026-07-01T08:00:00Z'), 'long')).toBe(
        'mercredi 1 juillet 2026 à 10:00',
      );
      // Champ « date » seul (fin de récurrence), stocké à minuit UTC : même jour partout.
      expect(formatCalendarDate(new Date('2026-03-09T00:00:00Z'))).toBe('09/03/2026');
    });
  });
}

describe('de la saisie à l’affichage', () => {
  beforeEach(() => {
    process.env.TZ = 'UTC';
  });

  const stored = async (id: string) =>
    (await prisma.need.findUniqueOrThrow({ where: { id } })).startsAt?.toISOString();

  it('création : « 10:00 » en juillet est 10 h à Paris (08:00 UTC)', async () => {
    const user = await makeUser();
    await expect(
      as(user, () => createNeed(needForm({ startsAt: '2026-07-01T10:00' }))),
    ).rejects.toThrow('REDIRECT:/app/mes-besoins');
    const need = await prisma.need.findFirstOrThrow();
    expect(need.startsAt?.toISOString()).toBe('2026-07-01T08:00:00.000Z');
  });

  it('création : une date invalide est refusée', async () => {
    const user = await makeUser();
    await expect(
      as(user, () => createNeed(needForm({ startsAt: '2026-02-30T10:00' }))),
    ).rejects.toThrow('REDIRECT:/app/besoins/nouveau?erreur=formulaire');
    expect(await prisma.need.count()).toBe(0);
  });

  it('modification : le formulaire affiche l’heure saisie, et l’enregistrer ne la décale pas', async () => {
    const user = await makeUser();
    const id = await makeNeed({ authorId: user.id });
    await act(user, () => updateNeed(id, needForm({ startsAt: '2026-01-15T10:00' })));
    expect(await stored(id)).toBe('2026-01-15T09:00:00.000Z');

    const page = await as(user, () => ModifierBesoin({ params: Promise.resolve({ id }) }));
    const input = [...walk(page)].find(
      (el): el is ReactElement<Props> => typeof el !== 'string' && el.props.name === 'startsAt',
    );
    expect(input?.props.defaultValue).toBe('2026-01-15T10:00');

    // Réenregistrer le formulaire tel quel ne change pas l'heure.
    await act(user, () =>
      updateNeed(id, needForm({ startsAt: String(input?.props.defaultValue) })),
    );
    expect(await stored(id)).toBe('2026-01-15T09:00:00.000Z');
  });

  it('fiche admin : la date est affichée en heure de Paris', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const id = await makeNeed({
      authorId: admin.id,
      startsAt: new Date('2026-07-01T08:00:00Z'),
      recurrence: 'WEEKLY',
      recurrenceEnd: new Date('2026-09-30T00:00:00Z'),
    });
    const text = textOf(await as(admin, () => AdminBesoin({ params: Promise.resolve({ id }) })));
    expect(text).toContain('01/07/2026 10:00');
    expect(text).toContain('30/09/2026');
  });

  it('rappel e-mail : l’heure annoncée est celle qui a été saisie', async () => {
    process.env.CRON_SECRET = 's';
    const author = await makeUser();
    const volunteer = await makeUser();
    // Dans 3 heures, à la minute près, saisi comme le ferait l'auteur (heure de Paris).
    const typed = toDateTimeInput(new Date(Date.now() + 3 * 3600 * 1000));
    await as(author, () => createNeed(needForm({ startsAt: typed }))).catch(() => {});
    const need = await prisma.need.findFirstOrThrow();
    await prisma.commitment.create({ data: { userId: volunteer.id, needId: need.id } });
    await cron(
      new Request('http://localhost/api/cron/reminders', {
        method: 'POST',
        headers: { authorization: 'Bearer s' },
      }),
    );
    const reminder = sentEmails.find((e) => e.to === volunteer.email);
    expect(reminder?.text).toContain(`à ${typed.slice(11)}`);
    delete process.env.CRON_SECRET;
  });
});

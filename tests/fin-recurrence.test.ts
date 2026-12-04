import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { createNeed, updateNeed } from '@/server/actions';
import NouveauBesoin from '@/app/app/besoins/nouveau/page';
import ModifierBesoin from '@/app/app/besoins/[id]/modifier/page';
import { FormError } from '@/components/FormError';
import { as } from './context';
import { makeNeed, makeUser, needForm } from './fixtures';

const NEW = 'REDIRECT:/app/besoins/nouveau?erreur=formulaire&detail=';
const weekly = (recurrenceEnd: string, startsAt = '2027-01-04T10:00') =>
  needForm({ recurrence: 'WEEKLY', startsAt, recurrenceEnd });

type Props = { children?: ReactNode; role?: string; message?: string | null };
function* walk(node: ReactNode): Generator<ReactElement<Props> | string> {
  if (Array.isArray(node)) for (const child of node) yield* walk(child);
  else if (typeof node === 'string' || typeof node === 'number') yield String(node);
  else if (isValidElement<Props>(node)) {
    // Le message est rendu par <FormError> : on le développe comme le ferait React.
    if (node.type === FormError)
      return yield* walk(FormError({ message: node.props.message ?? null }));
    yield node;
    yield* walk(node.props.children);
  }
}
/** Texte de l'alerte (role="alert") affichée par la page, ou null. */
function alertOf(node: ReactNode) {
  for (const el of walk(node)) {
    if (typeof el !== 'string' && el.props.role === 'alert')
      return [...walk(el.props.children)].filter((n) => typeof n === 'string').join('');
  }
  return null;
}

describe('fin de récurrence : création', () => {
  it('une date invalide est refusée clairement, sans rien créer', async () => {
    const user = await makeUser();
    for (const value of [
      'abc',
      '2027-02-30',
      '2027-13-01',
      '31/12/2027',
      '2027-1-5',
      '2027-01-05T00:00',
    ])
      await expect(as(user, () => createNeed(weekly(value)))).rejects.toThrow(`${NEW}fin-invalide`);
    expect(await prisma.need.count()).toBe(0);
  });

  it('une fin avant la date de début est refusée', async () => {
    const user = await makeUser();
    await expect(as(user, () => createNeed(weekly('2027-01-03')))).rejects.toThrow(
      `${NEW}fin-avant-debut`,
    );
    expect(await prisma.need.count()).toBe(0);
  });

  it('une fin le jour même ou plus tard est acceptée, stockée à minuit UTC', async () => {
    const user = await makeUser();
    for (const value of ['2027-01-04', '2027-02-28', '2028-02-29']) {
      await expect(as(user, () => createNeed(weekly(value)))).rejects.toThrow(
        'REDIRECT:/app/mes-besoins',
      );
      const need = await prisma.need.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
      expect(need.recurrenceEnd?.toISOString()).toBe(`${value}T00:00:00.000Z`);
    }
  });

  it('sans date de fin : série sans limite', async () => {
    const user = await makeUser();
    await expect(as(user, () => createNeed(weekly('')))).rejects.toThrow(
      'REDIRECT:/app/mes-besoins',
    );
    expect((await prisma.need.findFirstOrThrow()).recurrenceEnd).toBeNull();
  });
});

describe('fin de récurrence : modification', () => {
  it('refusée clairement, le besoin reste inchangé', async () => {
    const user = await makeUser();
    const end = new Date('2027-06-30T00:00:00Z');
    const id = await makeNeed({ authorId: user.id, recurrence: 'WEEKLY', recurrenceEnd: end });
    for (const [value, code] of [
      ['pas-une-date', 'fin-invalide'],
      ['2027-01-01', 'fin-avant-debut'],
    ])
      await expect(
        as(user, () => updateNeed(id, weekly(value, '2027-01-04T10:00'))),
      ).rejects.toThrow(`REDIRECT:/app/besoins/${id}/modifier?erreur=formulaire&detail=${code}`);
    expect(await prisma.need.findUniqueOrThrow({ where: { id } })).toMatchObject({
      title: `Besoin ${id}`,
      recurrenceEnd: end,
    });
  });
});

describe('message affiché', () => {
  it('le formulaire de création explique le refus', async () => {
    const user = await makeUser();
    const page = (detail?: string) =>
      as(user, () =>
        NouveauBesoin({ searchParams: Promise.resolve({ erreur: 'formulaire', detail }) }),
      );
    expect(alertOf(await page('fin-invalide'))).toBe(
      'La date de fin de la récurrence n’est pas une date valide.',
    );
    expect(alertOf(await page('fin-avant-debut'))).toBe(
      'La fin de la récurrence ne peut pas précéder la date de début.',
    );
    expect(alertOf(await page('inconnu'))).toBe('Le formulaire contient une erreur.');
    expect(alertOf(await as(user, () => NouveauBesoin({})))).toBeNull();
  });

  it('le formulaire de modification aussi', async () => {
    const user = await makeUser();
    const id = await makeNeed({ authorId: user.id });
    const page = await as(user, () =>
      ModifierBesoin({
        params: Promise.resolve({ id }),
        searchParams: Promise.resolve({ erreur: 'formulaire', detail: 'fin-avant-debut' }),
      }),
    );
    expect(alertOf(page)).toBe('La fin de la récurrence ne peut pas précéder la date de début.');
  });
});

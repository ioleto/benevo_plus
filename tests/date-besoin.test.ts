import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import Mission from '@/app/app/besoins/[id]/page';
import { as } from './context';
import { makeNeed, makeUser } from './fixtures';

type Props = { children?: ReactNode; dateTime?: string };
function* walk(node: ReactNode): Generator<ReactElement<Props> | string> {
  if (Array.isArray(node)) for (const child of node) yield* walk(child);
  else if (typeof node === 'string' || typeof node === 'number') yield String(node);
  else if (isValidElement<Props>(node)) {
    yield node;
    yield* walk(node.props.children);
  }
}
const textOf = (node: ReactNode) =>
  [...walk(node)].filter((n): n is string => typeof n === 'string').join('');

const initialZone = process.env.TZ;
afterEach(() => {
  if (initialZone === undefined) delete process.env.TZ;
  else process.env.TZ = initialZone;
});

describe('date de début sur la fiche du besoin', () => {
  const render = async (startsAt: Date | null) => {
    const author = await makeUser();
    const volunteer = await makeUser();
    const id = await makeNeed({ authorId: author.id, startsAt });
    return as(volunteer, () => Mission({ params: Promise.resolve({ id }) }));
  };

  it('un bénévole voit la date et l’heure en heure de Paris, été comme hiver', async () => {
    process.env.TZ = 'UTC'; // comme le conteneur de production
    const summer = await render(new Date('2026-07-01T08:00:00Z'));
    expect(textOf(summer)).toContain('Le mercredi 1 juillet 2026 à 10:00');
    const winter = await render(new Date('2027-01-15T09:00:00Z'));
    expect(textOf(winter)).toContain('Le vendredi 15 janvier 2027 à 10:00');
    const time = [...walk(winter)].find(
      (el): el is ReactElement<Props> => typeof el !== 'string' && el.type === 'time',
    );
    expect(time?.props.dateTime).toBe('2027-01-15T09:00:00.000Z');
  });

  it('sans date : « Date à convenir »', async () => {
    expect(textOf(await render(null))).toContain('Date à convenir');
  });
});

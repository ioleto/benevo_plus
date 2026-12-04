import { describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { communitySchema } from '@/lib/validation';
import { createCommunity, updateCommunity } from '@/server/actions';
import { as, type TestUser } from './context';
import { addMember, makeCommunity, makeUser } from './fixtures';

/** Exécute une action en ignorant sa redirection éventuelle (mock : erreur « REDIRECT:… »). */
const run = (user: TestUser, fn: () => Promise<unknown>) =>
  as(user, fn).catch((error: Error) => {
    if (!error.message.startsWith('REDIRECT:')) throw error;
  });

/** Formulaire tel que l'envoie le navigateur : les champs cachés de coordonnées sont toujours là. */
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries({ latitude: '', longitude: '', ...values }))
    data.set(key, value);
  return data;
};

describe('coordonnées facultatives des communautés', () => {
  it('vides, absentes ou valides : acceptées', () => {
    for (const values of [
      { name: 'Chorale', city: 'Lyon', latitude: '', longitude: '' },
      { name: 'Chorale' },
      { name: 'Chorale', latitude: '45.76', longitude: '4.83' },
      { name: 'Chorale', latitude: '-90', longitude: '180' },
    ])
      expect(communitySchema.safeParse(values).success, JSON.stringify(values)).toBe(true);
    expect(communitySchema.parse({ name: 'Chorale', latitude: '', longitude: '' })).toMatchObject({
      latitude: undefined,
      longitude: undefined,
    });
    expect(
      communitySchema.parse({ name: 'Chorale', latitude: '45.76', longitude: '4.83' }),
    ).toMatchObject({ latitude: 45.76, longitude: 4.83 });
  });

  it('invalides : refusées', () => {
    for (const [latitude, longitude] of [
      ['abc', '4'],
      ['91', '4'],
      ['45', '181'],
      ['45', 'Infinity'],
    ])
      expect(communitySchema.safeParse({ name: 'Chorale', latitude, longitude }).success).toBe(
        false,
      );
  });

  it('création d’une communauté avec une ville tapée sans choisir de suggestion', async () => {
    const user = await makeUser();
    await run(user, () => createCommunity(form({ name: 'Chorale', city: 'Lyon' })));
    const community = await prisma.community.findFirstOrThrow();
    expect(community).toMatchObject({ name: 'Chorale', city: 'Lyon', latitude: null });
  });

  it('paramètres d’une communauté sans coordonnées : enregistrés', async () => {
    const owner = await makeUser();
    const id = await makeCommunity();
    await addMember(owner.id, id, 'OWNER');
    await run(owner, () =>
      updateCommunity(id, form({ name: 'Nouveau nom', visibility: 'PUBLIC' })),
    );
    expect((await prisma.community.findUniqueOrThrow({ where: { id } })).name).toBe('Nouveau nom');
  });
});

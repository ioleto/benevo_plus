import { describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import { confirmCommitment, createNeed, updateNeed } from '@/server/actions';
import { act, as } from './context';
import { makeNeed, makeUser, needForm } from './fixtures';

const created = async () => prisma.need.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });

describe('points d’un besoin', () => {
  it('l’auteur choisit 5, 10, 20 ou 30 points', async () => {
    const user = await makeUser();
    for (const points of [5, 10, 20, 30]) {
      await expect(
        as(user, () => createNeed(needForm({ points: String(points) }))),
      ).rejects.toThrow('REDIRECT:/app/mes-besoins');
      expect((await created()).points).toBe(points);
    }
  });

  it('10 points par défaut si le champ est absent', async () => {
    const user = await makeUser();
    const form = needForm();
    form.delete('points');
    await expect(as(user, () => createNeed(form))).rejects.toThrow('REDIRECT:/app/mes-besoins');
    expect((await created()).points).toBe(10);
  });

  it('toute autre valeur est refusée', async () => {
    const user = await makeUser();
    for (const points of ['15', '0', '-10', '1000', '', 'abc', '10.5']) {
      await expect(as(user, () => createNeed(needForm({ points })))).rejects.toThrow(
        'REDIRECT:/app/besoins/nouveau?erreur=formulaire',
      );
    }
    expect(await prisma.need.count()).toBe(0);
  });

  it('l’auteur peut changer les points ; une valeur invalide ne modifie rien', async () => {
    const user = await makeUser();
    const id = await makeNeed({ authorId: user.id });
    await act(user, () => updateNeed(id, needForm({ points: '30' })));
    expect((await prisma.need.findUniqueOrThrow({ where: { id } })).points).toBe(30);
    await expect(
      as(user, () => updateNeed(id, needForm({ points: '500', title: 'Autre titre' }))),
    ).rejects.toThrow(`REDIRECT:/app/besoins/${id}/modifier?erreur=formulaire&detail=points`);
    expect(await prisma.need.findUniqueOrThrow({ where: { id } })).toMatchObject({
      points: 30,
      title: 'Titre modifié',
    });
  });

  it('la confirmation crédite les points choisis', async () => {
    const author = await makeUser();
    const volunteer = await makeUser();
    await as(author, () => createNeed(needForm({ points: '20' }))).catch(() => {});
    const need = await created();
    const c = await prisma.commitment.create({ data: { userId: volunteer.id, needId: need.id } });
    await as(author, () => confirmCommitment(c.id));
    expect((await prisma.user.findUniqueOrThrow({ where: { id: volunteer.id } })).points).toBe(20);
  });
});

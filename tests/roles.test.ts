import { describe, expect, it } from 'vitest';
import CommunitiesPage from '@/app/app/communautes/page';
import CommunitySettings from '@/app/app/communautes/[id]/parametres/page';
import { as } from './context';
import { addMember, makeCommunity, makeUser } from './fixtures';
import { textOf } from './render';

const RAW = /\b(OWNER|MANAGER|MEMBER)\b/;

describe('rôles affichés en français', () => {
  it('« Mes communautés » : Propriétaire, Responsable, Membre', async () => {
    const user = await makeUser();
    const roles = ['OWNER', 'MANAGER', 'MEMBER'] as const;
    for (const role of roles) await addMember(user.id, await makeCommunity(), role);
    const text = textOf(await as(user, () => CommunitiesPage({})));
    for (const label of ['Propriétaire ·', 'Responsable ·', 'Membre ·'])
      expect(text).toContain(label);
    expect(text).not.toMatch(RAW);
  });

  it('paramètres : rôle de chaque membre et bouton « Nommer responsable »', async () => {
    const owner = await makeUser();
    const manager = await makeUser();
    const member = await makeUser();
    const id = await makeCommunity();
    await addMember(owner.id, id, 'OWNER');
    await addMember(manager.id, id, 'MANAGER');
    await addMember(member.id, id, 'MEMBER');
    const text = textOf(
      await as(owner, () => CommunitySettings({ params: Promise.resolve({ id }) })),
    );
    for (const label of ['· Propriétaire', '· Responsable', '· Membre'])
      expect(text).toContain(label);
    expect(text).toContain('Nommer responsable');
    expect(text).toContain('Retirer le rôle de responsable');
    expect(text).not.toMatch(RAW);
    expect(text).not.toMatch(/Promouvoir admin|Retirer admin/);
  });
});

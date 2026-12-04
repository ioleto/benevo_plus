import { describe, expect, it } from 'vitest';
import { communityPopup, type MapCommunity } from '@/lib/carte';
import CommunitiesPage from '@/app/app/communautes/page';
import CommunityExplorer from '@/components/CommunityExplorer';
import { as, type TestUser } from './context';
import { addMember, makeCommunity, makeUser } from './fixtures';
import { walk } from './render';

type ExplorerProps = { communities: MapCommunity[]; mapCommunities: MapCommunity[] };
/** Données passées à la carte et à la liste de la page Communautés, pour cet utilisateur. */
async function explorer(user: TestUser) {
  const page = await as(user, () => CommunitiesPage({}));
  const el = [...walk(page)].find((n) => typeof n !== 'string' && n.type === CommunityExplorer);
  if (!el || typeof el === 'string') throw new Error('CommunityExplorer absent');
  return el.props as unknown as ExplorerProps;
}

describe('adhésion en attente', () => {
  it('la carte ne présente pas une demande en attente comme « Membre »', async () => {
    const owner = await makeUser();
    const applicant = await makeUser();
    const id = await makeCommunity({ memberApprovalRequired: true });
    await addMember(owner.id, id, 'OWNER');
    await addMember(applicant.id, id, 'MEMBER', false);

    const onMap = (await explorer(applicant)).mapCommunities.find((c) => c.id === id);
    expect(onMap).toMatchObject({ isMember: false, isPending: true });
    expect(onMap?._count.members).toBe(1);
    const popup = communityPopup(onMap!);
    expect(popup).not.toContain('Membre ·');
    expect(popup).toContain('Demande en attente');
    expect(popup).toContain('1 membre<');

    // Le membre validé reste « Membre ».
    const forOwner = (await explorer(owner)).mapCommunities.find((c) => c.id === id);
    expect(forOwner).toMatchObject({ isMember: true, isPending: false });
    expect(communityPopup(forOwner!)).toContain('⭐ Membre');
  });

  it('les demandes en attente ne comptent pas dans le nombre de membres', async () => {
    const owner = await makeUser();
    const visitor = await makeUser();
    const id = await makeCommunity({ memberApprovalRequired: true });
    await addMember(owner.id, id, 'OWNER');
    for (let i = 0; i < 3; i++) await addMember((await makeUser()).id, id, 'MEMBER', false);

    const { communities, mapCommunities } = await explorer(visitor);
    expect(communities.find((c) => c.id === id)?._count.members).toBe(1);
    expect(mapCommunities.find((c) => c.id === id)?._count.members).toBe(1);
  });
});

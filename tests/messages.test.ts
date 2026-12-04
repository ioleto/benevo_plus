import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { prisma } from '@/lib/prisma';
import {
  acceptTerms,
  createCommunity,
  createNeed,
  joinCommunity,
  joinPublicCommunity,
  swipe,
  updateCommunity,
  updateNeed,
} from '@/server/actions';
import { ERREURS, SUCCES, noticeFrom } from '@/lib/messages';
import { NEED_FORM_ERRORS } from '@/lib/validation';
import AppHome from '@/app/app/page';
import Bienvenue from '@/app/app/bienvenue/page';
import Mission from '@/app/app/besoins/[id]/page';
import NouveauBesoin from '@/app/app/besoins/nouveau/page';
import MesBesoins from '@/app/app/mes-besoins/page';
import CommunitiesPage from '@/app/app/communautes/page';
import CommunityPage from '@/app/app/communautes/[id]/page';
import CommunitySettings from '@/app/app/communautes/[id]/parametres/page';
import { act, as, type TestUser } from './context';
import { addMember, makeCommunity, makeNeed, makeUser, needForm } from './fixtures';
import { noticeOf } from './render';

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
/** Paramètres d'URL d'une redirection, tels que la page les reçoit. */
const paramsOf = (url: string | null) =>
  Promise.resolve(Object.fromEntries(new URL(url ?? '/', 'http://x').searchParams));
const alert = (text: string) => ({ role: 'alert', text });
const status = (text: string) => ({ role: 'status', text });

describe('messages : correspondance code → texte', () => {
  it('un code inconnu n’affiche rien', () => {
    expect(noticeFrom(undefined)).toBeNull();
    expect(noticeFrom({ erreur: 'inexistant' })).toBeNull();
    expect(noticeFrom({ ok: '<script>' })).toBeNull();
    expect(noticeFrom({ erreur: 'code' })).toEqual({ tone: 'erreur', text: ERREURS.code });
    expect(noticeFrom({ ok: 'engage' })).toEqual({ tone: 'succes', text: SUCCES.engage });
  });

  it('chaque code écrit en dur dans les actions a un message', () => {
    const source = readFileSync(join(__dirname, '../src/server/actions.ts'), 'utf8');
    const codes = (key: string) =>
      [...source.matchAll(new RegExp(`[?&]${key}=([a-z-]+)`, 'g'))].map((m) => m[1]);
    for (const code of codes('ok')) expect(SUCCES, code).toHaveProperty(code);
    for (const code of codes('erreur')) expect(ERREURS, code).toHaveProperty(code);
    for (const code of codes('detail')) expect(NEED_FORM_ERRORS, code).toHaveProperty(code);
    expect(codes('erreur').length).toBeGreaterThan(3);
  });
});

describe('erreurs affichées hors formulaires de besoin', () => {
  it('bienvenue : CGU non cochées', async () => {
    const user = await makeUser();
    const url = await act(user, () => acceptTerms(form({})));
    expect(url).toBe('/app/bienvenue?erreur=cgu');
    const page = await as(user, () => Bienvenue({ searchParams: paramsOf(url) }));
    expect(noticeOf(page)).toEqual(alert(ERREURS.cgu));
  });

  it('communautés : code d’invitation inconnu', async () => {
    const user = await makeUser();
    const url = await act(user, () => joinCommunity(form({ code: 'inconnu' })));
    expect(url).toBe('/app/communautes?erreur=code');
    const page = await as(user, () => CommunitiesPage({ searchParams: paramsOf(url) }));
    expect(noticeOf(page)).toEqual(alert(ERREURS.code));
  });

  it('communautés : adhésion directe impossible (code exigé)', async () => {
    const user = await makeUser();
    const id = await makeCommunity({ accessCodeRequired: true });
    const url = await act(user, () => joinPublicCommunity(id));
    expect(url).toBe('/app/communautes?erreur=adhesion');
    const page = await as(user, () => CommunitiesPage({ searchParams: paramsOf(url) }));
    expect(noticeOf(page)).toEqual(alert(ERREURS.adhesion));
  });

  it('communautés : création refusée, le champ en cause est nommé', async () => {
    const user = await makeUser();
    expect(await act(user, () => createCommunity(form({ name: 'ab' })))).toBe(
      '/app/communautes?erreur=nom',
    );
    expect(
      await act(user, () => createCommunity(form({ name: 'Chorale', city: 'x'.repeat(81) }))),
    ).toBe('/app/communautes?erreur=ville');
    expect(await prisma.community.count()).toBe(0);
    const page = await as(user, () =>
      CommunitiesPage({ searchParams: paramsOf('/app/communautes?erreur=nom') }),
    );
    expect(noticeOf(page)).toEqual(alert(ERREURS.nom));
  });

  it('paramètres de la communauté : une saisie invalide n’est plus ignorée en silence', async () => {
    const owner = await makeUser();
    const id = await makeCommunity();
    await addMember(owner.id, id, 'OWNER');
    const url = await act(owner, () =>
      updateCommunity(id, form({ name: 'x', visibility: 'PUBLIC' })),
    );
    expect(url).toBe(`/app/communautes/${id}/parametres?erreur=nom`);
    expect((await prisma.community.findUniqueOrThrow({ where: { id } })).name).toBe(id);
    const page = await as(owner, () =>
      CommunitySettings({ params: Promise.resolve({ id }), searchParams: paramsOf(url) }),
    );
    expect(noticeOf(page)).toEqual(alert(ERREURS.nom));
  });

  it('nouveau besoin : communauté dont on n’est pas membre validé', async () => {
    const user = await makeUser();
    const id = await makeCommunity();
    await addMember(user.id, id, 'MEMBER', false);
    const url = await act(user, () => createNeed(needForm({ communityId: id })));
    expect(url).toBe('/app/besoins/nouveau?erreur=formulaire&detail=communaute');
    const page = await as(user, () => NouveauBesoin({ searchParams: paramsOf(url) }));
    expect(noticeOf(page)).toEqual(alert(NEED_FORM_ERRORS.communaute));
  });
});

describe('« J’aide ! » : retour vers la page d’origine, avec un message', () => {
  const setup = async (slots = 2) => {
    const author = await makeUser();
    const needId = await makeNeed({ authorId: author.id, slots });
    return { author, needId };
  };
  const fill = async (needId: string) => {
    const other = await makeUser();
    await prisma.commitment.create({ data: { userId: other.id, needId } });
  };
  const feed = (user: TestUser, url: string | null) =>
    as(user, () => AppHome({ searchParams: paramsOf(url) }));
  const fiche = (user: TestUser, id: string, url: string | null) =>
    as(user, () => Mission({ params: Promise.resolve({ id }), searchParams: paramsOf(url) }));

  it('depuis le fil : engagement confirmé', async () => {
    const { needId } = await setup();
    const user = await makeUser();
    const url = await act(user, () => swipe(needId, 'RIGHT', 'fil'));
    expect(url).toBe('/app?ok=engage');
    expect(noticeOf(await feed(user, url))).toEqual(status(SUCCES.engage));
  });

  it('depuis la fiche : engagement confirmé sur la fiche', async () => {
    const { needId } = await setup();
    const user = await makeUser();
    const url = await act(user, () => swipe(needId, 'RIGHT', 'fiche'));
    expect(url).toBe(`/app/besoins/${needId}?ok=engage`);
    expect(noticeOf(await fiche(user, needId, url))).toEqual(status(SUCCES.engage));
  });

  it('mission complétée entre-temps : refus expliqué, sans engagement', async () => {
    const { needId } = await setup(1);
    await fill(needId);
    const user = await makeUser();
    expect(await act(user, () => swipe(needId, 'RIGHT', 'fil'))).toBe('/app?erreur=complet');
    const url = await act(user, () => swipe(needId, 'RIGHT', 'fiche'));
    expect(url).toBe(`/app/besoins/${needId}?erreur=complet`);
    expect(await prisma.commitment.count({ where: { needId, userId: user.id } })).toBe(0);
    expect(noticeOf(await fiche(user, needId, url))).toEqual(alert(ERREURS.complet));
    expect(noticeOf(await feed(user, '/app?erreur=complet'))).toEqual(alert(ERREURS.complet));
  });

  it('mission inaccessible : refus expliqué', async () => {
    const author = await makeUser();
    const community = await makeCommunity({ visibility: 'PRIVATE' });
    const needId = await makeNeed({ authorId: author.id, communityId: community });
    const outsider = await makeUser();
    expect(await act(outsider, () => swipe(needId, 'RIGHT', 'fil'))).toBe(
      '/app?erreur=indisponible',
    );
    expect(await act(author, () => swipe(needId, 'RIGHT', 'fiche'))).toBe(
      `/app/besoins/${needId}?erreur=indisponible`,
    );
  });

  it('« Passer » revient au fil, qui propose d’annuler', async () => {
    const { needId } = await setup();
    const user = await makeUser();
    expect(await act(user, () => swipe(needId, 'LEFT', 'fil'))).toBe(`/app?passe=${needId}`);
  });
});

describe('confirmations', () => {
  it('besoin créé : publié ou en attente de validation', async () => {
    const user = await makeUser();
    const url = await act(user, () => createNeed(needForm()));
    expect(url).toBe('/app/mes-besoins?ok=publie');
    expect(noticeOf(await as(user, () => MesBesoins({ searchParams: paramsOf(url) })))).toEqual(
      status(SUCCES.publie),
    );
    const community = await makeCommunity();
    await addMember(user.id, community, 'MEMBER');
    const pending = await act(user, () => createNeed(needForm({ communityId: community })));
    expect(pending).toBe('/app/mes-besoins?ok=attente');
    expect(noticeOf(await as(user, () => MesBesoins({ searchParams: paramsOf(pending) })))).toEqual(
      status(SUCCES.attente),
    );
  });

  it('besoin modifié : retour sur la fiche avec confirmation', async () => {
    const author = await makeUser();
    const id = await makeNeed({ authorId: author.id });
    const url = await act(author, () => updateNeed(id, needForm({ title: 'Nouveau titre' })));
    expect(url).toBe(`/app/besoins/${id}?ok=modifie`);
    const page = await as(author, () =>
      Mission({ params: Promise.resolve({ id }), searchParams: paramsOf(url) }),
    );
    expect(noticeOf(page)).toEqual(status(SUCCES.modifie));
  });

  it('besoin modifié par un membre simple : il repasse en validation, et c’est dit', async () => {
    const author = await makeUser();
    const community = await makeCommunity();
    await addMember(author.id, community, 'MEMBER');
    const id = await makeNeed({ authorId: author.id, communityId: community });
    const url = await act(author, () => updateNeed(id, needForm()));
    expect(url).toBe(`/app/besoins/${id}?ok=modifie-attente`);
    const page = await as(author, () =>
      Mission({ params: Promise.resolve({ id }), searchParams: paramsOf(url) }),
    );
    expect(noticeOf(page)).toEqual(status(SUCCES['modifie-attente']));
  });

  it('communauté créée : on arrive sur sa page', async () => {
    const user = await makeUser();
    const url = await act(user, () => createCommunity(form({ name: 'Chorale', city: 'Lyon' })));
    const created = await prisma.community.findFirstOrThrow();
    expect(url).toBe(`/app/communautes/${created.id}?ok=communaute-creee`);
    const page = await as(user, () =>
      CommunityPage({ params: Promise.resolve({ id: created.id }), searchParams: paramsOf(url) }),
    );
    expect(noticeOf(page)).toEqual(status(SUCCES['communaute-creee']));
  });

  it('adhésion : bienvenue, ou demande envoyée si une validation est requise', async () => {
    const user = await makeUser();
    const open = await makeCommunity();
    const moderated = await makeCommunity({ memberApprovalRequired: true });
    expect(await act(user, () => joinPublicCommunity(open))).toBe(
      `/app/communautes/${open}?ok=bienvenue`,
    );
    const url = await act(user, () => joinCommunity(form({ code: `code-${moderated}` })));
    expect(url).toBe(`/app/communautes/${moderated}?ok=demande-envoyee`);
    const page = await as(user, () =>
      CommunityPage({ params: Promise.resolve({ id: moderated }), searchParams: paramsOf(url) }),
    );
    expect(noticeOf(page)).toEqual(status(SUCCES['demande-envoyee']));
    // Déjà en attente : le message reste « demande envoyée », pas « bienvenue ».
    expect(await act(user, () => joinPublicCommunity(moderated))).toBe(
      `/app/communautes/${moderated}?ok=demande-envoyee`,
    );
  });

  it('paramètres de la communauté enregistrés', async () => {
    const owner = await makeUser();
    const id = await makeCommunity();
    await addMember(owner.id, id, 'OWNER');
    const url = await act(owner, () =>
      updateCommunity(id, form({ name: 'Nouveau nom', visibility: 'PUBLIC' })),
    );
    expect(url).toBe(`/app/communautes/${id}/parametres?ok=parametres`);
    expect((await prisma.community.findUniqueOrThrow({ where: { id } })).name).toBe('Nouveau nom');
    const page = await as(owner, () =>
      CommunitySettings({ params: Promise.resolve({ id }), searchParams: paramsOf(url) }),
    );
    expect(noticeOf(page)).toEqual(status(SUCCES.parametres));
  });
});

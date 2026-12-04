import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { generateMetadata as needTitle } from '@/app/app/besoins/[id]/layout';
import { generateMetadata as communityTitle } from '@/app/app/communautes/[id]/layout';
import { prisma } from '@/lib/prisma';
import { pageTitle } from '@/lib/titles';
import { as } from './context';
import { addMember, makeCommunity, makeNeed, makeUser } from './fixtures';

const APP = join(__dirname, '../src/app');
const pages = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? pages(join(dir, e.name))
      : ['page.tsx', 'not-found.tsx'].includes(e.name)
        ? [join(dir, e.name)]
        : [],
  );
/** Fichiers rendus pour une page : la page et tous ses layouts, de la racine à la page. */
const chain = (page: string) => {
  const files = [page];
  for (let dir = dirname(page); dir.startsWith(APP); dir = dirname(dir))
    if (existsSync(join(dir, 'layout.tsx'))) files.push(join(dir, 'layout.tsx'));
  return files;
};
const route = (page: string) => '/' + relative(APP, dirname(page)).replace(/\\/g, '/');
// Pages qui ne font que rediriger.
const REDIRECTS = ['/app/fil'];

/** Titre défini au plus près de la page (page, puis layouts), hors titre par défaut du site. */
function titleSource(page: string) {
  for (const file of chain(page)) {
    if (file === join(APP, 'layout.tsx')) return null;
    const source = readFileSync(file, 'utf8');
    const fixed = /export const metadata[^=]*=\s*\{\s*title:\s*(?:pageTitle\()?(['"])(.+?)\1/.exec(
      source,
    );
    if (fixed) return fixed[2];
    if (/export async function generateMetadata/.test(source)) return `dynamique:${route(file)}`;
  }
  return null;
}

describe('titres d’onglet', () => {
  const all = pages(APP).filter((p) => !REDIRECTS.includes(route(p)));

  it('chaque page a son propre titre (pas seulement « Bénévo+ »)', () => {
    const titles = new Map<string, string>();
    for (const page of all) {
      if (route(page) === '/' && page.endsWith('page.tsx')) continue; // L'accueil : titre du site.
      const title = titleSource(page);
      expect(title, route(page)).not.toBeNull();
      expect(titles.get(title!), `${page} a le même titre`).toBeUndefined();
      titles.set(title!, page);
    }
    expect(titles.size).toBeGreaterThan(20);
  });

  it('sous /app, chaque titre est absolu (« … · Bénévo+ »), jamais une chaîne simple', () => {
    // Une chaîne simple dans un layout de /app ferait perdre le suffixe aux pages en dessous.
    for (const page of all.filter((p) => route(p).startsWith('/app')))
      for (const file of chain(page).filter((f) => f !== join(APP, 'layout.tsx'))) {
        const source = readFileSync(file, 'utf8');
        expect(source, relative(APP, file)).not.toMatch(
          /export const metadata[^=]*=\s*\{\s*title:\s*['"{]/,
        );
      }
    expect(pageTitle('Fil')).toEqual({ absolute: 'Fil · Bénévo+' });
  });

  it('fiche d’un besoin : son titre, seulement pour qui peut le voir', async () => {
    const author = await makeUser();
    const outsider = await makeUser();
    const community = await makeCommunity({ visibility: 'PRIVATE' });
    const id = await makeNeed({ authorId: author.id, communityId: community });
    await prisma.need.update({ where: { id }, data: { title: 'Réunion secrète' } });
    const params = Promise.resolve({ id });
    expect(await as(author, () => needTitle({ params }))).toEqual({
      title: pageTitle('Réunion secrète'),
    });
    expect(await as(outsider, () => needTitle({ params }))).toEqual({
      title: pageTitle('Mission'),
    });
    expect(
      await as(author, () => needTitle({ params: Promise.resolve({ id: 'inconnu' }) })),
    ).toEqual({ title: pageTitle('Mission') });
  });

  it('communauté : son nom, sauf communauté privée pour qui n’en est pas membre', async () => {
    const member = await makeUser();
    const outsider = await makeUser();
    const admin = await makeUser({ role: 'ADMIN' });
    const priv = await makeCommunity({ visibility: 'PRIVATE' });
    const pub = await makeCommunity();
    await addMember(member.id, priv);
    const title = (id: string) => communityTitle({ params: Promise.resolve({ id }) });
    expect(await as(member, () => title(priv))).toEqual({ title: pageTitle(priv) });
    expect(await as(admin, () => title(priv))).toEqual({ title: pageTitle(priv) });
    expect(await as(outsider, () => title(priv))).toEqual({ title: pageTitle('Communauté') });
    expect(await as(outsider, () => title(pub))).toEqual({ title: pageTitle(pub) });
  });
});

describe('repères (landmarks)', () => {
  it('exactement un <main> par page, jamais imbriqué', () => {
    for (const page of pages(APP)) {
      if (REDIRECTS.includes(route(page))) continue;
      const mains = chain(page).reduce(
        (n, file) => n + (readFileSync(file, 'utf8').match(/<main[\s>]/g)?.length ?? 0),
        0,
      );
      expect(mains, relative(APP, page)).toBe(1);
    }
  });
});

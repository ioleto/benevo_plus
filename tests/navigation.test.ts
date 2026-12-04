import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { as } from './context';
import { makeUser } from './fixtures';

const nav = vi.hoisted(() => ({ pathname: '/app' }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const SRC = join(__dirname, '../src');
const read = (path: string) => readFileSync(join(SRC, path), 'utf8');

/** Barre d'onglets rendue en HTML pour une adresse donnée : [href, libellé, actif]. */
async function tabsAt(pathname: string) {
  nav.pathname = pathname;
  const { default: TabBar } = await import('@/components/TabBar');
  const html = renderToStaticMarkup(createElement(TabBar));
  return {
    html,
    tabs: [...html.matchAll(/<a ([^>]*)>(?:.*?)<\/svg><\/span>([^<]+)<\/a>/g)].map(
      ([, attrs, label]) => [
        attrs.match(/href="([^"]+)"/)?.[1],
        label,
        attrs.includes('aria-current="page"'),
      ],
    ),
  };
}

type Props = Record<string, unknown> & { children?: ReactNode };
function find(node: ReactNode, match: (el: ReactElement<Props>) => boolean): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, match));
  if (!isValidElement<Props>(node)) return [];
  const el = node as ReactElement<Props>;
  return [...(match(el) ? [el] : []), ...find(el.props.children, match)];
}

describe('barre d’onglets mobile', () => {
  it('cinq onglets, dans l’ordre validé : Fil, Engagements, Publier, Discussions, Profil', async () => {
    const { html, tabs } = await tabsAt('/app');
    expect(tabs.map(([href, label]) => [href, label])).toEqual([
      ['/app', 'Fil'],
      ['/app/mes-engagements', 'Engagements'],
      ['/app/besoins/nouveau', 'Publier'],
      ['/app/discussions', 'Discussions'],
      ['/app/profil', 'Profil'],
    ]);
    // Cachée sur grand écran, où l'en-tête affiche la navigation complète.
    expect(html).toMatch(/<nav [^>]*aria-label="Navigation principale"[^>]*class="[^"]*lg:hidden/);
    // Chaque onglet fait 64 px de haut (h-16), hauteur réservée en bas de page (4rem + bordure).
    expect(html.match(/<a [^>]*class="[^"]*\bh-16\b/g)).toHaveLength(5);
  });

  it('met en évidence l’onglet de la page courante', async () => {
    const active = async (path: string) =>
      (await tabsAt(path)).tabs.filter(([, , current]) => current).map(([, label]) => label);
    expect(await active('/app')).toEqual(['Fil']);
    expect(await active('/app/mes-engagements')).toEqual(['Engagements']);
    expect(await active('/app/besoins/nouveau')).toEqual(['Publier']);
    expect(await active('/app/discussions')).toEqual(['Discussions']);
    // Pages atteintes depuis le Profil
    for (const path of [
      '/app/profil',
      '/app/communautes',
      '/app/communautes/c1',
      '/app/mes-besoins',
      '/app/classement',
    ])
      expect(await active(path)).toEqual(['Profil']);
    // Une fiche de mission n'appartient à aucun onglet
    expect(await active('/app/besoins/abc')).toEqual([]);
  });

  it('est affichée dans toutes les pages de /app', async () => {
    const { default: AppLayout } = await import('@/app/app/layout');
    const { default: TabBar } = await import('@/components/TabBar');
    const user = await makeUser();
    const tree = await as(user, () => AppLayout({ children: null }));
    expect(find(tree, (el) => el.type === TabBar)).toHaveLength(1);
  });

  it('réserve sa hauteur en bas de page (pied de page, champ de message, notifications)', () => {
    const css = read('app/globals.css');
    expect(css).toMatch(/:has\(\[data-tabbar\]\)\s*\{\s*--tabbar: calc\(4rem \+ 1px/);
    expect(css).toMatch(/body\s*\{[^}]*padding-bottom:\s*var\(--tabbar\)/);
    expect(read('components/TabBar.tsx')).toMatch(/data-tabbar/);
  });

  it('la notification flottante s’affiche au-dessus de la barre', () => {
    expect(read('components/Toast.tsx')).toMatch(/fixed[^"]*bottom-\[calc\(var\(--tabbar\)\+/);
  });
});

describe('Profil : accès aux pages hors onglets', () => {
  const links = async (role: 'USER' | 'ADMIN') => {
    const { default: Profil } = await import('@/app/app/profil/page');
    const user = await makeUser({ role });
    const tree = await as(user, () => Profil());
    return find(tree, (el) => typeof el.props.href === 'string').map((el) => el.props.href);
  };

  it('Communautés, Mes besoins et Classement sont accessibles depuis le Profil', async () => {
    const hrefs = await links('USER');
    expect(hrefs).toEqual(
      expect.arrayContaining(['/app/communautes', '/app/mes-besoins', '/app/classement']),
    );
    expect(hrefs).not.toContain('/app/admin');
  });

  it('un administrateur y trouve aussi l’administration', async () => {
    expect(await links('ADMIN')).toContain('/app/admin');
  });
});

describe('zones tactiles d’au moins 44 px', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? files(join(dir, e.name))
        : e.name.endsWith('.tsx')
          ? [join(dir, e.name)]
          : [],
    );

  it('la classe « cible » garantit 44 px de haut, « cible-icone » 44 × 44 px', () => {
    const css = read('app/globals.css');
    expect(css).toMatch(/\.cible\s*\{\s*@apply[^;]*min-h-11 min-w-11/);
    expect(css).toMatch(/\.cible-icone\s*\{\s*@apply[^;]*h-11 w-11/);
  });

  it('liens « ← Retour » et liens du pied de page', () => {
    const offenders: string[] = [];
    for (const file of files(SRC)) {
      const source = readFileSync(file, 'utf8');
      for (const m of source.matchAll(/←/g)) {
        const tag = source.slice(source.lastIndexOf('<Link', m.index), m.index);
        if (!/className="[^"]*\b(cible|btn[\w-]*)\b/.test(tag))
          offenders.push(`${relative(SRC, file)}:${source.slice(0, m.index).split('\n').length}`);
      }
    }
    expect(offenders).toEqual([]);
    const footer = read('app/layout.tsx').split('<footer')[1];
    expect(footer.match(/<Link [^>]*className="cible"/g)).toHaveLength(4);
  });

  it('boutons-icônes et cases à cocher', () => {
    expect(read('components/CloseNeedButton.tsx')).toMatch(/className="cible-icone/);
    expect(read('app/app/mes-besoins/page.tsx')).toMatch(/aria-label="Modifier le besoin"/);
    expect(read('app/app/mes-besoins/page.tsx')).toMatch(
      /className="cible-icone[^"]*"\s*aria-label="Modifier/,
    );
    expect(read('components/NeedParticipants.tsx').match(/className="cible/g)).toHaveLength(2);
    // Titres cliquables des cartes du fil et de « Mes besoins »
    for (const page of ['app/app/page.tsx', 'app/app/mes-besoins/page.tsx'])
      expect(read(page)).toMatch(/href=\{`\/app\/besoins\/\$\{n\.id\}`\} className="cible/);
    const profil = read('app/app/profil/page.tsx');
    expect(profil.match(/<label className="flex min-h-11/g)).toHaveLength(2);
  });
});

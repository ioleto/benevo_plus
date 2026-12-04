import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import tailwind from '../tailwind.config';
import NouveauBesoin from '@/app/app/besoins/nouveau/page';
import ModifierBesoin from '@/app/app/besoins/[id]/modifier/page';
import CommunitiesPage from '@/app/app/communautes/page';
import CommunitySettings from '@/app/app/communautes/[id]/parametres/page';
import Profil from '@/app/app/profil/page';
import Mission from '@/app/app/besoins/[id]/page';
import { Field } from '@/components/Field';
import { as } from './context';
import { addMember, makeCommunity, makeNeed, makeUser } from './fixtures';

const SRC = join(__dirname, '../src');

/** Rapport de contraste WCAG entre deux couleurs « #rrggbb ». */
function contrast(a: string, b: string) {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

type Props = Record<string, unknown> & { children?: ReactNode };
/** Contrôles de formulaire rendus, avec leur libellé éventuel (ancêtre <label> ou <Field>). */
function controls(node: ReactNode, labelled = false, ids = new Set<string>()) {
  const found: { name: string; type: string; labelled: boolean; id?: string }[] = [];
  const visit = (n: ReactNode, inLabel: boolean) => {
    if (Array.isArray(n)) return n.forEach((c) => visit(c, inLabel));
    if (!isValidElement<Props>(n)) return;
    const el = n as ReactElement<Props>;
    if (el.type === 'label' && el.props.htmlFor) ids.add(String(el.props.htmlFor));
    const isLabel = el.type === 'label' || el.type === Field;
    if (el.type === 'input' || el.type === 'select' || el.type === 'textarea') {
      const type = String(el.props.type ?? el.type);
      if (type !== 'hidden' && type !== 'submit')
        found.push({
          name: String(el.props.name ?? '?'),
          type,
          labelled: inLabel,
          id: el.props.id as string | undefined,
        });
    }
    visit(el.props.children, inLabel || isLabel);
  };
  visit(node, labelled);
  return found.map((c) => ({ ...c, labelled: c.labelled || (c.id ? ids.has(c.id) : false) }));
}
const unlabelled = (node: ReactNode) =>
  controls(node)
    .filter((c) => !c.labelled)
    .map((c) => `${c.type}[name=${c.name}]`);

describe('libellés des formulaires', () => {
  it('publier un besoin : chaque champ a un libellé', async () => {
    const user = await makeUser();
    const page = await as(user, () => NouveauBesoin({}));
    expect(controls(page).length).toBeGreaterThanOrEqual(10); // + la ville (composant client, vérifié à part)
    expect(unlabelled(page)).toEqual([]);
  });

  it('modifier un besoin : chaque champ a un libellé', async () => {
    const user = await makeUser();
    const id = await makeNeed({ authorId: user.id });
    const page = await as(user, () => ModifierBesoin({ params: Promise.resolve({ id }) }));
    expect(controls(page).length).toBeGreaterThanOrEqual(9);
    expect(unlabelled(page)).toEqual([]);
  });

  it('communautés, paramètres, profil, discussion : chaque champ a un libellé', async () => {
    const owner = await makeUser();
    const id = await makeCommunity();
    await addMember(owner.id, id, 'OWNER');
    const needId = await makeNeed({ authorId: owner.id });
    const pages = await as(owner, async () => [
      await CommunitiesPage({}),
      await CommunitySettings({ params: Promise.resolve({ id }) }),
      await Profil(),
      await Mission({ params: Promise.resolve({ id: needId }) }),
    ]);
    for (const page of pages) expect(unlabelled(page)).toEqual([]);
  });

  it('le champ « Ville » à suggestions a un libellé visible', () => {
    const source = readFileSync(join(SRC, 'components/CityAutocomplete.tsx'), 'utf8');
    expect(source).toMatch(/<label htmlFor=\{listId\}/);
    expect(source).not.toMatch(/<label[^>]*sr-only/);
  });
});

describe('contraste du texte', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? files(join(dir, e.name))
        : /\.tsx?$/.test(e.name)
          ? [join(dir, e.name)]
          : [],
    );

  it('le doré « texte » atteint 4,5:1 sur blanc et sur crème ; le doré clair, non', () => {
    const or = (tailwind.theme?.extend?.colors as Record<string, Record<string, string>>).or;
    for (const background of ['#FFFFFF', '#FBF7EF', '#F8FAFC'])
      expect(contrast(or.texte, background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(or.DEFAULT, '#FBF7EF')).toBeLessThan(3);
  });

  it('le doré clair ne sert plus au texte, sauf sur fond nuit et dans le logo', () => {
    const allowed = [
      'components/UserMenu.tsx', // initiales sur pastille nuit
      'app/layout.tsx', // logo « Bénévo+ »
      'app/app/layout.tsx', // logo « Bénévo+ »
    ];
    const offenders: string[] = [];
    for (const file of files(SRC)) {
      const name = relative(SRC, file).replace(/\\/g, '/');
      if (allowed.includes(name)) continue;
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i, lines) => {
          // Exception documentée sur la ligne précédente (fond nuit).
          if (/text-\[#c9a227\]/i.test(line) && !/fond nuit/.test(lines[i - 1] ?? ''))
            offenders.push(`${name}:${i + 1}`);
        });
    }
    expect(offenders).toEqual([]);
  });

  it('pas de texte gris trop pâle (noir à 50 % ou moins : 3,9:1)', () => {
    const offenders = files(SRC).filter((f) =>
      /text-black\/(50|40|30|20|10)\b/.test(readFileSync(f, 'utf8')),
    );
    expect(offenders.map((f) => relative(SRC, f))).toEqual([]);
    expect(contrast('#666666', '#FBF7EF')).toBeGreaterThanOrEqual(4.5); // noir à 60 % sur crème
  });
});

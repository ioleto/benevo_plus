import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MARKER_ICON, addCommunityMarkers, type MapCommunity } from '@/lib/carte';

const root = join(__dirname, '..');
const community = (over: Partial<MapCommunity> = {}): MapCommunity => ({
  id: 'c1',
  name: 'Paroisse',
  city: 'Lyon',
  latitude: 45.76,
  longitude: 4.83,
  _count: { members: 2 },
  ...over,
});

function fakeLeaflet() {
  const markers: { latlng: unknown; options: Record<string, unknown>; popup?: string }[] = [];
  const L = {
    icon: vi.fn((options: unknown) => ({ options })),
    marker: vi.fn((latlng: unknown, options: Record<string, unknown>) => {
      const entry: (typeof markers)[number] = { latlng, options };
      markers.push(entry);
      const marker = {
        addTo: () => marker,
        bindPopup: (html: string) => {
          entry.popup = html;
          return marker;
        },
      };
      return marker;
    }),
  };
  return { L, markers };
}

describe('marqueurs de la carte des communautés', () => {
  it('les images de l’icône sont servies depuis public/, identiques à celles de Leaflet', () => {
    const { iconUrl, iconRetinaUrl, shadowUrl } = MARKER_ICON;
    for (const url of [iconUrl, iconRetinaUrl, shadowUrl]) {
      expect(url).toMatch(/^\/leaflet\/[\w-]+\.png$/);
      const served = readFileSync(join(root, 'public', url));
      const original = readFileSync(
        join(root, 'node_modules/leaflet/dist/images', url.replace('/leaflet/', '')),
      );
      expect(served.equals(original), url).toBe(true);
    }
  });

  it('chaque communauté située a un marqueur avec cette icône (pas l’icône par défaut)', () => {
    const { L, markers } = fakeLeaflet();
    addCommunityMarkers(L as never, {} as never, [
      community(),
      community({ id: 'c2', name: 'Sans coordonnées', latitude: null, longitude: null }),
    ]);
    expect(L.icon).toHaveBeenCalledWith(MARKER_ICON);
    expect(markers).toHaveLength(1);
    expect(markers[0].latlng).toEqual([45.76, 4.83]);
    expect(markers[0].options.icon).toEqual({ options: MARKER_ICON });
    expect(markers[0].options.alt).toBe('Paroisse');
  });

  it('la bulle échappe le nom et pointe vers la communauté', () => {
    const { L, markers } = fakeLeaflet();
    addCommunityMarkers(L as never, {} as never, [
      community({ id: 'c 1', name: '<b>Chorale</b>', isMember: true, _count: { members: 1 } }),
    ]);
    expect(markers[0].popup).toBe(
      '<strong>&lt;b&gt;Chorale&lt;/b&gt;</strong><br>⭐ Membre · 1 membre<br><a href="/app/communautes/c%201">Découvrir</a>',
    );
  });

  it('aucun marqueur n’est créé ailleurs sans icône explicite', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
      );
    const offenders = files(join(root, 'src'))
      .filter((f) => !f.endsWith('lib/carte.ts'))
      .filter((f) => /\bL\.marker\(/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});

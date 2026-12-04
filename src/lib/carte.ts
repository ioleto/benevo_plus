import type * as Leaflet from 'leaflet';

/**
 * Icône des marqueurs, servie depuis public/leaflet/.
 *
 * L'icône par défaut de Leaflet devine l'adresse de ses images à partir de la feuille de style ;
 * une fois la CSS empaquetée par Next.js, elle cherche /app/marker-icon.png (404) et les
 * marqueurs s'affichent en image cassée.
 */
export const MARKER_ICON = {
  iconUrl: '/leaflet/marker-icon.png',
  iconRetinaUrl: '/leaflet/marker-icon-2x.png',
  shadowUrl: '/leaflet/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  tooltipAnchor: [16, -28],
  shadowSize: [41, 41],
} satisfies Leaflet.IconOptions;

export type MapCommunity = {
  id: string;
  name: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  _count: { members: number };
  /** Membre validé de la communauté. */
  isMember?: boolean;
  /** Demande d'adhésion en attente de validation. */
  isPending?: boolean;
};

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );

export function communityPopup(c: MapCommunity) {
  const members = c._count.members;
  const status = c.isMember ? '⭐ Membre · ' : c.isPending ? '⏳ Demande en attente · ' : '';
  return `<strong>${escapeHtml(c.name)}</strong><br>${status}${members} membre${members > 1 ? 's' : ''}<br><a href="/app/communautes/${encodeURIComponent(c.id)}">Découvrir</a>`;
}

/** Ajoute un marqueur par communauté située. */
export function addCommunityMarkers(
  L: Pick<typeof Leaflet, 'icon' | 'marker'>,
  map: Leaflet.Map,
  communities: MapCommunity[],
) {
  const icon = L.icon(MARKER_ICON);
  for (const c of communities) {
    if (c.latitude === null || c.longitude === null) continue;
    L.marker([c.latitude, c.longitude], { icon, alt: c.name })
      .addTo(map)
      .bindPopup(communityPopup(c));
  }
}

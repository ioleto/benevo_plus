/** Onglets de la barre de navigation mobile (validés : Fil, Engagements, Publier, Discussions, Profil). */
export const TABS = [
  { id: 'fil', href: '/app', label: 'Fil' },
  { id: 'engagements', href: '/app/mes-engagements', label: 'Engagements' },
  { id: 'publier', href: '/app/besoins/nouveau', label: 'Publier' },
  { id: 'discussions', href: '/app/discussions', label: 'Discussions' },
  { id: 'profil', href: '/app/profil', label: 'Profil' },
] as const;

export type TabId = (typeof TABS)[number]['id'];

/** Pages rangées sous « Profil » sur mobile : on les atteint depuis la page Profil. */
export const PROFILE_LINKS = [
  { href: '/app/communautes', label: 'Communautés', hint: 'Explorer, rejoindre ou créer' },
  { href: '/app/mes-besoins', label: 'Mes besoins', hint: 'Les missions que j’ai publiées' },
  { href: '/app/classement', label: 'Classement', hint: 'Les bénévoles les plus actifs' },
] as const;

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** Onglet à mettre en évidence pour une adresse donnée (aucun pour une fiche de mission). */
export function activeTab(pathname: string): TabId | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/app' || under(path, '/app/missions-passees')) return 'fil';
  if (under(path, '/app/mes-engagements')) return 'engagements';
  if (path === '/app/besoins/nouveau') return 'publier';
  if (under(path, '/app/discussions')) return 'discussions';
  if (under(path, '/app/profil') || PROFILE_LINKS.some((l) => under(path, l.href))) return 'profil';
  return null;
}

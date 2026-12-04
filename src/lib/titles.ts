import type { Metadata } from 'next';

/**
 * Titre d'onglet d'une page de /app : « Mes besoins · Bénévo+ ».
 * Titre absolu : dans Next.js, un titre simple défini dans un layout empêche le modèle du
 * layout racine (« %s · Bénévo+ ») de s'appliquer aux pages en dessous.
 */
export function pageTitle(title: string): Metadata['title'] {
  return { absolute: `${title} · Bénévo+` };
}

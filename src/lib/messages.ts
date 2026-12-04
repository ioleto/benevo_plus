import type { z } from 'zod';

/**
 * Messages affichés après une action. L'action redirige vers la page de retour avec
 * `?erreur=<code>` ou `?ok=<code>`, et la page affiche le texte correspondant.
 * Un code inconnu (lien bricolé à la main) n'affiche rien.
 */
export const ERREURS: Record<string, string> = {
  cgu: 'Pour continuer, cochez la case « J’ai lu et j’accepte les CGU ».',
  code: 'Aucune communauté ne correspond à ce code d’invitation. Vérifiez-le auprès d’un responsable.',
  adhesion:
    'Cette communauté ne peut pas être rejointe directement : demandez le code d’invitation à un responsable.',
  nom: 'Le nom de la communauté doit faire entre 3 et 100 caractères.',
  ville: 'La ville ne doit pas dépasser 80 caractères.',
  description: 'La description ne doit pas dépasser 1 000 caractères.',
  coordonnees: 'Les coordonnées ne sont pas valides : choisissez la ville dans la liste proposée.',
  formulaire: 'Le formulaire contient une erreur.',
  complet: 'Cette mission vient d’être complétée : il n’y a plus de place.',
  indisponible: 'Vous ne pouvez pas vous engager sur cette mission.',
};

export const SUCCES: Record<string, string> = {
  publie: 'Votre besoin est publié.',
  attente: 'Votre besoin est envoyé : il sera publié après validation par un responsable.',
  modifie: 'Modifications enregistrées.',
  'modifie-attente':
    'Modifications enregistrées. Le besoin repasse en validation avant d’être de nouveau publié.',
  engage: 'Merci ! Votre engagement est enregistré : retrouvez-le dans « Mes engagements ».',
  'communaute-creee':
    'Communauté créée. Vous en êtes responsable : réglez-la depuis « Paramètres ».',
  bienvenue: 'Vous avez rejoint la communauté.',
  'demande-envoyee': 'Demande envoyée : un responsable de la communauté doit la valider.',
  parametres: 'Paramètres enregistrés.',
  remise: 'La mission est de retour dans votre fil.',
};

export type Notice = { tone: 'erreur' | 'succes'; text: string };

/** Message à afficher pour les paramètres d'URL d'une page, ou null. */
export function noticeFrom(params: { erreur?: string; ok?: string } | undefined): Notice | null {
  const error = params?.erreur && ERREURS[params.erreur];
  if (error) return { tone: 'erreur', text: error };
  const success = params?.ok && SUCCES[params.ok];
  if (success) return { tone: 'succes', text: success };
  return null;
}

/** Code d'erreur d'un formulaire de communauté refusé. */
export function communityErrorCode(error: z.ZodError) {
  const field = String(error.issues[0]?.path[0] ?? '');
  return (
    {
      name: 'nom',
      city: 'ville',
      description: 'description',
      latitude: 'coordonnees',
      longitude: 'coordonnees',
    }[field] ?? 'formulaire'
  );
}

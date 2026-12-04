import { z } from 'zod';
import { parseDateInput, parseDateTimeInput } from '@/lib/dates';

export const CATEGORIES = [
  'Liturgie',
  'Accueil',
  'Ménage & entretien',
  'Bricolage',
  'Cuisine & repas',
  'Transport',
  'Solidarité',
  'Enfants & catéchèse',
  'Musique & chant',
  'Autre',
] as const;

/** Points qu'un besoin peut rapporter, au choix de l'auteur. */
export const POINT_CHOICES = [5, 10, 20, 30] as const;
export const DEFAULT_POINTS = 10;

export const needSchema = z
  .object({
    title: z.string().trim().min(4).max(120),
    description: z.string().trim().min(10).max(2000),
    category: z.enum(CATEGORIES),
    points: z.coerce
      .number()
      .int()
      .refine((value) => (POINT_CHOICES as readonly number[]).includes(value), {
        message: 'points',
      })
      .default(DEFAULT_POINTS),
    city: z.string().trim().max(80).optional().or(z.literal('')),
    startsAt: z
      .string()
      .optional()
      .refine((value) => !value || parseDateTimeInput(value) !== null, {
        message: 'debut-invalide',
      }),
    slots: z.coerce.number().int().min(1).max(50),
    minSlots: z.coerce.number().int().min(1).max(50).optional().or(z.literal('')),
    recurrence: z.enum(['NONE', 'DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY']).default('NONE'),
    recurrenceEnd: z
      .string()
      .optional()
      .refine((value) => !value || parseDateInput(value) !== null, {
        message: 'fin-invalide',
      }),
    communityId: z.string().optional().or(z.literal('')),
  })
  .refine((value) => !value.minSlots || Number(value.minSlots) <= value.slots, {
    path: ['minSlots'],
    message: 'minimum-superieur',
  })
  .refine((value) => value.recurrence === 'NONE' || Boolean(value.startsAt), {
    path: ['startsAt'],
    message: 'debut-requis',
  })
  // La fin est un jour (inclus) et la saisie du début une heure de Paris : on compare les jours.
  .refine(
    (value) =>
      !value.recurrenceEnd ||
      !value.startsAt ||
      value.recurrenceEnd >= value.startsAt.slice(0, 10) ||
      parseDateInput(value.recurrenceEnd) === null,
    { path: ['recurrenceEnd'], message: 'fin-avant-debut' },
  );

/** Messages affichés quand le formulaire d'un besoin est refusé (`?erreur=formulaire&detail=…`). */
export const NEED_FORM_ERRORS: Record<string, string> = {
  title: 'Le titre doit faire entre 4 et 120 caractères.',
  description: 'La description doit faire entre 10 et 2 000 caractères.',
  category: 'Choisissez une catégorie de la liste.',
  points: 'Les points possibles sont 5, 10, 20 ou 30.',
  city: 'La ville ne doit pas dépasser 80 caractères.',
  slots: 'Le nombre de places doit être compris entre 1 et 50.',
  minSlots: 'Le minimum doit être compris entre 1 et 50.',
  'minimum-superieur': 'Le minimum de participants ne peut pas dépasser le nombre de places.',
  'debut-invalide': 'La date et l’heure de début ne sont pas valides.',
  'debut-requis': 'Un besoin récurrent doit avoir une date de début.',
  'fin-invalide': 'La date de fin de la récurrence n’est pas une date valide.',
  'fin-avant-debut': 'La fin de la récurrence ne peut pas précéder la date de début.',
  communaute:
    'Vous ne pouvez publier que dans une communauté dont vous êtes membre (adhésion validée).',
};

/** Code de la première erreur d'un formulaire de besoin, pour l'URL de retour. */
export function needFormErrorCode(error: z.ZodError) {
  const issue = error.issues[0];
  const code = issue?.code === 'custom' ? issue.message : String(issue?.path[0] ?? '');
  return code in NEED_FORM_ERRORS ? code : 'inconnu';
}

/** Message à afficher pour `?erreur=formulaire&detail=…`, ou null s'il n'y a pas d'erreur. */
export function needFormErrorMessage(params: { erreur?: string; detail?: string }) {
  if (params.erreur !== 'formulaire') return null;
  return NEED_FORM_ERRORS[params.detail ?? ''] ?? 'Le formulaire contient une erreur.';
}
/**
 * Coordonnée facultative : un champ vide (ville tapée sans choisir de suggestion) donne
 * `undefined`. Le `.optional()` doit être à l'intérieur du preprocess : à l'extérieur, la valeur
 * vide arrivait jusqu'à `z.coerce.number()`, qui la transformait en NaN, et le formulaire
 * était refusé.
 */
const optionalCoordinate = (limit: number) =>
  z.preprocess(
    (value) => (value === '' || value == null ? undefined : value),
    z.coerce.number().finite().min(-limit).max(limit).optional(),
  );
const optionalLatitude = optionalCoordinate(90);
const optionalLongitude = optionalCoordinate(180);
export const communitySchema = z.object({
  name: z.string().trim().min(3).max(100),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  city: z.string().trim().max(80).optional().or(z.literal('')),
  latitude: optionalLatitude,
  longitude: optionalLongitude,
});
export function slugify(input: string) {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);
}

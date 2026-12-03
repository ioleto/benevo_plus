import { z } from 'zod';
import { parseDateTimeInput } from '@/lib/dates';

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
        message: 'Points : 5, 10, 20 ou 30',
      })
      .default(DEFAULT_POINTS),
    city: z.string().trim().max(80).optional().or(z.literal('')),
    startsAt: z
      .string()
      .optional()
      .refine((value) => !value || parseDateTimeInput(value) !== null, {
        message: 'Date de début invalide',
      }),
    slots: z.coerce.number().int().min(1).max(50),
    minSlots: z.coerce.number().int().min(1).max(50).optional().or(z.literal('')),
    recurrence: z.enum(['NONE', 'DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY']).default('NONE'),
    recurrenceEnd: z.string().optional().or(z.literal('')),
    communityId: z.string().optional().or(z.literal('')),
  })
  .refine((value) => !value.minSlots || Number(value.minSlots) <= value.slots, {
    path: ['minSlots'],
    message: 'Le minimum ne peut pas dépasser le maximum',
  })
  .refine((value) => value.recurrence === 'NONE' || Boolean(value.startsAt), {
    path: ['startsAt'],
    message: 'Un besoin récurrent doit avoir une date de début',
  });
const optionalLatitude = z
  .preprocess(
    (value) => (value === '' || value == null ? undefined : value),
    z.coerce.number().finite().min(-90).max(90),
  )
  .optional();
const optionalLongitude = z
  .preprocess(
    (value) => (value === '' || value == null ? undefined : value),
    z.coerce.number().finite().min(-180).max(180),
  )
  .optional();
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

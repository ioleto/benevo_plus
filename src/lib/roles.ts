import type { MemberRole } from '@prisma/client';

/** Rôle dans une communauté, tel qu'on l'affiche. */
export const MEMBER_ROLE_LABELS: Record<MemberRole, string> = {
  OWNER: 'Propriétaire',
  MANAGER: 'Responsable',
  MEMBER: 'Membre',
};

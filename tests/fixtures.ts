import type { MemberRole, NeedStatus, CommunityVisibility, Recurrence } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { TestUser } from './context';

let seq = 0;
const next = (prefix: string) => `${prefix}_${++seq}`;

export async function makeUser(opts: { role?: 'USER' | 'ADMIN'; suspended?: boolean } = {}) {
  const id = next('user');
  await prisma.user.create({
    data: {
      id,
      name: id,
      email: `${id}@test.local`,
      role: opts.role ?? 'USER',
      suspended: opts.suspended ?? false,
      termsAcceptedAt: new Date(),
    },
  });
  return { id, role: opts.role ?? 'USER', email: `${id}@test.local`, onboarded: true } as TestUser;
}

export async function makeCommunity(
  opts: {
    visibility?: CommunityVisibility;
    accessCodeRequired?: boolean;
    memberApprovalRequired?: boolean;
  } = {},
) {
  const id = next('community');
  await prisma.community.create({
    data: {
      id,
      name: id,
      slug: id,
      inviteCode: `code-${id}`,
      visibility: opts.visibility ?? 'PUBLIC',
      accessCodeRequired: opts.accessCodeRequired ?? false,
      memberApprovalRequired: opts.memberApprovalRequired ?? false,
    },
  });
  return id;
}

export async function addMember(
  userId: string,
  communityId: string,
  role: MemberRole = 'MEMBER',
  approved = true,
) {
  await prisma.membership.create({ data: { userId, communityId, role, approved } });
}

export async function makeNeed(opts: {
  authorId: string;
  communityId?: string | null;
  status?: NeedStatus;
  slots?: number;
  minSlots?: number | null;
  startsAt?: Date | null;
  points?: number;
  recurrence?: Recurrence;
  recurrenceEnd?: Date | null;
  title?: string;
}) {
  const id = next('need');
  await prisma.need.create({
    data: {
      id,
      title: opts.title ?? `Besoin ${id}`,
      description: 'Description de test.',
      category: 'Solidarité',
      authorId: opts.authorId,
      communityId: opts.communityId ?? null,
      status: opts.status ?? 'PUBLISHED',
      slots: opts.slots ?? 3,
      minSlots: opts.minSlots ?? null,
      startsAt: opts.startsAt ?? null,
      points: opts.points ?? 10,
      recurrence: opts.recurrence ?? 'NONE',
      recurrenceEnd: opts.recurrenceEnd ?? null,
    },
  });
  return id;
}

/** Formulaire de besoin valide, à compléter selon le test. */
export function needForm(overrides: Record<string, string> = {}) {
  const form = new FormData();
  const values: Record<string, string> = {
    title: 'Titre modifié',
    description: 'Une description suffisamment longue.',
    category: 'Solidarité',
    city: '',
    startsAt: '',
    slots: '3',
    minSlots: '',
    recurrence: 'NONE',
    recurrenceEnd: '',
    ...overrides,
  };
  for (const [k, v] of Object.entries(values)) form.set(k, v);
  return form;
}

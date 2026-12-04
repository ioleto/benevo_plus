import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';

/**
 * Droit d'accès et à la portabilité (art. 15 et 20 RGPD) : export JSON de toutes
 * les données personnelles de l'utilisateur connecté.
 * Les jetons OAuth et de session ne sont pas exportés : ce sont des secrets, pas des données
 * fournies par la personne.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      firstName: true,
      lastName: true,
      email: true,
      emailVerified: true,
      image: true,
      role: true,
      bio: true,
      city: true,
      points: true,
      showOnLeaderboard: true,
      emailNotificationsEnabled: true,
      suspended: true,
      termsAcceptedAt: true,
      sensitiveConsentAt: true,
      createdAt: true,
      updatedAt: true,
      accounts: { select: { provider: true, createdAt: true } },
      memberships: {
        select: {
          role: true,
          approved: true,
          joinedAt: true,
          community: { select: { id: true, name: true } },
        },
      },
      needsCreated: {
        select: {
          id: true,
          title: true,
          description: true,
          category: true,
          city: true,
          startsAt: true,
          slots: true,
          minSlots: true,
          recurrence: true,
          recurrenceEnd: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          community: { select: { id: true, name: true } },
        },
      },
      commitments: {
        select: {
          createdAt: true,
          completedAt: true,
          need: { select: { id: true, title: true } },
        },
      },
      swipes: { select: { direction: true, createdAt: true, needId: true } },
      badges: { select: { badge: true, earnedAt: true } },
      messages: {
        select: {
          content: true,
          createdAt: true,
          need: { select: { id: true, title: true } },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });
  if (!user) return NextResponse.json({ error: 'Compte introuvable' }, { status: 404 });
  const body = JSON.stringify({ exportedAt: new Date().toISOString(), user }, null, 2);
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="benevo-plus-mes-donnees.json"',
      'Cache-Control': 'no-store',
    },
  });
}

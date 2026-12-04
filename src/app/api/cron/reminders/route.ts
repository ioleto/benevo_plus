import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sendEmail } from '@/lib/email';
import { generateNextOccurrences } from '@/lib/recurrence';
import { closePastNeeds } from '@/lib/feed';
import { formatDateTime } from '@/lib/dates';
import { appLink, getNotificationSettings, shouldEmail } from '@/lib/notifications';

/** Comparaison à temps constant du jeton ; refuse tout si CRON_SECRET est absent. */
function isAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const received = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

/**
 * Appelé toutes les 5 minutes par le conteneur `cron`.
 * Chaque rappel est « réservé » (updateMany sur la colonne encore nulle) avant l'envoi :
 * il part une seule fois, même si deux appels se chevauchent. En cas d'échec SMTP,
 * la réservation est annulée pour retenter au passage suivant.
 */
export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    if (!process.env.CRON_SECRET?.trim())
      console.error('[cron] CRON_SECRET non défini : appel refusé.');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const now = new Date();
  // Récurrence d'abord : une occurrence créée pour demain reçoit ses rappels au même passage.
  let occurrences = 0;
  try {
    occurrences = await generateNextOccurrences(now);
  } catch (error) {
    console.error('[cron] Échec de la création des occurrences', error);
  }
  // Après la récurrence : une date clôturée a déjà sa suivante.
  let closed = 0;
  try {
    closed = await closePastNeeds(now);
  } catch (error) {
    console.error('[cron] Échec de la clôture des missions passées', error);
  }
  const settings = await getNotificationSettings();
  const upcoming = await prisma.need.findMany({
    where: {
      startsAt: { gte: now, lte: new Date(now.getTime() + 24 * 60 * 60 * 1000) },
      status: 'PUBLISHED',
    },
    include: {
      author: true,
      commitments: { where: { reminderSentAt: null }, include: { user: true } },
      _count: { select: { commitments: true } },
    },
  });

  let reminders = 0;
  let alerts = 0;
  let failures = 0;

  for (const need of upcoming) {
    for (const c of need.commitments) {
      if (!shouldEmail(settings, 'notifyMissionReminder', c.user)) continue;
      const { count } = await prisma.commitment.updateMany({
        where: { id: c.id, reminderSentAt: null },
        data: { reminderSentAt: now },
      });
      if (count === 0) continue;
      try {
        await sendEmail(
          c.user.email,
          `Rappel : ${need.title}`,
          `Bonjour ${c.user.name ?? ''},\n\nVotre mission « ${need.title} » commence le ${need.startsAt && formatDateTime(need.startsAt, 'long')}.${appLink(`/app/besoins/${need.id}`)}`,
        );
        reminders++;
      } catch (error) {
        failures++;
        console.error('[cron] Échec du rappel', c.id, error);
        await prisma.commitment.update({ where: { id: c.id }, data: { reminderSentAt: null } });
      }
    }

    const participants = need._count.commitments;
    if (
      need.minSlots &&
      participants < need.minSlots &&
      need.lowTurnoutAlertSentAt === null &&
      shouldEmail(settings, 'notifyMissionReminder', need.author)
    ) {
      const { count } = await prisma.need.updateMany({
        where: { id: need.id, lowTurnoutAlertSentAt: null },
        data: { lowTurnoutAlertSentAt: now },
      });
      if (count === 0) continue;
      try {
        await sendEmail(
          need.author.email,
          `Participants insuffisants : ${need.title}`,
          `Cette mission compte ${participants} participant(s), pour un minimum de ${need.minSlots}.${appLink(`/app/besoins/${need.id}`)}`,
        );
        alerts++;
      } catch (error) {
        failures++;
        console.error('[cron] Échec de l’alerte', need.id, error);
        await prisma.need.update({
          where: { id: need.id },
          data: { lowTurnoutAlertSentAt: null },
        });
      }
    }
  }

  return NextResponse.json({
    needs: upcoming.length,
    occurrences,
    closed,
    reminders,
    alerts,
    failures,
  });
}

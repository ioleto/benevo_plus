-- Horodatage des rappels envoyés par /api/cron/reminders, pour ne les envoyer qu'une fois.
ALTER TABLE "Commitment" ADD COLUMN "reminderSentAt" TIMESTAMP(3);
ALTER TABLE "Need" ADD COLUMN "lowTurnoutAlertSentAt" TIMESTAMP(3);

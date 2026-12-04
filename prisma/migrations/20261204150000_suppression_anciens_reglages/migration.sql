-- Supprime les réglages que plus rien ne lit.
--
-- Avant la PR #37, l'enregistrement du formulaire de l'admin copiait tous les champs du
-- formulaire dans "Setting". Restent donc, sur une base qui a connu ces versions :
-- - les réglages retirés de l'admin : messageEmailMode, notifyMessageReceived, notifyMissionPublished ;
-- - les anciennes clés des e-mails d'engagement, remplacées par notifyMissionAccepted :
--   notifyVolunteerOnCommitment, notifyAuthorOnCommitment, commitmentVolunteerEmail, commitmentAuthorEmail ;
-- - d'éventuels champs internes de Next.js ($ACTION_…) enregistrés par erreur.
--
-- Liste explicite : les réglages en service (emailEnabled, notify… de src/lib/notifications.ts,
-- smtp_config) et le marqueur migration_fuseau_paris ne sont pas touchés.
-- Sans effet sur une base qui n'a pas ces clés.
DELETE FROM "Setting"
WHERE "key" IN (
    'messageEmailMode',
    'notifyMessageReceived',
    'notifyMissionPublished',
    'notifyVolunteerOnCommitment',
    'notifyAuthorOnCommitment',
    'commitmentVolunteerEmail',
    'commitmentAuthorEmail'
  )
  OR "key" LIKE '$ACTION%';

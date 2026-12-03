-- Décalage des dates de début enregistrées avant la correction du fuseau.
--
-- NE PAS LANCER sans avoir lu docs/fuseau-horaire.md, vérifié l'aperçu
-- (scripts/sql/fuseau-apercu.sql) et fait une sauvegarde.
--
-- Avant la correction, l'heure saisie (« 10:00 ») était enregistrée comme 10:00 UTC
-- (le conteneur tourne en UTC). On la réinterprète comme 10:00 à Paris :
-- 09:00 UTC en hiver, 08:00 UTC en été.
--
-- Application ET cron arrêtés pendant l'opération : un besoin créé par la nouvelle version
-- est déjà correct et ne doit pas être décalé. Le script ne peut s'exécuter qu'une fois :
-- il enregistre un marqueur dans "Setting", et un second passage échoue sans rien modifier.
BEGIN;

INSERT INTO "Setting" (key, value, "updatedAt")
VALUES ('migration_fuseau_paris', to_jsonb(now()), now());

UPDATE "Need"
SET "startsAt" = ("startsAt" AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'UTC'
WHERE "startsAt" IS NOT NULL;

COMMIT;

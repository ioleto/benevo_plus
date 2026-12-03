-- Aperçu (lecture seule) : dates de début des besoins avant / après la correction du fuseau.
-- À lancer AVANT de déployer la correction, application arrêtée ou non :
--   docker exec -i benevo-plus-db psql -U benevo -d benevo < scripts/sql/fuseau-apercu.sql
--
-- « saisie » : l'heure que l'auteur a tapée, affichée telle quelle aujourd'hui (fiche admin, formulaire).
-- « sans_decalage » : ce qu'afficherait la nouvelle version si on ne touche pas aux données (1 h ou 2 h de trop).
-- « apres_decalage » : ce qu'elle affichera après scripts/sql/fuseau-decalage.sql (doit être égal à « saisie »).
SELECT id,
       left(title, 40) AS titre,
       status,
       to_char("startsAt", 'DD/MM/YYYY HH24:MI') AS saisie,
       to_char(("startsAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Paris', 'DD/MM/YYYY HH24:MI') AS sans_decalage,
       to_char("startsAt", 'DD/MM/YYYY HH24:MI') AS apres_decalage,
       ("startsAt" AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'UTC' AS nouvelle_valeur_stockee
FROM "Need"
WHERE "startsAt" IS NOT NULL
ORDER BY "startsAt";

SELECT count(*) FILTER (WHERE "startsAt" >= now() AT TIME ZONE 'UTC') AS besoins_a_venir,
       count(*) AS besoins_dates
FROM "Need"
WHERE "startsAt" IS NOT NULL;

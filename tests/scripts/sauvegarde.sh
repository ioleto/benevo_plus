#!/bin/sh
# Test d'intégration de scripts/backup-db.sh et scripts/restore-db.sh.
# Démarre un PostgreSQL jetable dans Docker (aucun port exposé, comme en production),
# puis vérifie sauvegarde, restauration et refus. Usage : sh tests/scripts/sauvegarde.sh
set -eu

root=$(cd "$(dirname "$0")/../.." && pwd)
db=benevo-test-sauvegarde-db
work=$(mktemp -d)
failures=0

cleanup() {
  docker rm -f "$db" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

ok() { echo "OK   $1"; }
ko() { echo "FAIL $1"; failures=$((failures + 1)); }
sql() { docker exec -i "$db" psql -q -tA -U benevo -d benevo -v ON_ERROR_STOP=1 "$@"; }
backup() { BACKUP_DIR="$work/backups" DB_CONTAINER="$db" "$root/scripts/backup-db.sh" "$@"; }
restore() {
  BACKUP_DIR="$work/backups" DB_CONTAINER="$db" APP_CONTAINERS="${APPS:-absent-app}" \
    "$root/scripts/restore-db.sh" "$@"
}

docker rm -f "$db" >/dev/null 2>&1 || true
docker run -d --name "$db" -e POSTGRES_USER=benevo -e POSTGRES_PASSWORD=secret \
  -e POSTGRES_DB=benevo postgres:16-alpine >/dev/null
until docker exec "$db" pg_isready -q -U benevo -d benevo 2>/dev/null && sql -c 'SELECT 1' >/dev/null 2>&1; do
  sleep 1
done

sql <<'SQL'
CREATE TABLE "_prisma_migrations" (migration_name text PRIMARY KEY);
INSERT INTO "_prisma_migrations" VALUES ('20261021120000_initial');
CREATE TABLE "Need" (id text PRIMARY KEY, title text NOT NULL);
INSERT INTO "Need" VALUES ('n1', 'Installer la salle'), ('n2', 'Kermesse');
CREATE TABLE "Session" ("sessionToken" text PRIMARY KEY, "userId" text);
INSERT INTO "Session" VALUES ('t1', 'u1');
SQL

# 1. Sauvegarde, sans port exposé ni mot de passe.
out=$(backup)
file=$(ls "$work"/backups/benevo-*.dump 2>/dev/null | head -n 1 || true)
if [ -n "$file" ] && [ -s "$file" ]; then ok "sauvegarde créée : $out"; else ko "sauvegarde absente ou vide"; fi
ls "$work"/backups/*.partiel >/dev/null 2>&1 && ko "fichier partiel laissé" || ok "aucun fichier partiel"
backup "$work/nomme.dump" >/dev/null && [ -s "$work/nomme.dump" ] && ok "sauvegarde avec un nom choisi" || ko "sauvegarde nommée"
backup "$work/nomme.dump" >/dev/null 2>&1 && ko "écrase un fichier existant" || ok "refuse d'écraser un fichier existant"

# 2. La base change ensuite, et une « migration » ajoute une table.
sql <<'SQL'
UPDATE "Need" SET title = 'MODIFIÉ' WHERE id = 'n1';
DELETE FROM "Need" WHERE id = 'n2';
CREATE TABLE "Nouvelle" (id int);
INSERT INTO "_prisma_migrations" VALUES ('20270101000000_nouvelle');
SQL
state() { sql -c "SELECT string_agg(id || '=' || title, ',' ORDER BY id) FROM \"Need\""; }
modified=$(state)

# 3. Refus.
restore "$file" >/dev/null 2>&1 && ko "restaure sans CONFIRM_RESTORE" || ok "refus sans CONFIRM_RESTORE=YES"
CONFIRM_RESTORE=YES APPS="$db" restore "$file" >/dev/null 2>&1 \
  && ko "restaure pendant que l'application tourne" || ok "refus si l'application tourne"
echo "pas une sauvegarde" >"$work/faux.dump"
CONFIRM_RESTORE=YES restore "$work/faux.dump" >/dev/null 2>&1 && ko "accepte un faux fichier" || ok "refus d'un fichier illisible"
head -c "$(($(wc -c <"$file") * 2 / 3))" "$file" >"$work/tronque.dump"
CONFIRM_RESTORE=YES restore "$work/tronque.dump" >/dev/null 2>&1 && ko "accepte un fichier tronqué" || ok "refus d'un fichier tronqué"
[ "$(state)" = "$modified" ] && ok "base intacte après les refus" || ko "base modifiée par une restauration refusée"

# 4. Restauration.
if CONFIRM_RESTORE=YES restore "$file" >"$work/restore.log" 2>&1; then ok "restauration"; else ko "restauration : $(cat "$work/restore.log")"; fi
[ "$(state)" = "n1=Installer la salle,n2=Kermesse" ] && ok "données restaurées" || ko "données : $(state)"
[ "$(sql -c "SELECT to_regclass('public.\"Nouvelle\"') IS NULL")" = t ] && ok "table ajoutée après la sauvegarde supprimée" || ko "table « Nouvelle » toujours là"
[ "$(sql -c 'SELECT count(*) FROM "_prisma_migrations"')" = 1 ] && ok "historique des migrations restauré" || ko "historique des migrations"
[ "$(sql -c 'SELECT count(*) FROM "Session"')" = 1 ] && ok "sessions restaurées" || ko "sessions"
safety=$(ls "$work"/backups/benevo-avant-restauration-*.dump 2>/dev/null | head -n 1 || true)
if [ -n "$safety" ] && [ -s "$safety" ]; then ok "état précédent sauvegardé avant restauration"; else ko "pas de sauvegarde de sécurité"; fi

# 5. La sauvegarde de sécurité contient bien l'état modifié. L'horloge est figée pour que les
#    restaurations suivantes aient lieu « dans la même seconde ».
mkdir -p "$work/bin"
printf '#!/bin/sh\necho 20270101T000000Z\n' >"$work/bin/date"
chmod +x "$work/bin/date"
frozen_restore() { (PATH="$work/bin:$PATH" CONFIRM_RESTORE=YES restore "$1") >"$work/restore.log" 2>&1; }
if frozen_restore "$safety"; then ok "restauration de la sauvegarde de sécurité"; else ko "restauration de la sauvegarde de sécurité : $(cat "$work/restore.log")"; fi
[ "$(state)" = "$modified" ] && ok "retour à l'état précédent possible" || ko "sauvegarde de sécurité : $(state)"

# 6. Une seconde restauration dans la même seconde ne bute pas sur le nom de la sauvegarde de sécurité.
if frozen_restore "$file"; then ok "deux restaurations dans la même seconde"; else ko "deux restaurations dans la même seconde : $(cat "$work/restore.log")"; fi
[ "$(state)" = "n1=Installer la salle,n2=Kermesse" ] && ok "données restaurées à nouveau" || ko "données : $(state)"
[ "$(ls "$work"/backups/benevo-avant-restauration-20270101T000000Z*.dump | wc -l)" -eq 2 ] \
  && ok "deux sauvegardes de sécurité distinctes" || ko "sauvegardes de sécurité : $(ls "$work"/backups)"

[ "$failures" -eq 0 ] && echo "Tout est OK" || echo "$failures échec(s)"
exit "$failures"

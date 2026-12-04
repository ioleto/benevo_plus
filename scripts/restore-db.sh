#!/bin/sh
# Restauration d'une sauvegarde, à lancer sur la machine qui fait tourner Docker.
# OPÉRATION DESTRUCTIVE : tout le contenu actuel de la base est remplacé.
#
#   docker compose stop app cron
#   CONFIRM_RESTORE=YES scripts/restore-db.sh backups/benevo-….dump
#   docker compose start app cron
#
# - L'application et le cron doivent être arrêtés.
# - L'état actuel est d'abord sauvegardé (backups/benevo-avant-restauration-<date>.dump).
# - La restauration est atomique : en cas d'erreur, la base reste telle qu'elle était.
# - Le schéma est entièrement recréé : une table ajoutée par une migration plus récente
#   que la sauvegarde disparaît, comme l'historique des migrations correspondant.
#
# Variables : DB_CONTAINER (benevo-plus-db), APP_CONTAINERS (« benevo-plus benevo-plus-cron »),
# BACKUP_DIR (./backups).
set -eu

db=${DB_CONTAINER:-benevo-plus-db}
apps=${APP_CONTAINERS:-benevo-plus benevo-plus-cron}
backup_dir=${BACKUP_DIR:-./backups}

[ "$#" -eq 1 ] || { echo "Usage : CONFIRM_RESTORE=YES $0 backups/benevo-….dump" >&2; exit 2; }
file=$1
[ -f "$file" ] || { echo "Fichier absent : $file" >&2; exit 1; }
[ "${CONFIRM_RESTORE:-}" = YES ] || {
  echo "ATTENTION : restauration destructive. Relancer avec CONFIRM_RESTORE=YES pour confirmer." >&2
  exit 1
}

if [ "$(docker inspect -f '{{.State.Running}}' "$db" 2>/dev/null)" != true ]; then
  echo "Le conteneur « $db » n'est pas démarré (variable DB_CONTAINER pour un autre nom)." >&2
  exit 1
fi
for app in $apps; do
  if [ "$(docker inspect -f '{{.State.Running}}' "$app" 2>/dev/null)" = true ]; then
    echo "Le conteneur « $app » tourne encore : arrêtez-le d'abord (docker compose stop app cron)." >&2
    exit 1
  fi
done

docker exec -i "$db" pg_restore --list <"$file" >/dev/null 2>&1 || {
  echo "Ce fichier n'est pas une sauvegarde lisible (format pg_dump -Fc attendu) : $file" >&2
  exit 1
}

echo "Sauvegarde de l'état actuel avant restauration…"
# Nom unique, même si deux restaurations ont lieu dans la même seconde.
stamp=$(date -u +%Y%m%dT%H%M%SZ)
safety="$backup_dir/benevo-avant-restauration-$stamp.dump"
n=1
while [ -e "$safety" ]; do
  n=$((n + 1))
  safety="$backup_dir/benevo-avant-restauration-$stamp-$n.dump"
done
BACKUP_DIR=$backup_dir DB_CONTAINER=$db "$(dirname "$0")/backup-db.sh" "$safety"

echo "Restauration de $file…"
# L'archive est d'abord convertie en SQL : si elle est corrompue, on s'arrête avant de toucher
# à la base. Puis une seule transaction recrée le schéma public vide et rejoue le SQL ;
# à la moindre erreur, tout est annulé.
docker exec -i "$db" sh -c '
  set -e
  sql=$(mktemp)
  trap "rm -f \"$sql\"" EXIT
  pg_restore --no-owner --no-privileges -f "$sql"
  {
    echo "SET client_min_messages = warning;"
    echo "DROP SCHEMA public CASCADE;"
    echo "CREATE SCHEMA public AUTHORIZATION pg_database_owner;"
    echo "GRANT USAGE ON SCHEMA public TO PUBLIC;"
    cat "$sql"
  } | psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" --single-transaction -v ON_ERROR_STOP=1 >/dev/null
' <"$file"
echo "Restauration terminée. Redémarrer l'application : docker compose start app cron"

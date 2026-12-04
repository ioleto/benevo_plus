#!/bin/sh
# Sauvegarde manuelle de la base, à lancer sur la machine qui fait tourner Docker.
#
#   scripts/backup-db.sh                      -> backups/benevo-<date>.dump
#   scripts/backup-db.sh backups/avant-maj.dump
#
# Le dump est fait DANS le conteneur PostgreSQL (docker exec) : aucun port exposé,
# aucun client PostgreSQL sur l'hôte, aucun mot de passe à fournir (le conteneur
# connaît ses propres identifiants).
#
# Variables : DB_CONTAINER (benevo-plus-db), BACKUP_DIR (./backups),
# BACKUP_RETENTION_DAYS (14, pour les fichiers benevo-*.dump du dossier).
set -eu

db=${DB_CONTAINER:-benevo-plus-db}
backup_dir=${BACKUP_DIR:-./backups}
retention=${BACKUP_RETENTION_DAYS:-14}

[ "$#" -le 1 ] || { echo "Usage : $0 [fichier.dump]" >&2; exit 2; }

if [ "$(docker inspect -f '{{.State.Running}}' "$db" 2>/dev/null)" != true ]; then
  echo "Le conteneur « $db » n'est pas démarré (variable DB_CONTAINER pour un autre nom)." >&2
  exit 1
fi

if [ "$#" -eq 1 ]; then
  file=$1
  mkdir -p "$(dirname "$file")"
else
  mkdir -p "$backup_dir"
  file="$backup_dir/benevo-$(date -u +%Y%m%dT%H%M%SZ).dump"
fi
[ -e "$file" ] && { echo "Le fichier existe déjà : $file" >&2; exit 1; }

# Écrit dans un fichier temporaire : un dump interrompu ne laisse pas de fichier trompeur.
tmp="$file.partiel"
trap 'rm -f "$tmp"' EXIT INT TERM
docker exec "$db" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' >"$tmp"

# Vérifie que l'archive est lisible avant de la déclarer valide.
docker exec -i "$db" pg_restore --list <"$tmp" >/dev/null || {
  echo "Sauvegarde illisible, fichier supprimé." >&2
  exit 1
}
mv "$tmp" "$file"
trap - EXIT INT TERM

if [ "$#" -eq 0 ]; then
  find "$backup_dir" -type f -name 'benevo-*.dump' -mtime +"$retention" -delete
fi
echo "Sauvegarde créée : $file ($(du -h "$file" | cut -f1))"

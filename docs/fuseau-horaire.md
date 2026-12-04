# Fuseau horaire des dates de début

## Le problème (corrigé)

Le champ « Date et heure » d'un besoin (`datetime-local`) n'a pas de fuseau. Le serveur le lisait
avec `new Date("2026-07-01T10:00")`, donc dans le fuseau **du conteneur**. Or `docker-compose.yml`
ne transmet aucune variable `TZ` et l'image `node:20-alpine` n'en définit pas : le conteneur
tourne en **UTC**.

Une mission saisie « 10:00 » était donc enregistrée à 10:00 UTC, c'est-à-dire 11 h à Paris
en hiver et 12 h en été.

Comment ces dates s'affichaient avant la correction (vérifié dans l'image actuelle) :

| Où | Ce qui s'affiche | Correct ? |
|---|---|---|
| Fiche admin du besoin, formulaire de modification | « 10:00 » : relu dans le même fuseau UTC | oui en apparence |
| E-mail de rappel (heure de Paris) | « 11:00 » en hiver, « 12:00 » en été | **non** |
| Moment d'envoi du rappel et de l'alerte « participants insuffisants » | calculé sur 11 h / 12 h | 1 à 2 h en retard |

La fiche publique du besoin n'affichait pas la date de début (ajoutée par la PR #41, en heure de Paris).

La correction (`src/lib/dates.ts`) interprète toujours la saisie en heure de Paris et affiche
toutes les dates en heure de Paris, **quel que soit le fuseau du conteneur**.

## Les besoins déjà en base doivent-ils être décalés ?

**Oui, si le conteneur de production tourne en UTC** (le cas avec le `docker-compose.yml` du dépôt).
Sans décalage, après le déploiement, la fiche du besoin, la fiche admin et le formulaire afficheraient 11:00 ou 12:00
au lieu de 10:00. Et un auteur qui réenregistre son besoin sans y penser rendrait ce décalage définitif.

### 1. Vérifier le fuseau du conteneur de production

```bash
docker exec benevo-plus node -e "console.log(Intl.DateTimeFormat().resolvedOptions().timeZone)"
```

- `UTC` : les dates doivent être décalées, voir la suite.
- `Europe/Paris` (une variable `TZ` aurait été ajoutée à la main) : les dates sont déjà justes,
  **ne rien décaler**.

### 2. Aperçu (lecture seule)

```bash
docker exec -i benevo-plus-db psql -U benevo -d benevo < scripts/sql/fuseau-apercu.sql
```

Pour chaque besoin daté, l'aperçu donne trois colonnes :

- `saisie` : ce que l'auteur a tapé ;
- `sans_decalage` : ce qu'afficherait la nouvelle version sans toucher aux données ;
- `apres_decalage` : ce qu'elle affichera après le décalage.

En cas de doute, demandez à l'auteur d'un besoin l'heure qu'il avait saisie.

### 3. Décalage (après accord, pendant la mise en production)

Respectez cet ordre :

1. Arrêtez l'application **et** le cron : `docker compose stop app cron`.
2. Faites une sauvegarde.
3. Lancez le décalage :
   ```bash
   docker exec -i benevo-plus-db psql -U benevo -d benevo < scripts/sql/fuseau-decalage.sql
   ```
4. Déployez la nouvelle version.

Le script tient en une transaction et ne s'exécute qu'une fois : il pose le marqueur
`migration_fuseau_paris` dans `Setting`, et un second passage échoue sans rien modifier.
Il ne s'exécute **pas** automatiquement au démarrage.

Le cas des changements d'heure est géré : chaque date est décalée selon l'heure, d'été ou d'hiver,
du jour concerné. Une heure saisie qui n'existe pas à Paris (entre 2 h et 3 h le jour du passage
à l'heure d'été) est reportée d'une heure.

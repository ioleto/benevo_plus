# Bénévo+

Bénévo+ est une application web de bénévolat pour les paroisses et les associations. Une personne publie un besoin (« installer la salle samedi », « 3 personnes pour la kermesse ») et des bénévoles s’y engagent en un clic.

## Fonctionnalités

- **Fil** (`/app`) : les besoins ouverts que l’utilisateur peut voir, du plus récent au plus ancien. On s’engage avec « J’aide ! ».
- **Besoins** : date, nombre de places (et minimum souhaité), catégorie, ville. Une discussion est réservée à l’auteur, aux bénévoles engagés et aux responsables. L’auteur confirme la participation, ce qui crédite des points et des badges.
- **Communautés** (`/app/communautes`) : publiques ou privées, avec code d’accès et validation des adhésions en option. Les besoins publiés par un simple membre sont validés par un responsable (file « Besoins à valider »).
- **Explorateur et carte** : recherche des communautés publiques et carte Leaflet/OpenStreetMap des communautés géolocalisées.
- **Rappels e-mail** : un rappel à chaque bénévole dans les 24 h qui précèdent une mission, et une alerte à l’auteur si le minimum de participants n’est pas atteint.
- **Administration** (`/app/admin`) : configuration SMTP, notifications, comptes (suspension et réactivation), besoins.
- **RGPD** : export JSON des données depuis le profil (`/api/rgpd/export`), suppression du compte.

### Règles d’accès

Elles sont centralisées dans `src/lib/access.ts`.

- Un besoin publié est visible par tous s’il n’appartient à aucune communauté ou si sa communauté est publique. Sinon, seuls les membres **approuvés** le voient.
- Un besoin en attente ou refusé n’est visible que par son auteur, les bénévoles engagés, les responsables de la communauté et les administrateurs. Pour les autres, sa page répond 404.
- Une adhésion en attente (`approved = false`) ne donne aucun droit, quel que soit le rôle.
- Un besoin peut être modifié par son auteur, les administrateurs et les responsables (OWNER / MANAGER approuvés) de sa communauté. Après la modification :
  - un besoin publié repasse en validation seulement si la modification vient d’un simple membre ; celle d’un administrateur ou d’un responsable ne demande pas de revalidation ;
  - un besoin refusé repasse toujours en validation, quel que soit l’auteur de la modification ;
  - quand quelqu’un d’autre que l’auteur modifie le besoin, l’auteur est prévenu par e-mail (interrupteur dans l’admin, préférence de l’utilisateur respectée).

## Stack

Next.js 15 (App Router, server actions), Auth.js v5 (Google, sessions en base), Prisma 5 et PostgreSQL 16, Tailwind CSS, Leaflet. Déploiement en Docker Compose derrière SWAG.

## Installation locale

Prérequis : Node.js 20 et une base PostgreSQL (par exemple `docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=benevo -e POSTGRES_USER=benevo -e POSTGRES_DB=benevo postgres:16-alpine`).

```bash
npm ci
cp .env.example .env            # puis adapter les valeurs (voir ci-dessous)
# en local : DATABASE_URL=postgresql://benevo:benevo@localhost:5432/benevo
#            AUTH_URL=http://localhost:3000
npx prisma migrate deploy
npm run dev
```

La connexion se fait avec Google : voir [docs/google-oauth.md](docs/google-oauth.md) (déclarer `http://localhost:3000/api/auth/callback/google` en développement).

### Scripts

| Commande | Rôle |
| --- | --- |
| `npm run dev` | serveur de développement |
| `npm run build` | `prisma generate` puis build Next.js |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript sans émission |
| `npm run format` / `npm run format:check` | Prettier sur `src/` et `tests/` |
| `npm test` | tests Vitest (base PostgreSQL de test, voir plus bas) |

### Modifier le schéma de la base

Ne jamais réécrire `prisma/schema.prisma` en entier : modifier seulement les lignes concernées, puis créer une migration :

```bash
npx prisma migrate dev --name description_courte
```

Les migrations de `prisma/migrations` sont appliquées automatiquement au démarrage du conteneur (`prisma migrate deploy`). Ne pas utiliser `prisma db push` sur une base partagée.

## Variables d’environnement

| Variable | Obligatoire | Description |
| --- | --- | --- |
| `AUTH_URL` | oui | URL publique, par ex. `https://benevo.example.org` |
| `AUTH_SECRET` | oui | secret fort et **fixe** (`openssl rand -base64 32`). Il chiffre aussi le mot de passe SMTP stocké en base : le changer rend ce mot de passe illisible. |
| `AUTH_TRUST_HOST` | oui derrière un proxy | `true` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | oui | identifiants OAuth Google |
| `ADMIN_EMAIL` (ou `ADMIN_EMAILS`) | oui | e-mail(s) administrateur, séparés par des virgules |
| `CRON_SECRET` | oui | jeton attendu par `/api/cron/reminders`. Sans lui, l’API refuse tous les appels. |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | oui (Compose) | identifiants de la base |
| `DATABASE_URL` | hors Compose | Compose la construit à partir des variables précédentes |
| `NETWORK_NAME` | oui (Compose) | réseau Docker externe partagé avec SWAG, par ex. `swag_default` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_FROM_NAME` | non | SMTP par défaut. Une configuration saisie dans `/app/admin` a priorité. |
| `BACKUP_RETENTION_DAYS` | non | durée de conservation des sauvegardes (14 jours par défaut) |
| `TEST_DATABASE_URL` | pour `npm test` | base de test, dont le nom doit contenir « test » |

## Déploiement

Le `docker-compose.yml` lance quatre services :

- `app` : l’application. Au démarrage, `docker-entrypoint.sh` attend PostgreSQL, marque la migration initiale comme appliquée si la base a été créée autrefois par `db push` (`scripts/baseline-migrations.js`), applique les migrations puis lance le serveur ;
- `db` : PostgreSQL 16, données dans le volume nommé `db-data` (à conserver) ;
- `cron` : appelle `/api/cron/reminders` toutes les 5 minutes avec `CRON_SECRET` ;
- `backup` : `pg_dump` quotidien dans `./backups`.

```bash
cp .env.example .env    # renseigner tous les secrets
docker compose up -d --build
docker compose logs -f app
```

Guides détaillés :

- [docs/portainer.md](docs/portainer.md) : stack Portainer ;
- [docs/swag.md](docs/swag.md) : reverse proxy SWAG (`swag/benevo.subdomain.conf`) ;
- [docs/google-oauth.md](docs/google-oauth.md) : client OAuth Google ;
- `deploy/benevo.service` et `scripts/check-autostart.sh` : redémarrage automatique avec systemd.

### Checklist de mise en production

À suivre pour chaque mise à jour. Les étapes marquées **(décembre 2026)** concernent la mise en production des lots 1 à 3 (PR #32 à #41) ; elles ne seront plus nécessaires ensuite.

#### 1. Fusionner les PR, dans l'ordre, avec des merge commits

Les PR sont empilées : chacune a pour base la branche de la précédente.

| Ordre | PR | Contenu |
|---|---|---|
| 1 | #32 | lot 1 : sécurité et fiabilité (migration `20261203120000_rappels_envoyes`) |
| 2 | #33 | lot 2 : nettoyage, tests (migration `20261203130000_session_cle_primaire`) |
| 3 | #34 | profil : perte de données |
| 4 | #35 | points des besoins |
| 5 | #36 | récurrence (migration `20261204120000_recurrence_occurrences`) |
| 6 | #37 | notifications |
| 7 | #38 | fuseau horaire |
| 8 | #39 | modification d'un besoin par les responsables |
| 9 | #40 | cette checklist |
| 10 | #41 | date de début sur la fiche du besoin |

Pour chaque PR, dans cet ordre :

1. Vérifier que sa base est `main` : bouton **Edit** à côté du titre, et choisir `main` si besoin. GitHub le fait de lui-même si la branche de la PR précédente a été supprimée après sa fusion.
2. Attendre que la CI soit verte.
3. Fusionner avec **Create a merge commit**. Ne pas utiliser **Squash** ni **Rebase** : ils réécrivent les commits, et la PR suivante afficherait alors en double ou en conflit les changements déjà fusionnés.
4. Cliquer sur **Delete branch** : GitHub change alors automatiquement la base de la PR suivante en `main`. La suppression automatique des branches est désactivée sur ce dépôt.

Ne jamais pousser directement sur `main`. Déployer une seule fois, quand tout est fusionné et que la CI de `main` est verte.

#### 2. Vérifications avant le déploiement (lecture seule, application en marche)

Ouvrir une console SQL :

```bash
docker exec -it benevo-plus-db psql -U benevo -d benevo
```

**a. Table `Session` (décembre 2026, PR #33).** La migration `session_cle_primaire` transforme l'index unique existant en clé primaire, sans déconnecter personne. Vérifier l'état de départ :

```sql
SELECT conname, contype FROM pg_constraint WHERE conrelid = '"Session"'::regclass;
SELECT indexname FROM pg_indexes WHERE tablename = 'Session';
SELECT count(*) AS doublons FROM (SELECT "sessionToken" FROM "Session" GROUP BY 1 HAVING count(*) > 1) d;
```

Deux états sont normaux :
- base créée autrefois par `db push` : aucune contrainte de type `p`, mais un index `Session_sessionToken_key` ;
- base créée par les migrations : une contrainte `Session_pkey` de type `p` existe déjà.

Dans les deux cas, il faut `doublons = 0`. S'il y a des doublons, **ne pas déployer** : la migration échouerait.

**b. Historique des migrations (décembre 2026).** La table `_prisma_migrations` existe-t-elle déjà ?

```sql
SELECT to_regclass('public._prisma_migrations') AS table_migrations;
SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY migration_name;  -- seulement si elle existe
```

- La table n'existe pas (base créée par `db push`) : au démarrage, la migration initiale sera marquée comme appliquée. Le journal affichera `[benevo+] Base existante détectée: marquage de 20261021120000_initial comme appliquée.`
- La table existe : vérifier que chaque ligne a un `finished_at`. Une migration restée sans `finished_at` bloque `migrate deploy` : ne pas déployer, voir [docs/erreurs-connues.md](docs/erreurs-connues.md).

**c. Séries récurrentes (décembre 2026, PR #36).** Au premier passage du cron, chaque série déjà commencée reçoit une occurrence à sa prochaine date future, même une série ancienne. Pour voir lesquelles :

```sql
SELECT id, title, recurrence, "startsAt", "recurrenceEnd", status
FROM "Need"
WHERE recurrence <> 'NONE' AND "startsAt" <= now() AT TIME ZONE 'UTC'
  AND status IN ('PUBLISHED', 'PENDING', 'DONE')
  AND ("recurrenceEnd" IS NULL OR "recurrenceEnd" >= date_trunc('day', now() AT TIME ZONE 'UTC'));
```

Pour arrêter une série obsolète, passer ce besoin en `CANCELLED` ou sa récurrence à `NONE` (étape 3).

**d. Fuseau horaire (décembre 2026, PR #38).** Lire d'abord [docs/fuseau-horaire.md](docs/fuseau-horaire.md), puis :

```bash
docker exec benevo-plus node -e "console.log(Intl.DateTimeFormat().resolvedOptions().timeZone)"
docker exec -i benevo-plus-db psql -U benevo -d benevo < scripts/sql/fuseau-apercu.sql
```

- `UTC` : les dates déjà enregistrées doivent être décalées (étape 3).
- `Europe/Paris` : ne rien décaler.

#### 3. Fenêtre de maintenance

Pour raccourcir l'interruption avec Compose, construire l'image avant d'arrêter quoi que ce soit : `git pull && docker compose build app`.

1. Arrêter l'application et le cron (la base reste en marche) :
   ```bash
   docker compose stop app cron
   ```
2. Faire une sauvegarde. Le script vérifie qu'elle est lisible et affiche sa taille :
   ```bash
   scripts/backup-db.sh backups/avant-maj-$(date +%Y%m%d-%H%M).dump
   ```
3. **(décembre 2026, après accord)** Décaler les dates enregistrées en UTC, une seule fois :
   ```bash
   docker exec -i benevo-plus-db psql -U benevo -d benevo < scripts/sql/fuseau-decalage.sql
   ```
4. **(décembre 2026, si besoin)** Arrêter les séries récurrentes obsolètes repérées à l'étape 2c :
   ```sql
   UPDATE "Need" SET recurrence = 'NONE' WHERE id IN ('…');
   ```
5. Déployer `main`. Selon le mode de déploiement :
   - Compose : `git pull && docker compose up -d --build` ;
   - Portainer : **Pull and redeploy**.

   Les migrations s'appliquent au démarrage de `app`.
6. Suivre le démarrage :
   ```bash
   docker compose logs -f app
   ```
   Il faut voir les migrations appliquées, puis le serveur prêt. Pour la mise en production de décembre 2026, ce sont :
   - `20261203120000_rappels_envoyes` ;
   - `20261203130000_session_cle_primaire` ;
   - `20261204120000_recurrence_occurrences`. Si le conteneur redémarre en boucle, voir [docs/erreurs-connues.md](docs/erreurs-connues.md).

#### 4. Vérifications après le déploiement

- `https://<domaine>/api/health` répond.
- Vous êtes toujours connecté : les sessions sont conservées.
- La table `Session` a maintenant une clé primaire : relancer la première requête de l'étape 2a, elle doit renvoyer une ligne de type `p`.
- `/app/admin` :
  - la configuration SMTP est toujours là ;
  - les interrupteurs de notifications reflètent les valeurs enregistrées ;
  - envoyer un e-mail de test.
- Fuseau : un besoin saisi à 10:00 s'affiche à 10:00 dans son formulaire de modification et sur sa fiche admin. Un besoin existant garde l'heure qu'il affichait avant.
- **(décembre 2026)** Les nouveaux e-mails sont activés par défaut dès le démarrage : désistement, besoin publié ou refusé, adhésion acceptée, besoin modifié par un responsable. Les décocher dans `/app/admin` si vous ne les voulez pas tous.
- **(décembre 2026)** Au premier passage du cron, chaque bénévole engagé sur une mission des prochaines 24 h reçoit un rappel, puis plus jamais pour cette mission. L'ancienne version renvoyait un rappel toutes les 5 minutes.
- Après 5 minutes, regarder `docker compose logs cron` (pas d'erreur), puis les nouvelles occurrences :
  ```sql
  SELECT id, title, "startsAt" FROM "Need" WHERE "previousOccurrenceId" IS NOT NULL;
  ```

#### 5. Retour arrière

Les migrations ne s'annulent pas automatiquement. Pour revenir en arrière :

1. Arrêter `app` et `cron`.
2. Restaurer la sauvegarde de l'étape 3. L'opération est destructive : elle remplace tout le contenu de la base (voir « Sauvegardes et restauration » ci-dessous).
   ```bash
   CONFIRM_RESTORE=YES scripts/restore-db.sh backups/avant-maj-….dump
   ```
3. Redéployer l'ancienne version de l'application.

### Sauvegardes et restauration

Le service `backup` produit chaque jour `backups/benevo-<date>.dump` et garde 14 jours de sauvegardes (`BACKUP_RETENTION_DAYS`). Faire en plus une sauvegarde manuelle avant toute mise à jour qui contient une migration.

Les deux scripts se lancent sur la machine qui fait tourner Docker, depuis une copie du dépôt. Ils passent par `docker exec` dans le conteneur `benevo-plus-db` : pas de port PostgreSQL à exposer, pas de client PostgreSQL ni de mot de passe à fournir sur l'hôte.

```bash
# Sauvegarde : backups/benevo-<date>.dump, ou le fichier indiqué
scripts/backup-db.sh
scripts/backup-db.sh backups/avant-maj.dump

# Restauration (destructive) : l'application et le cron doivent être arrêtés
docker compose stop app cron
CONFIRM_RESTORE=YES scripts/restore-db.sh backups/benevo-….dump
docker compose start app cron
```

- La sauvegarde est écrite dans un fichier temporaire, puis vérifiée (`pg_restore --list`) avant d'être conservée.
- La restauration refuse de démarrer si `benevo-plus` ou `benevo-plus-cron` tourne, ou si le fichier n'est pas une sauvegarde lisible.
- Avant de restaurer, elle sauvegarde l'état actuel dans `backups/benevo-avant-restauration-<date>.dump`.
- Elle se fait en une seule transaction : le schéma est recréé vide puis rempli. En cas d'erreur, la base reste telle qu'elle était.
- Une table créée par une migration plus récente que la sauvegarde disparaît, avec la ligne correspondante de `_prisma_migrations`. Redéployez la version de l'application qui correspond à la sauvegarde.
- Autres noms de conteneurs : variables `DB_CONTAINER` et `APP_CONTAINERS`.

## Tests

Les tests Vitest (`tests/`) tournent sur une vraie base PostgreSQL : les verrous et les accès concurrents ne se testent pas avec des mocks. Ils vident la base à chaque test, ne lisent que `TEST_DATABASE_URL` et refusent une base dont le nom ne contient pas « test ».

```bash
createdb benevo_test   # ou via psql / docker
TEST_DATABASE_URL=postgresql://benevo:benevo@localhost:5432/benevo_test npm test
```

Les scripts de sauvegarde et de restauration ont leur propre test, qui démarre un PostgreSQL jetable dans Docker : `npm run test:sauvegarde`.

La CI (`.github/workflows/ci.yml`) lance le lint, Prettier, le typecheck, le build, les tests (avec un service PostgreSQL), le test des scripts de sauvegarde et le build de l’image Docker.

## Avant de pousser

```bash
npm run lint
npm run format:check
npm run typecheck
npm run build
npx prisma validate
npm test
docker compose up -d --build   # pas seulement docker build : vérifier que l’app démarre
```

## Erreurs connues

Les pannes et régressions déjà rencontrées (Docker, Prisma, CI, layouts…) sont documentées dans [docs/erreurs-connues.md](docs/erreurs-connues.md). À lire avant de modifier le Dockerfile, `docker-compose.yml`, le schéma Prisma ou les layouts.

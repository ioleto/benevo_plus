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

### Sauvegardes et restauration

Le service `backup` produit `backups/benevo-<date>.dump`. Pour une sauvegarde manuelle : `scripts/backup-db.sh`. Pour restaurer : `CONFIRM_RESTORE=YES scripts/restore-db.sh backups/benevo-….dump` (opération destructive). Faire une sauvegarde avant toute mise à jour qui contient une migration.

## Tests

Les tests Vitest (`tests/`) tournent sur une vraie base PostgreSQL : les verrous et les accès concurrents ne se testent pas avec des mocks. Ils vident la base à chaque test, ne lisent que `TEST_DATABASE_URL` et refusent une base dont le nom ne contient pas « test ».

```bash
createdb benevo_test   # ou via psql / docker
TEST_DATABASE_URL=postgresql://benevo:benevo@localhost:5432/benevo_test npm test
```

La CI (`.github/workflows/ci.yml`) lance le lint, Prettier, le typecheck, le build, les tests (avec un service PostgreSQL) et le build de l’image Docker.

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

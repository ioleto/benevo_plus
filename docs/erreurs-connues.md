# Erreurs connues

Journal des pannes et régressions déjà rencontrées, avec leur cause et la façon de les éviter. À relire avant de toucher au Dockerfile, à `docker-compose.yml`, au schéma Prisma ou aux layouts.

## Décembre 2026 (lot 1 et lot 2)

### `docker compose` refuse le fichier : « did not find expected ',' or '}' »

- **Symptôme :** `docker compose up` (ou une stack Portainer) échoue immédiatement : `yaml: line 33: did not find expected ',' or '}'`.
- **Cause :** un mapping YAML en ligne contenant une interpolation avec message, par exemple `environment: { CRON_SECRET: ${CRON_SECRET:?CRON_SECRET requis} }`. L’accolade fermante de `${…}` ferme le mapping. Régression introduite par la PR #31.
- **Correctif :** écrire ces blocs en style YAML classique (une clé par ligne), jamais `{ … }` autour d’une valeur `${…}`.
- **Prévention :** lancer `docker compose config` (avec un `.env` de test) avant de pousser une modification de `docker-compose.yml`.

### Le conteneur `app` redémarre en boucle : `Failed to deserialize column of type 'regclass'`

- **Symptôme :** les logs répètent `[benevo+] Échec du baselining: … P2010 … Failed to deserialize column of type 'regclass'` ; le serveur ne démarre jamais.
- **Cause :** `scripts/baseline-migrations.js` lisait `to_regclass(...)` avec `$queryRaw`, et Prisma ne sait pas lire ce type. La requête échouait sur toute base, vierge ou existante. Régression introduite par la PR #31.
- **Correctif :** caster en texte : `SELECT to_regclass('public._prisma_migrations')::text`.
- **Prévention :** une requête brute ne doit renvoyer que des types simples (`text`, `int`, `bool`…). Tester l’image avec `docker compose up`, sur une base vierge puis sur une copie de la base de production.

### `npm install` dans l’image : « Exit handler never called! » puis `prisma: not found`

- **Symptôme :** l’étape `deps` du Dockerfile se termine « avec succès » mais `npm run build` échoue ensuite avec `sh: prisma: not found`.
- **Cause :** npm a planté (ici sur une erreur TLS `SELF_SIGNED_CERT_IN_CHAIN` derrière un proxy) et a renvoyé le code 0 avec un `node_modules` incomplet.
- **Correctif :** `package-lock.json` est versionné et le Dockerfile comme la CI utilisent `npm ci`. Derrière un proxy qui intercepte TLS, fournir son certificat à npm (`NPM_CONFIG_CAFILE`).
- **Prévention :** ne pas repasser à `npm install` dans le Dockerfile ; mettre à jour le lockfile (`npm install` en local) à chaque changement de dépendance.

### Écart de schéma sur `Session`

- **Symptôme :** `prisma migrate diff` entre les migrations et le schéma proposait `ALTER TABLE "Session" DROP CONSTRAINT "Session_pkey"`.
- **Cause :** le schéma déclarait `sessionToken @unique` alors que la migration initiale crée une clé primaire (et un index unique en double). La production, créée par `prisma db push`, n’avait que l’index unique.
- **Correctif :** schéma en `@id` et migration `20261203130000_session_cle_primaire`, qui amène les deux états au même résultat.
- **Prévention :** après toute modification du schéma, vérifier que `npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url <base vide>` ne renvoie rien.

### Profil : chaque enregistrement efface la bio, la ville et le classement

- **Symptôme :** après « Enregistrer » sur `/app/profil`, la bio et la ville sont vidées, l’utilisateur disparaît du classement, et la case « notifications e-mail » n’a aucun effet.
- **Cause :** la PR #7 a tronqué la page profil : seuls prénom et nom restaient dans le formulaire, mais `updateProfile` continuait d’écrire `bio`, `city` et `showOnLeaderboard` à partir de champs absents. La PR #11 a ajouté la case `emailNotifications` sans que l’action la lise.
- **Correctif :** page restaurée depuis sa dernière version complète (813dc33) et `emailNotificationsEnabled` enregistré.
- **Prévention :** `tests/profil.test.ts` soumet le formulaire réellement rendu par la page. Si un champ disparaît du formulaire, le test échoue. Un formulaire doit envoyer tous les champs que lit son action : une case décochée vaut « non ».

## Production et Docker

### Dates de début décalées d'une ou deux heures

- **Symptôme :** une mission saisie « 10:00 » est annoncée « 11:00 » (hiver) ou « 12:00 » (été) dans l'e-mail de rappel, et le rappel part 1 à 2 h trop tard.
- **Cause :** le champ `datetime-local` n'a pas de fuseau ; `new Date("2026-07-01T10:00")` le lisait dans le fuseau du conteneur, qui est UTC.
- **Correctif :** `src/lib/dates.ts` lit la saisie et affiche les dates en heure de Paris, quel que soit le fuseau du serveur. Les besoins déjà enregistrés doivent être décalés une fois : voir [`docs/fuseau-horaire.md`](fuseau-horaire.md).
- **Prévention :** ne jamais appeler `new Date(chaine)` ni `toLocaleString()` sans `timeZone` sur une date de mission ; passer par `parseDateTimeInput`, `toDateTimeInput` et `formatDateTime`. `tests/fuseau.test.ts` tourne avec un serveur en UTC, à New York et à Auckland.

### `scripts/backup-db.sh` : « connection to server at "localhost", port 5432 failed »

- **Symptôme :** la sauvegarde manuelle échoue (ou réclame `POSTGRES_PASSWORD`), et la restauration aussi.
- **Cause :** les scripts lançaient `pg_dump` / `pg_restore` sur l'hôte vers `localhost:5432`, alors que le Compose n'expose pas le port de PostgreSQL et que l'hôte n'a pas forcément de client PostgreSQL.
- **Correctif :** les scripts passent par `docker exec` dans `benevo-plus-db`. La restauration est atomique : elle refuse de démarrer si l'application tourne et sauvegarde d'abord l'état actuel.
- **Prévention :** `npm run test:sauvegarde` (aussi lancé en CI) teste les scripts contre un PostgreSQL sans port exposé.

### Production : `502 Bad Gateway` et serveur lié à l’identifiant du conteneur

- **Symptôme :** le reverse proxy renvoie `502 Bad Gateway` et les logs Next.js standalone affichent `Local: http://<id-du-conteneur>:3000` (par exemple `http://0882300b0329:3000`) au lieu de `0.0.0.0`.
- **Cause :** Docker fournit l’identifiant du conteneur dans la variable `HOSTNAME`. Next.js standalone l’utilise alors comme adresse d’écoute, ce qui empêche nginx/SWAG d’atteindre le serveur depuis l’extérieur du conteneur.
- **Correctif :** forcer `HOSTNAME=0.0.0.0` dans l’étape runner du `Dockerfile`, dans `docker-compose.yml` pour le service `app`, et juste avant le lancement de `node server.js` dans `docker-entrypoint.sh`, puis reconstruire et redémarrer l’image.

## Erreurs connues de la CI

### PR #31 – ESLint

`require()` interdit dans `scripts/baseline-migrations.js` (script Node CommonJS) → `/* eslint-disable @typescript-eslint/no-require-imports */` en tête ; variables inutilisées (`getSetting`, `settingString` dans `src/server/actions.ts`, `_warning` dans `src/lib/email.ts`) → supprimer. Toujours lancer `npm run lint` avant push.

### Sandbox : `Cannot find module ../lib/cli.js` avec npm

- **Symptôme :** les validations locales `npm install`, `npm run typecheck`, `npm run lint` et `npm run build` ne peuvent pas démarrer dans le sandbox lorsque l’exécutable npm global est incomplet.
- **Cause :** l’installation npm du sandbox échoue avant l’exécution du projet (`/usr/local/bin/npm` ne trouve pas `../lib/cli.js`).
- **Impact :** les validations locales de cette branche n’ont pas pu être exécutées ; la CI GitHub reste la validation de référence.

### Runtime : `Cannot find module prisma/build/index.js` / 502

- **Symptôme :** le conteneur `app` redémarre en boucle, le reverse proxy renvoie `502 Bad Gateway` et les logs répètent `Cannot find module '/app/node_modules/prisma/build/index.js'` pendant `prisma db push`.
- **Cause :** avec la sortie Next.js `standalone`, le runner ne reçoit pas automatiquement la CLI Prisma (`node_modules/prisma`) ni tous ses fichiers/runtime engines. L’échec de la CLI était auparavant interprété à tort comme une base PostgreSQL pas encore prête.
- **Correctif :** copier explicitement `prisma`, `@prisma`, `.prisma`, `.bin` et le dossier `prisma/` depuis l’étape `builder`, puis vérifier la CLI au démarrage et ne réessayer que les erreurs de connexion PostgreSQL.
- **Prévention :** ne pas se limiter à `docker build` ; lancer l’image avec `docker run` (ou `docker compose up`) et vérifier que l’entrée exécute `prisma db push` puis démarre le serveur.
Cette section récapitule les problèmes rencontrés dans l’historique réel de la PR **#22** et leurs correctifs.
| Symptôme | Cause | Correctif | Prévention |
|---|---|---|---|
| Le build Docker/CI échoue lors de `npm ci`. | Le dépôt ne contient pas de `package-lock.json`, alors que `npm ci` l’exige. | La CI et le `Dockerfile` utilisent `npm install` (commit `994d712`, « Fix CI sans lock et dépendances Leaflet »). | Si le projet repasse à `npm ci`, générer puis committer `package-lock.json`. |
| Le schéma Prisma ne contient plus certaines tables ou certains champs. | `prisma/schema.prisma` a été écrasé ou réécrit par un placeholder ou une version tronquée. | Restaurer le schéma à l’identique de `main` et ajouter uniquement `latitude Float?` et `longitude Float?` sur `Community` (commits `25ea608`, `cfd4b50`, `82836336`). | Ne jamais réécrire le schéma entier : modifier uniquement les champs ajoutés et comparer avec le diff de `main` avant le push. |
| `npm run lint` échoue avec Next.js 15.5. | Le script appelait `next lint`, qui n’est plus supporté. | Remplacer le script par `eslint .` (commit `7a6048b`). | Vérifier que le script utilise la commande ESLint supportée par la version de Next.js du projet. |
| Les communautés créées ou modifiées n’apparaissent pas sur la carte. | Les coordonnées `latitude`/`longitude` n’étaient pas persistées dans `src/server/actions.ts`. | Restaurer les actions complètes et enregistrer les coordonnées à la création et à la modification de la communauté (commit `4af138f`). | Restaurer le fichier complet depuis `main` avant d’y ajouter une modification ; ne jamais pousser une version raccourcie. |
| Erreur TypeScript TS2345 dans `src/components/CommunityMap.tsx`. | `let map: { remove: () => void }` était incompatible avec le type attendu par Leaflet (`Map | LayerGroup`). | Utiliser le type officiel : `import type { Map as LeafletMap } from "leaflet"` (commit `3600b01`). | Utiliser les types officiels des bibliothèques (`@types/leaflet`) et lancer `npm run typecheck` en local avant le push. |

### Avertissements connus non bloquants

- `@next/next/no-img-element` peut signaler l’utilisation de `<img>`.
- `no-unused-vars` peut signaler `getSetting` ou `settingString` dans `actions.ts`.
- npm peut afficher une notice indiquant qu’une nouvelle version est disponible. Ces avertissements ne bloquent pas la CI lorsqu’ils ne sont pas configurés comme des erreurs.

### Checklist avant push
```bash
npm run typecheck
npm run lint
npm run build
npx prisma validate
```

## Compléments issus des PR #1 à #21

Les entrées ci-dessous distinguent les échecs de validation explicitement signalés des régressions d’intégration qui ont nécessité un correctif. Les numéros de PR sont les références vérifiables dans l’historique ; aucune erreur n’est ajoutée lorsque la PR ne fournit pas de symptôme de CI/build.
| PR | Symptôme ou risque établi | Cause et correctif | Prévention |
|---|---|---|---|
| #7, #9, #10, #11, #12, #13, #14, #17, #18, #19, #20, #21 | Les validations locales `npm`/`npx` ne peuvent pas démarrer (`Cannot find module '../lib/cli.js'`) ou `npm ci` n’est pas exécutable. | Les descriptions de ces PR indiquent un exécutable npm cassé dans le sandbox et/ou l’absence de `package-lock.json`; la CI GitHub est la validation de référence. | Vérifier l’outil npm et le lockfile dans un environnement propre avant de conclure à une régression applicative. |
| #16 → #17 | Régression de marque : le header/menu ne conservait plus le rendu attendu du logo ou du libellé Bénévo+. | #16 remplace le logo du menu desktop par `/icon.svg`; #17 restaure la marque textuelle « Bénévo+ » dans les layouts tout en conservant l’icône du menu. | Vérifier les deux layouts et `UserMenu.tsx` ensemble; rechercher les occurrences de logo/cœur avant le push. |
| #17 | L’accès `/app/admin` pouvait répondre 404 pour l’administrateur configuré. | Le code ne lisait que `ADMIN_EMAILS`, alors que Compose et `.env.example` exposaient `ADMIN_EMAIL`; #17 centralise la compatibilité, normalise la comparaison et réévalue le rôle à chaque session. | Tester les deux noms de variable (`ADMIN_EMAIL` et `ADMIN_EMAILS`) et une adresse avec casse/espaces variables. |
| #19 → #21 | Deux en-têtes apparaissaient sur les routes connectées. | #19 avait ajouté un shell/header connecté dans le layout racine alors que `src/app/app/layout.tsx` en possédait déjà un; #21 supprime le doublon et conserve le header du layout `/app`. | Cartographier les layouts imbriqués et vérifier visuellement une route publique et une route `/app`. |
| #19 → #20 | Les styles globaux pouvaient disparaître après la modification du layout racine. | L’import de `globals.css` avait été perdu; #20 le restaure dans le layout racine et transmet les props attendues à `UserMenu`. | Après toute réécriture de layout, vérifier l’import CSS global et lancer le build Next.js. |
| #19 → #21/#22 | La déconnexion pouvait ne pas déclencher l’action serveur. | La fermeture du menu sur le `onClick` pouvait démonter le formulaire avant `signOut`; #21 déplace la fermeture sur le bouton après soumission. #22 confirme le correctif et durcit la gestion du clic extérieur. | Ne pas fermer/démonter le formulaire avant sa soumission; tester `action={logout}` avec un compte authentifié. |
| #11 → #13 | L’administration SMTP/notifications existait dans le code mais n’était pas toujours accessible depuis une navigation ou des vues dédiées. | #11 ajoute le centre admin et SMTP; #12 rend la configuration SMTP administrable; #13 ajoute les cartes/sections admin et conserve `requireAdmin()`. | Vérifier simultanément route, navigation, garde serveur et variables SMTP; reconstruire/redémarrer l’image après fusion. |
| #15 → #16 | Les changements Docker pouvaient ne pas être appliqués après redémarrage ou base PostgreSQL non prête. | #16 ajoute les politiques `restart`, l’attente/retry Prisma et le healthcheck/ordre de démarrage documentés dans la PR. | Valider `docker compose config`, tester un redémarrage à froid et attendre `service_healthy` avant `prisma db push`. |
| #1–#6, #8, #14, #15, #18, #19 | Aucun échec CI/build précis n’est établi par les informations de PR disponibles; plusieurs descriptions disent seulement que la validation locale n’a pas été exécutée ou que la PR est vide/WIP. | Ne pas transformer une validation non exécutée en erreur de compilation. Les checks réussis lorsqu’ils sont présents restent la preuve de référence. | Conserver la distinction entre échec observé, validation non exécutée et régression fonctionnelle. |

### Références de regroupement

- Les régressions de fichiers/layouts entiers sont documentées avec leurs correctifs dans les PR **#19–#22** ; elles complètent l’erreur de fichier tronqué déjà listée ci-dessus.
- Les sujets récurrents « admin », « SMTP », « Docker/Compose » et « marque/header » sont regroupés par chaîne de régression plutôt que répétés comme des erreurs indépendantes.
- Les PR **#1** et **#2** ont des checks GitHub réussis dans l’historique consulté; cela ne constitue pas une preuve d’échec CI pour ces PR.




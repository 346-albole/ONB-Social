# Portage d'ONB-Social sur Azure

Ce document récapitule, brique par brique, ce qui tourne déjà sur Azure, ce qui
fonctionne encore en implémentation « locale » derrière un adaptateur, et ce
qu'il faudra changer pour passer sur le service Azure cible. Les procédures
pas à pas (installation locale, app registration, déploiement) sont dans le
`README.md`.

## Vue d'ensemble

| Brique | Implémentation actuelle | Cible Azure | État |
|---|---|---|---|
| Base de données | PostgreSQL 16, schéma `db/schema.sql`, RLS | Azure Database for PostgreSQL – Flexible Server 16.15 | **prêt** (`npm run db:migrate`) |
| Authentification | adaptateur : fournisseur `dev` (local) ou `msal` | Microsoft Entra ID (MSAL, tokens v2) | **implémenté** |
| API + front | API Fastify qui sert aussi `dist/` sur le même port | App Service Linux, Node 22 | **prêt** (CI) |
| Fichiers (médias) | adaptateur `local` : disque `MEDIA_DIR` servi sous `/media` | `/home/data/media` sur App Service ; Azure Blob Storage + CDN ensuite | **fonctionnel** ; Blob à implémenter |
| Temps réel | adaptateur `ws` : WebSocket intégré à l'API | Azure Web PubSub | **fonctionnel sur 1 instance** ; Web PubSub à implémenter |
| Tâche planifiée | Azure Function timer (`functions/`) | Function App Flex Consumption, Node 22 | **prêt** (CI) |
| CI/CD | GitHub Actions, publish profile | — | **prêt** |

Changement par rapport au cahier des charges initial : le front n'est **pas**
publié sur Azure Static Web Apps. L'API sert le build (`dist/`) sur le même
host et le même port. On évite ainsi le CORS et une seconde ressource, et les
WebSockets passent par la même origine.

## Architecture cible

```
Navigateur ──HTTPS──▶ App Service (Linux, Node 22) ── npm start
   │                    ├─ /            front buildé (dist/), fallback SPA
   │                    ├─ /auth/callback page « redirect bridge » MSAL
   │                    ├─ /api/*       API Fastify (JWT Entra ID, RLS)
   │                    ├─ /api/realtime WebSocket (temps réel)
   │                    └─ /media/*     médias (MEDIA_DIR=/home/data/media)
   │                              │ rôle API_DB_USER (TLS)
   │                              ▼
   │                 Azure Database for PostgreSQL 16.15 ◀── rôle JOBS_DB_USER (TLS)
   │                                                             │
   └──▶ Microsoft Entra ID (MSAL, PKCE)        Function App Flex Consumption (timer 02:00 UTC)
```

---

## 1. Authentification — Microsoft Entra ID

**État : implémenté.** Le fournisseur MSAL (`src/lib/auth/msalProvider.js`) et
la validation générique des JWT côté API sont en place et testés. Ils
fonctionnent avec des tokens au format Entra v2 et avec le flux de redirection
MSAL simulé. Il reste à les tester contre le vrai tenant de l'école, une fois
l'app registration créée.

**Interface front** (`src/lib/auth/index.js`). Chaque fournisseur exporte
`createProvider({ setUser })` et renvoie :

| Méthode | Rôle |
|---|---|
| `loginMode` | `'username'` (dev) ou `'redirect'` (MSAL) |
| `init()` | restaure la session et traite un retour de redirection (`handleRedirectPromise`) |
| `login(options)` | dev : `{ username }` ; MSAL : `loginRedirect` avec `state = page demandée` |
| `logout()` | MSAL : `logoutRedirect` |
| `clearSession()` | oublie la session locale sans redirection (API → 401) |
| `getAccessToken()` | MSAL : `acquireTokenSilent`, repli `acquireTokenRedirect` |
| `consumeRedirectTarget()` | page à rouvrir après la connexion |

**API** (`api/src/auth/`). La validation est générique : signature via JWKS,
issuer, audience, expiration, scope et claim identifiant. Le profil est créé à
la première requête, avec `oid` comme `profiles.id`.

**Variables** :

| Côté | Variable | Valeur Entra ID |
|---|---|---|
| Front (build) | `VITE_AUTH_PROVIDER` | `msal` |
| | `VITE_MSAL_TENANT_ID`, `VITE_MSAL_CLIENT_ID` | tenant, client ID |
| | `VITE_MSAL_API_SCOPE` | `api://<client-id>/access_as_user` (défaut) |
| | `VITE_MSAL_REDIRECT_URI` | défaut `<origine>/auth/callback` |
| API | `AUTH_ISSUER` | `https://login.microsoftonline.com/<tenant-id>/v2.0` |
| | `AUTH_AUDIENCE` | `<client-id>` |
| | `AUTH_JWKS_URL` | `https://login.microsoftonline.com/<tenant-id>/discovery/v2.0/keys` |
| | `AUTH_USER_ID_CLAIM` / `AUTH_REQUIRED_SCOPE` | `oid` / `access_as_user` |
| | `DEV_AUTH_ENABLED` | `false` (obligatoire avec `npm start`) |

**À faire côté Azure** : une app registration single tenant, plateforme SPA,
avec les redirect URIs `http://localhost:5173/auth/callback` et
`https://<webapp>.azurewebsites.net/auth/callback`. Il faut exposer le scope
`access_as_user` et régler `requestedAccessTokenVersion = 2`. Le détail est
dans le README.

**Points d'attention** :
- MSAL v5 impose la page « redirect bridge » (`auth/callback.html`). Elle doit
  être servie depuis la même origine, en `no-store` et sans en-tête COOP :
  l'API le fait déjà.
- Les variables `VITE_*` sont figées **au build**. Changer de tenant ou de
  client impose donc de rebuilder.
- Les WebSockets ne transportent jamais le token : `GET /api/realtime/negotiate`
  (authentifié par MSAL) délivre un ticket à usage unique de 30 s.

## 2. Fichiers — disque local, puis Azure Blob Storage

**État : fonctionnel en local et sur App Service** avec l'adaptateur `local`.
`MEDIA_DIR=/home/data/media` pointe vers le stockage persistant d'App Service,
partagé entre les instances. **Azure Blob Storage reste à implémenter.**

**Interface** (`api/src/storage/index.js`) :

```js
put(key, stream, { contentType })  → Promise<{ key, url }>
getUrl(key)                        → string   // URL publique, stockée telle quelle en base
delete(key)                        → Promise<void>
register(app)                      → Promise<void>  // routes de service éventuelles
```

Les clés sont générées par l'API : `<dossier>/<userId>/<uuid>.<ext>`. Le front
appelle uniquement `uploadFile(file, kind)` → `POST /api/files`. Il ne connaît
ni le stockage ni ses identifiants.

**Ce qui changera pour Blob Storage** :
1. Ajouter `api/src/storage/azureBlob.js`, avec le SDK `@azure/storage-blob` :
   - `put` → `uploadStream` avec `blobContentType` ;
   - `getUrl` → `https://<compte>.blob.core.windows.net/<conteneur>/<clé>`, ou
     l'URL du CDN ;
   - `delete` → `deleteIfExists` ;
   - `register` → rien à faire.
2. L'enregistrer dans `PROVIDERS`, puis passer `STORAGE_PROVIDER=azure-blob`.
3. Nouvelles variables :
   - `AZURE_STORAGE_ACCOUNT`, `AZURE_STORAGE_CONTAINER` ;
   - de préférence une identité managée de l'App Service (rôle *Storage Blob
     Data Contributor*) plutôt qu'une chaîne de connexion ;
   - `MEDIA_PUBLIC_BASE_URL` pour le CDN.
4. Conteneur en lecture publique (blobs) derrière un CDN, puisqu'on stocke des
   URL publiques en base (décision D5).
5. Migration des fichiers déjà uploadés : copier `/home/data/media/*` vers le
   conteneur (AzCopy), puis réécrire les URL en base (`/media/…` → URL Blob/CDN).
   Ces URL sont dans : `posts.media_url`, `profiles.avatar_url`,
   `profiles.banner_url`, `profiles.custom_badge_url`, `profiles.chat_bg_url`,
   `messages.image_url`, `forum_posts.image_url`, `groups.banner_url`.

Aucun changement n'est nécessaire côté front.

## 3. Temps réel — WebSocket intégré, puis Azure Web PubSub

**État : fonctionnel**, avec le WebSocket intégré à l'API (`/api/realtime`,
même port ; activer « Web sockets » sur l'App Service). **Limite** : l'état
(abonnements, présence) est gardé en mémoire et ne vaut que pour **une seule
instance**. Pour passer à plusieurs instances, il faudra Azure Web PubSub.

**Interface serveur** (`api/src/realtime/index.js`) :

```js
publish(channel, event, payload)  // diffuse aux abonnés du canal
revoke(channel, userId)           // retire un abonnement (ex. exclusion d'un groupe)
register(app)                     // GET /api/realtime/negotiate (+ transport)
```

L'autorisation par canal, `canSubscribe(userId, channel)`, est commune à toutes
les implémentations : DM et commandes réservés à leur propriétaire, groupes
réservés aux membres et aux admins, autres canaux ouverts aux utilisateurs
connectés.

**Interface client** (`src/lib/realtime/index.js`) :

```js
realtime.subscribe(channel, (event, payload) => …)  → unsubscribe()
realtime.setPresence(visible)
realtime.disconnect()
```

Le client obtient l'URL de connexion par `GET /api/realtime/negotiate`, comme
le fait le SDK client de Web PubSub.

**Ce qui changera pour Web PubSub** :
1. Ajouter `api/src/realtime/webPubSub.js`, avec le SDK
   `@azure/web-pubsub` :
   - `negotiate` → `getClientAccessToken({ userId })` renvoie l'URL signée ;
   - `publish` → `sendToGroup(channel, { event, payload })` ;
   - `revoke` → `removeUserFromGroup`.
2. Abonnement :
   - le client envoie sa demande à l'API (par exemple
     `POST /api/realtime/subscriptions`) ;
   - l'API vérifie `canSubscribe` puis fait `addConnectionToGroup` ;
   - on n'accorde pas au client le droit de rejoindre des groupes lui-même.
3. Présence : utiliser les événements `connected` / `disconnected` du hub, via
   un event handler qui appelle l'API, à la place du compteur en mémoire.
4. Front : ajouter `src/lib/realtime/webPubSubClient.js`, avec la même
   interface, et choisir l'implémentation selon le `provider` renvoyé par
   `negotiate`.
5. Variables : `REALTIME_PROVIDER=web-pubsub`, `WEB_PUBSUB_ENDPOINT`,
   `WEB_PUBSUB_HUB`. Préférer une identité managée (rôle *Web PubSub Service
   Owner*) à une chaîne de connexion.

Les routes n'ont pas à changer : elles appellent déjà
`request.server.realtime.publish(...)` après chaque écriture.

## 4. Base de données — Azure Database for PostgreSQL 16.15

**État : prêt.** `db/schema.sql` crée tout le schéma :
- tables, policies RLS, fonctions, triggers ;
- un shim `auth.uid()` qui lit `request.jwt.claim.sub` ;
- les rôles `anon` et `authenticated`.

**Procédure** : `npm run db:migrate`, lancé depuis un poste dont l'IP est
autorisée par le pare-feu du serveur. Variables :
- `DATABASE_ADMIN_URL` : compte admin du serveur ;
- `DATABASE_SSL=true` ;
- `API_DB_USER` / `API_DB_PASSWORD` ;
- `JOBS_DB_USER` / `JOBS_DB_PASSWORD`.

**Rôles** :

| Rôle | Utilisé par | Droits |
|---|---|---|
| admin du serveur | `db:migrate`, `db:make-admin` | propriétaire du schéma |
| `API_DB_USER` | API (`DATABASE_URL`) | aucun droit direct ; endosse `authenticated` / `anon` par transaction, RLS appliqué |
| `JOBS_DB_USER` | Function (`JOBS_DATABASE_URL`) | `EXECUTE` sur `expire_lapsed_subscriptions()` uniquement |

**Points d'attention** :
- Sur Flexible Server, le compte admin n'est pas superuser. Il possède les
  tables, ce qui lui fait contourner le RLS, et les fonctions
  `SECURITY DEFINER`. C'est le comportement attendu.
- `db:migrate` n'applique le schéma que sur une base vierge. Pour une
  évolution future du schéma, il faudra un outil de migrations versionnées ou
  un script SQL dédié.
- Créer le premier admin : se connecter une fois, puis
  `npm run db:make-admin -- <username>`.

## 5. Front

**État : prêt.** C'est une SPA Vue construite par `npm run build`, avec deux
entrées : `index.html` et `auth/callback.html`. Elle est servie par l'API,
qui gère :
- le cache long des assets fingerprintés ;
- `index.html` en `no-cache` ;
- la page bridge en `no-store` ;
- le renvoi des routes de l'app vers `index.html`.

**Variables** : uniquement des `VITE_*`, définies **au build**
(variables GitHub) : `VITE_AUTH_PROVIDER`, `VITE_MSAL_*` et éventuellement
`VITE_API_BASE_URL`.

**Si l'on passait un jour sur Static Web Apps** :
- définir `VITE_API_BASE_URL=https://<webapp>/api` ;
- configurer le CORS sur l'API (`@fastify/cors`) ;
- ajouter la redirect URI de la SWA dans l'app registration ;
- ajouter un `navigationFallback` dans `staticwebapp.config.json`.

Ce n'est pas prévu.

## 6. API — App Service Linux, Node 22

**État : prêt.** `npm start` (`node api/src/server.js --production`) :
- force `NODE_ENV=production` ;
- écoute sur `$PORT` ;
- refuse de démarrer si `DEV_AUTH_ENABLED=true` ;
- produit des logs JSON (pino).

**Réglages App Service** :
- pile `NODE|22-lts` ;
- commande de démarrage `npm start` ;
- Web sockets activé ;
- `SCM_DO_BUILD_DURING_DEPLOYMENT=false` ;
- `WEBSITE_WEBDEPLOY_USE_SCM=true` (pour le publish profile).

**App settings** : `DATABASE_URL`, `DATABASE_SSL=true`, `AUTH_*`,
`DEV_AUTH_ENABLED=false`, `MEDIA_DIR=/home/data/media`. Le paquet déployé
contient uniquement `api/`, `dist/` et les dépendances d'exécution.

**Montée en charge** : en l'état, il faut rester sur **une instance**, à cause
du temps réel en mémoire (§3). Le stockage des médias, lui, est partagé entre
instances via `/home`.

## 7. Tâche planifiée — Function App Flex Consumption

**État : prêt.** Le projet `functions/` (Node.js, modèle v4) contient le timer
`expireSubscriptions` :
- planning `0 0 2 * * *` en UTC, soit 03:00 CET / 04:00 CEST, car
  `WEBSITE_TIME_ZONE` n'est pas supporté sur Flex ;
- `runOnStartup: false` ;
- il appelle `SELECT expire_lapsed_subscriptions();` et journalise le nombre
  d'abonnements expirés.

**App settings** :
- `JOBS_DATABASE_URL` : rôle `JOBS_DB_USER`, jamais le `DATABASE_URL` de
  l'API ;
- `JOBS_DATABASE_SSL=true` ;
- `AzureWebJobsStorage`, fourni par Azure.

**Runtime** : Node 22. Node 20 n'est pas proposé sur Flex Consumption.

## 8. CI/CD — GitHub Actions

**État : prêt.** `.github/workflows/deploy-app.yml` et `deploy-functions.yml`
se déclenchent sur un push vers `master` et sur les tags `v*`. Chacun a deux
jobs : build/test, puis déploiement.

**Authentification** : **publish profile**, avec les secrets
`AZURE_WEBAPP_PUBLISH_PROFILE` et `AZURE_FUNCTIONAPP_PUBLISH_PROFILE`. On n'a
pas de droits IAM sur la souscription de l'école, donc l'OIDC est impossible.
Il faut donc :
- activer « SCM Basic Auth Publishing Credentials » sur les deux apps ;
- utiliser `sku: flexconsumption` pour la Function.

**Variables GitHub** : `AZURE_WEBAPP_NAME`, `AZURE_FUNCTIONAPP_NAME`,
`VITE_AUTH_PROVIDER`, `VITE_MSAL_TENANT_ID`, `VITE_MSAL_CLIENT_ID`.

**Évolution recommandée** : passer en OIDC (identité managée assignée par
l'utilisateur, federated credential) si les droits IAM deviennent disponibles.
Le README décrit la marche à suivre.

---

## Récapitulatif des tâches restantes

| Priorité | Tâche | Brique |
|---|---|---|
| Avant la mise en ligne | créer les ressources, puis l'app registration ; lancer `db:migrate` sur Azure | Base, Auth |
| Avant la mise en ligne | configurer les app settings, publish profiles, secrets et variables GitHub | API, CI |
| Avant la mise en ligne | tester la connexion Microsoft sur le vrai tenant | Auth |
| Plus tard | adaptateur Azure Blob Storage + CDN, migration des médias | Fichiers |
| Plus tard | adaptateur Azure Web PubSub, puis plusieurs instances d'App Service | Temps réel |
| Plus tard | migrations SQL versionnées | Base |
| Si droits IAM | déploiement OIDC à la place des publish profiles | CI |

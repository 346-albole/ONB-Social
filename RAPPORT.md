# Rapport de projet - ONB-Social

**Projet :** Cloud Webapp

**Membres du groupe :** Albert Braimi, Oleksandr Borodkin

**Enseignant :** Nicolas Cuendet

## 1. Présentation du projet

ONB-Social est un réseau social qui permet de publier du contenu, de discuter avec d'autres utilisateurs, de créer des groupes et de participer à un forum.

Le but de ce projet est de reprendre notre application existante et de l'adapter pour qu'elle fonctionne sur Azure.

Nous avons remplacé Supabase par une API Fastify avec une base de données PostgreSQL. Nous avons aussi ajouté la connexion avec un compte Microsoft et une Azure Function.

## 2. Schéma de l'application
<img width="3960" height="1931" alt="Frame 1(2)" src="https://github.com/user-attachments/assets/dc1d2f44-8ea2-4f9c-99f1-2e3c8058c613" />

Le frontend est réalisé avec Vue.js et le backend avec Node.js et Fastify.

- **Azure App Service** : héberge le frontend Vue.js et l'API Fastify. L'API communique avec Azure Database for PostgreSQL pour récupérer et enregistrer les données. Les messages en temps réel fonctionnent avec des WebSockets.
- **Microsoft Entra ID** : le navigateur se connecte avec MSAL et reçoit un token d'accès. L'API vérifie ce token avec les clés publiques (JWKS) d'Entra ID avant chaque requête.
- **Azure Database for PostgreSQL** : l'API utilise le rôle `API_DB_USER` (avec RLS). La Function utilise son propre rôle `JOBS_DB_USER`.
- **Azure Function `expireSubscriptions`** : déclenchée chaque jour à 02:00 UTC par un déclencheur timer (`0 0 2 * * *`), soit 03:00 en hiver et 04:00 en été en Suisse. Elle se connecte à PostgreSQL et exécute `expire_lapsed_subscriptions()` pour désactiver les abonnements premium et officiels arrivés à expiration.
- **Pipeline GitHub Actions** : à chaque push sur `master` ou tag `v*`, `deploy-app.yml` construit et déploie le front et l'API sur l'App Service, et `deploy-functions.yml` teste et déploie la Function sur la Function App.

Schéma MCD de l'application
<img width="4980" height="4230" alt="image" src="https://github.com/user-attachments/assets/1456a974-c294-47ec-b7d4-dee728fe55fe" />


## 3. Fonctionnement de MSAL
<img width="2631" height="1145" alt="Frame 2" src="https://github.com/user-attachments/assets/80cccdc9-119c-4091-9cd7-92a1021483e7" />




MSAL (Microsoft Authentication Library) est une bibliothèque qui permet de se connecter avec un compte Microsoft.

Voici comment fonctionne la connexion dans notre application :

1. L'utilisateur clique sur le bouton de connexion.
2. Il est redirigé vers la page de connexion Microsoft.
3. Une fois connecté, il revient sur notre application et MSAL récupère un token d'accès grâce au flux PKCE.
4. Ce token est envoyé à notre API lors des requêtes.
5. L'API vérifie le token et identifie l'utilisateur.
6. Si l'utilisateur n'a pas encore de profil, celui-ci est créé dans la base de données.

L'avantage de cette méthode est que nous n'avons pas besoin de gérer les mots de passe des utilisateurs.

En local, nous avons également un mode de connexion avec un simple nom d'utilisateur pour faciliter le développement.

## 4. Liens

Les liens pour ce projet sont suivants:

Github : [https://github.com/346-albole/ONB-Social/edit/master/](https://github.com/346-albole/ONB-Social/tree/master)

Site : [https://onb-social-gpdteegyd9bgbybd.switzerlandnorth-01.azurewebsites.net/](https://onb-social-gpdteegyd9bgbybd.switzerlandnorth-01.azurewebsites.net/)

## 5. Le fichier .env

Le fichier `.env` contient les variables d'environnement nécessaires au fonctionnement de notre application.

Il permet de modifier la configuration sans devoir modifier directement le code.

Voici quelques variables utilisées dans notre projet :

| Variable | Utilité |
| --- | --- |
| `DATABASE_URL` | Connexion à la base de données PostgreSQL |
| `DATABASE_SSL` | Chiffrement de la connexion à la base de données |
| `VITE_AUTH_PROVIDER` | Choix du type d'authentification |
| `VITE_MSAL_CLIENT_ID` | Identifiant de l'application Microsoft |
| `VITE_MSAL_TENANT_ID` | Identifiant du tenant Microsoft |
| `DEV_AUTH_ENABLED` | Activation de la connexion en mode développement |
| `MEDIA_DIR` | Emplacement des fichiers envoyés par les utilisateurs |

Le fichier `.env` est ajouté au `.gitignore` pour éviter de publier des informations sensibles sur GitHub.

Nous avons aussi un fichier `.env.example` qui sert de modèle pour configurer le projet en local.

En production, les variables du backend sont directement configurées dans Azure avec les App settings. Les variables commençant par `VITE_` sont définies avant le build et ne doivent pas contenir de mots de passe.

Le mode de connexion dev est également désactivé en production.

## 6. Azure Function

Nous avons créé une Azure Function qui permet de gérer automatiquement l'expiration des abonnements premium et officiels.

Cette fonction s'exécute tous les jours à 2h UTC, ce qui correspond à 3h en hiver et 4h en été en Suisse.

Elle appelle une fonction SQL qui met à jour les abonnements arrivés à expiration.

Elle utilise son propre compte PostgreSQL qui a uniquement les droits nécessaires pour exécuter cette fonction SQL.

Cela permet de gérer les abonnements automatiquement sans intervention manuelle.

## 7. Lancement du projet

Pour lancer le projet en local, il faut installer Node.js et PostgreSQL, créer la base de données et configurer le fichier `.env`.

Ensuite, il faut exécuter les commandes suivantes :

```bash
npm install
npm run db:migrate
npm run dev
```

Pour lancer la version de production avec les variables adaptées :

```bash
npm run build
npm run start
```

## 8. Déploiement sur Azure

Pour le déploiement de notre application, nous utilisons les services suivants :

- Azure App Service pour héberger l'application.
- Azure Database for PostgreSQL pour la base de données.
- Microsoft Entra ID pour l'authentification.
- Azure Functions pour l'expiration des abonnements.

### Déploiement automatique
Le déploiement est automatisé avec deux workflows GitHub Actions. Ils se lancent à chaque push sur `master` et à chaque tag `v*`.

- **`deploy-app.yml` (App Service)** : installe les dépendances avec `npm ci`, construit le front avec `npm run build` (les variables `VITE_*` sont injectées au build), vérifie la configuration MSAL, prépare le paquet de production (`api`, `dist`, `package.json`, dépendances d'exécution) puis le déploie sur l'Azure App Service avec `azure/webapps-deploy`.
- **`deploy-functions.yml` (Function App)** : dans le dossier `functions/`, installe les dépendances avec `npm ci`, lance les tests avec `npm test`, prépare le paquet de production sans les dépendances de développement ni les fichiers de test, puis le déploie sur la Function App (Flex Consumption) avec `Azure/functions-action`.

Chaque workflow a deux jobs : `build` puis `deploy`. Le paquet est transmis entre les jobs avec un artefact GitHub (conservé 7 jours).

| Nom | Type | Utilisation |
| --- | --- | --- |
| `AZURE_WEBAPP_PUBLISH_PROFILE` | Secret | Profil de publication de l'App Service |
| `AZURE_FUNCTIONAPP_PUBLISH_PROFILE` | Secret | Profil de publication de la Function App |
| `AZURE_WEBAPP_NAME` | Variable | Nom de l'App Service |
| `AZURE_FUNCTIONAPP_NAME` | Variable | Nom de la Function App |
| `VITE_AUTH_PROVIDER` | Variable | Mode d'authentification (`msal`) |
| `VITE_MSAL_TENANT_ID` | Variable | Identifiant du tenant Microsoft |
| `VITE_MSAL_CLIENT_ID` | Variable | Identifiant de l'application Microsoft |
| `VITE_MSAL_API_SCOPE` | Variable | Portée de l'API pour MSAL |
## 9. Problèmes rencontrés

### 5 novembre 2026 — Erreur `auth.uid()` après le passage de Supabase à PostgreSQL

- **Erreur :** les requêtes échouaient avec `ERROR: function auth.uid() does not exist` (et le schéma `auth` n'existait pas).
- **Cause :** les policies RLS existantes appelaient `auth.uid()` et `auth.role()`, fonctions fournies par Supabase mais absentes d'un PostgreSQL standard.
- **Solution :** création du schéma `auth` et des fonctions `auth.uid()` / `auth.role()` qui lisent `request.jwt.claim.sub`. Chaque requête API s'exécute dans une transaction qui fait `SET LOCAL ROLE authenticated` (ou `anon`) puis `set_config(...)` (`api/src/db.js`). Le rôle `API_DB_USER` n'a aucun droit direct sur les tables.

### 19 novembre 2026 — La connexion MSAL ne restituait pas la session

- **Erreur :** au retour de Microsoft sur `/auth`, l'utilisateur restait déconnecté : `handleRedirectPromise()` ne recevait pas la réponse d'Entra ID.
- **Cause :** avec MSAL v5, la réponse doit arriver sur une page « redirect bridge » dédiée, servie depuis la même origine, sans en-tête COOP et sans cache. L'ancienne route Vue `/auth/callback` ne remplissait pas ces conditions.
- **Solution :** ajout de `auth/callback.html` et `src/auth-callback.js` (`broadcastResponseToMainFrame()`), deuxième entrée du build Vite, servie par l'API avec `Cache-Control: no-store` et sans COOP. L'URI de redirection de l'app registration pointe sur `/auth/callback`.

### 19 novembre 2026 — WebSocket refusé avec le token MSAL

- **Erreur :** la connexion WebSocket échouait (401 / fermeture avant l'authentification).
- **Cause :** le navigateur ne permet pas d'envoyer un en-tête `Authorization: Bearer` à l'ouverture d'un WebSocket, alors que le WebSocket de l'API utilisait la même validation du token que les routes HTTP.
- **Solution :** `GET /api/realtime/negotiate` (authentifié par Bearer) renvoie un ticket à usage unique valable 30 s. Le client envoie ce ticket dans sa première trame `{ type: 'auth', ticket }` (délai max 10 s). Le token n'est jamais envoyé sur la socket.

### 19 novembre 2026 — Médias perdus après un déploiement

- **Erreur :** les fichiers envoyés disparaissaient après un nouveau déploiement de l'App Service.
- **Cause :** les médias étaient écrits dans le dossier de l'application (`data/media`), qui est remplacé à chaque déploiement.
- **Solution :** app setting `MEDIA_DIR=/home/data/media` sur l'App Service. Ce dossier persistant est hors de `/home/site/wwwroot`.

### 3 décembre 2026 — Déploiement GitHub Actions impossible avec OIDC

- **Erreur :** l'étape `azure/login@v3` du workflow ne pouvait pas s'authentifier sur Azure.
- **Cause :** OIDC demande de créer une identité managée et une attribution de rôle (*Website Contributor*) sur les deux apps. Le compte n'a pas les droits IAM sur la souscription de l'école.
- **Solution :** authentification par publish profile (`AZURE_WEBAPP_PUBLISH_PROFILE` et `AZURE_FUNCTIONAPP_PUBLISH_PROFILE`). Il faut activer « SCM Basic Auth » sur les deux apps et ajouter `WEBSITE_WEBDEPLOY_USE_SCM=true` sur la Web App, sinon le profil Linux ne fonctionne pas avec `azure/webapps-deploy`. La Function est déployée avec `sku: flexconsumption`.

### 3 décembre 2026 — Node 20 indisponible sur Flex Consumption

- **Erreur :** impossible de créer la Function App Flex Consumption en Node 20 ; le portail ne propose que Node 22 et 24.
- **Cause :** Flex Consumption (Linux) ne prend pas en charge Node 20.
- **Solution :** passage à Node 22 (`engines.node` = `>=22` dans `package.json` et `functions/package.json`, Node 22 dans les workflows). Les paquets du front (Vue, Vite, MSAL, transformers) passent en `devDependencies` : ils sont compilés dans `dist/` au build, donc le paquet de production ne contient que les dépendances d'exécution de l'API.

### Configuration locale et Azure

La configuration en local et en production est différente, notamment pour la connexion à la base de données et l'authentification.

Nous avons donc utilisé des variables d'environnement pour pouvoir adapter la configuration selon l'environnement.


## 10. Connaissances acquises

Durant ce projet, nous avons pu améliorer nos connaissances dans plusieurs domaines :

- L'utilisation des services Azure.
- Le déploiement d'une application web dans le cloud.
- L'authentification avec MSAL.
- L'utilisation de PostgreSQL avec une API.
- La gestion des variables d'environnement.
- Le fonctionnement des Azure Functions.
- La sécurisation des accès à la base de données.

## 11. Répartition des tâches

Albert Braimi:
Déploiement sur Azure 

Oleksandr Borodkin:

Documentation, code de l'app initial, création des schémas

## 12. Conclusion

Ce projet nous a permis de découvrir Azure et de mieux comprendre comment fonctionne une application hébergée dans le cloud.

Nous avons adapté notre application existante pour qu'elle puisse fonctionner avec une API indépendante de Supabase, une authentification Microsoft et une fonction serverless.

Nous avons également gardé la possibilité de lancer l'application en local, ce qui facilite le développement et les tests.

## 13. Utilidation d l'IA

## Création de MCD de la BdD

# Prompt :

make me a mcd of this db like in looping *SQL de la BdD*, *exemple de Looping*

# Réponse : 

I made your MCD to match the Looping example, with yellow entities, turquoise associations, underlined identifiers, and Merise cardinalities.

[Download the high-resolution image]() · [Editable Looping file]()

PDF with the complete diagram and six detailed views

The .loo file passed structural checks, but its appearance inside Looping remains unverified.

*image de MCD*

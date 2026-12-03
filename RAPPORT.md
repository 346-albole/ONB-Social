# Rapport de projet – ONB-Social

**Projet :** Cloud Webapp
**Membres du groupe :** Albert Braimi, Oleksandr Borodkin
**Enseignant :** Nicolas Cuendet

## 1. Présentation du projet

ONB-Social est un réseau social qui permet de publier du contenu, de discuter avec d'autres utilisateurs, de créer des groupes et de participer à un forum.

Le but de ce projet est de reprendre notre application existante et de l'adapter pour qu'elle fonctionne sur Azure.

Nous avons remplacé Supabase par une API Fastify avec une base de données PostgreSQL. Nous avons aussi ajouté la connexion avec un compte Microsoft et une Azure Function.

## 2. Schéma de l'application

| ![Schéma de l'application](https://github.com/user-attachments/assets/065347ad-7d4f-4d1b-93b4-8d57cd36a1de) |
| :-: |

Le frontend est réalisé avec Vue.js et le backend avec Node.js et Fastify.

L'Azure App Service héberge le frontend et l'API. L'API communique avec la base de données PostgreSQL pour récupérer et enregistrer les données.

Les messages en temps réel fonctionnent avec des WebSockets.

L'Azure Function communique également avec la base de données, mais fonctionne indépendamment de l'application principale.

## 3. Fonctionnement de MSAL

| ![Schéma MSAL](https://github.com/user-attachments/assets/44ad9588-9640-437c-ab53-05c84d6cdf37) |
| :-: |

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

## 4. Le fichier .env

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

## 5. Azure Function

Nous avons créé une Azure Function qui permet de gérer automatiquement l'expiration des abonnements premium et officiels.

Cette fonction s'exécute tous les jours à 2h UTC, ce qui correspond à 3h en hiver et 4h en été en Suisse.

Elle appelle une fonction SQL qui met à jour les abonnements arrivés à expiration.

Elle utilise son propre compte PostgreSQL qui a uniquement les droits nécessaires pour exécuter cette fonction SQL.

Cela permet de gérer les abonnements automatiquement sans intervention manuelle.

## 6. Lancement du projet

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

## 7. Déploiement sur Azure

Pour le déploiement de notre application, nous utilisons les services suivants :

- Azure App Service pour héberger l'application.
- Azure Database for PostgreSQL pour la base de données.
- Microsoft Entra ID pour l'authentification.
- Azure Functions pour l'expiration des abonnements.

### Déploiement automatique

## 8. Problèmes rencontrés

### Migration de Supabase

L'application utilisait auparavant Supabase. Il a donc fallu modifier les accès à la base de données pour passer par notre propre API.

### Authentification MSAL

Il a fallu comprendre le fonctionnement des tokens, des redirections Microsoft et de la vérification des tokens côté backend.

### Configuration locale et Azure

La configuration en local et en production est différente, notamment pour la connexion à la base de données et l'authentification.

Nous avons donc utilisé des variables d'environnement pour pouvoir adapter la configuration selon l'environnement.


## 9. Connaissances acquises

Durant ce projet, nous avons pu améliorer nos connaissances dans plusieurs domaines :

- L'utilisation des services Azure.
- Le déploiement d'une application web dans le cloud.
- L'authentification avec MSAL.
- L'utilisation de PostgreSQL avec une API.
- La gestion des variables d'environnement.
- Le fonctionnement des Azure Functions.
- La sécurisation des accès à la base de données.

## 10. Répartition des tâches

Albert Braimi:
Déploiement sur Azure 

Oleksandr Borodkin:

Documentation, code de l'app initial, création des schémas

## 11. Conclusion

Ce projet nous a permis de découvrir Azure et de mieux comprendre comment fonctionne une application hébergée dans le cloud.

Nous avons adapté notre application existante pour qu'elle puisse fonctionner avec une API indépendante de Supabase, une authentification Microsoft et une fonction serverless.

Nous avons également gardé la possibilité de lancer l'application en local, ce qui facilite le développement et les tests.

# MediKin — Application mobile de gestion des services hospitaliers

**MediKin** est une application web mobile-first et responsive dédiée à la gestion des parcours hospitaliers, conçue pour deux profils utilisateurs : les **patients** et le **personnel hospitalier (agents)**.

---

## Fonctionnalités principales

### Espace Patient
- **Connexion & Déconnexion par code d'accès** : sélection du dossier patient et authentification sécurisée par code personnel (activation au premier accès ou saisie du code attribué par l'hôpital), avec bouton de déconnexion immédiate.
- **Accueil** : aperçu du prochain rendez-vous confirmé, raccourcis rapides vers la prise de rendez-vous, la demande d'examen et la pharmacie, ainsi que les repères médicaux du dossier.
- **Services médicaux** : annuaire filtrable des services hospitaliers (Cardiologie, Pédiatrie, Médecine Générale, Imagerie, Laboratoire, Urgences 24/7) avec praticiens responsables, horaires, localisation et accès direct à la prise de rendez-vous.
- **Onglet Prendre RDV** : formulaire direct intégré pour choisir un service, une date, un créneau horaire et un motif de consultation, suivi de la liste des rendez-vous à venir et de l'historique avec possibilité d'annulation.
- **Examens médicaux** : dépôt de demandes d'examens (biologie, imagerie, cardiologie) avec niveau de priorité et consultation des comptes-rendus validés par l'équipe médicale.
- **Pharmacie hospitalière** : catalogue illustré avec photos des médicaments, stock en temps réel, indication des produits sur ordonnance, panier interactif, choix du mode de remise (retrait au comptoir ou livraison en chambre) et suivi des commandes.

### Espace Agent / Personnel Hospitalier
- **Connexion & Déconnexion sécurisées par code Agent** : initialisation du code Agent au premier lancement (ou configuration via la variable d'environnement `MEDIKIN_AGENT_CODE`) et vérification serveur.
- **Synthèse clinique** : tableau de bord des rendez-vous en attente, examens à traiter, dossiers patients et alertes de rupture de stock.
- **Gestion des rendez-vous** : confirmation, report (date, heure, salle), clôture ou annulation des rendez-vous.
- **Gestion des examens** : planification des créneaux/salles et publication des comptes-rendus médicaux.
- **Gestion des patients** : recherche multi-critères, filtre par groupe sanguin, création complète de dossiers patients (avec attribution optionnelle du code d'accès), modification complète (identité, allergies, sécurité sociale, notes, réinitialisation du code d'accès), consultation de l'historique lié (RDV & examens) et suppression de dossier.
- **Gestion des stocks & images de pharmacie** : ajustement rapide des stocks (`-1`, `+10`, `+50`), référencement de nouveaux produits, ajout/modification d'images de médicaments (import de photo JPEG/PNG/WebP ou URL HTTPS) et traitement des commandes patients (avec restauration automatique du stock en cas d'annulation).

---

## Architecture technique

- **Frontend** : React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons.
- **Backend** : Express (`server.ts`) servant l'API REST `/api/*`, les médias validés `/uploads/*` et le middleware Vite en développement (ou `dist/` en production).
- **Persistance** : base JSON atomique (`data/medikin-db.json`) et stockage des images de médicaments (`data/uploads/`).
- **Sécurité** :
  - Hachage des codes d'accès par `crypto.scryptSync` + comparaison en temps constant (`crypto.timingSafeEqual`).
  - Jetons de session `Authorization: Bearer` générés aléatoirement côté serveur et conservés uniquement en mémoire client (jamais dans `localStorage`).
  - Contrôle d'accès par rôle sur toutes les routes (`patient` vs `staff`).
  - Validation stricte des signatures binaires (JPEG, PNG, WebP) lors de l'import d'images et confinement des chemins de fichiers.

---

## Installation et démarrage

```bash
# 1. Installer les dépendances
npm install

# 2. (Optionnel) Configurer le code agent dans les variables d'environnement
# MEDIKIN_AGENT_CODE="votre_code_agent"

# 3. Lancer le serveur de développement (port 3000)
npm run dev

# 4. Vérifier le typage TypeScript et construire pour la production
npm run lint
npm run build
npm start
```

---

## Principales routes API

| Méthode | Endpoint | Rôle requis | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/auth/status` | Public | État de configuration agent et liste publique des dossiers patients |
| `POST` | `/api/auth/claim-agent` | Premier lancement | Initialise le code d'accès agent et ouvre une session |
| `POST` | `/api/auth/claim-patient` | Premier lancement | Définit le premier code personnel d'un patient |
| `POST` | `/api/auth/login` | Public | Authentification Patient ou Agent par code d'accès |
| `POST` | `/api/auth/logout` | Authentifié | Révocation immédiate du jeton de session |
| `GET` | `/api/bootstrap` | Authentifié | Données hospitalières filtrées selon le rôle |
| `POST` / `PATCH` | `/api/appointments` | Authentifié | Création et gestion des rendez-vous |
| `POST` / `PATCH` | `/api/exams` | Authentifié / Agent | Demandes d'examens et publication des résultats |
| `POST` / `PATCH` / `DELETE` | `/api/patients` | Agent | Gestion complète des dossiers patients |
| `POST` | `/api/pharmacy/upload-image` | Agent | Import sécurisé d'images de médicaments |
| `POST` / `PATCH` | `/api/pharmacy/products` | Agent | Gestion des produits, stocks et images |
| `POST` / `PATCH` | `/api/pharmacy/orders` | Authentifié / Agent | Commandes patients et suivi de délivrance |

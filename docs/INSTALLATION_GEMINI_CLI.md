# Guide d'installation et de configuration de Gemini CLI (100 % gratuit)

Ce guide explique comment installer **Gemini CLI** sous Windows et le configurer pour travailler directement sur le dépôt sans découpage de fichiers ni frais d'abonnement.

## 1. Prérequis : vérifier Node.js
1. Ouvrir un terminal **PowerShell**.
2. Vérifier si Node.js (version 18 ou supérieure) est installé :
   - Exécuter la commande `node -v`.
   - Si la commande est introuvable, télécharger et installer la version **LTS** depuis le site officiel **nodejs.org**.

## 2. Installer Gemini CLI
Dans le terminal PowerShell, installer le paquet globalement :
- Exécuter `npm install -g @google/gemini-cli`.

## 3. Configurer l'accès gratuit (sans carte bancaire)

### Option A — Connexion directe avec un compte Google (recommandée)
1. Se placer à la racine du dépôt (`cd chemin\vers\votre\projet`).
2. Lancer la commande `gemini`.
3. Choisir **Login with Google** dans le menu affiché à l'écran et valider dans le navigateur.

### Option B — Via une clé API Google AI Studio (quota gratuit)
1. Se rendre sur **aistudio.google.com/apikey** et cliquer sur **Create API key** (ne jamais activer la facturation).
2. Enregistrer la variable d'environnement utilisateur sous Windows (PowerShell) :
   `[System.Environment]::SetEnvironmentVariable("GEMINI_API_KEY", "VOTRE_CLE_ICI", "User")`
3. Fermer puis rouvrir le terminal PowerShell pour charger la variable.

## 4. Chargement automatique de `INSTRUCTIONS_IA.md` et commandes autorisées
1. Placer le fichier `.gemini/settings.json` à la racine du projet avec `"contextFileName": "INSTRUCTIONS_IA.md"` et la liste `tools.core` autorisant les préfixes de test (`pytest`, `python`, `node`, `npm test`, `git status`, `git diff`).
2. Lancer `gemini` depuis la racine du dépôt : l'agent charge automatiquement les consignes, lit ou modifie les fichiers directement sur disque et exécute les suites de tests autorisées sans confirmation répétitive.
3. En cours de session, il est également possible d'ajouter ou retirer dynamiquement une commande autorisée via la commande intégrée `/allow` (`/allow add`, `/allow list`, `/allow remove`).

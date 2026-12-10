# Guide d'installation et de configuration de Gemini CLI & Antigravity CLI (100 % gratuit)

Ce guide explique comment installer son successeur officiel **Antigravity CLI** (`agy`) pour utiliser gratuitement un compte Google personnel, ou conserver **Gemini CLI** avec une clé API Google AI Studio gratuite.

> **Note importante (depuis le 18 juin 2026) :** L'authentification gratuite *« Login with Google »* (Gemini Code Assist individuel) n'est plus supportée dans Gemini CLI et a été remplacée par **Antigravity CLI** (`antigravity.google`).

## Partie A — Antigravity CLI (recommandée pour un compte Google gratuit)

**Google Antigravity** (commande terminal `agy`) est le successeur officiel de Gemini CLI pour les utilisateurs individuels.

### 1. Accès et quotas de Google Antigravity
Il n'existe pas d'abonnement séparé pour Antigravity : l'accès dépend de votre compte Google AI :
* **Offre Individuelle Gratuite (sans carte bancaire) :** inclut l'application de bureau, l'interface web, **Antigravity CLI (`agy`)**, les extensions IDE et le SDK Python. Complétions *Tab* et commandes en ligne illimitées, ainsi qu'un **quota d'agent de base renouvelé chaque semaine** (sans report des crédits non utilisés).
* **Offres payantes optionnelles (Google AI Pro / Ultra) :** quota renouvelé toutes les 5 heures et accès aux modèles avancés.

### 2. Comparatif des modèles disponibles dans Antigravity CLI
* **Modèles inclus sur l'offre Gratuite :**
  * **`Gemini 4 Hydrogen`** *(modèle principal recommandé)* : conçu pour le développement quotidien, la lecture de documents et les tâches d'agent courantes.
  * **`Gemini 3.8 Flash` / `3.7 Flash` / `3.6 Flash`** *(modèles rapides de repli)* : très rapides et peu gourmands en quota, idéaux si `Hydrogen` est saturé (`Model unavailable`).
* **Modèles réservés aux offres payantes (Google AI Pro / Ultra) :**
  * **`Gemini 4 Neon`** : modèle de pointe rapide pour les tâches complexes interactives.
  * **`Gemini 4 Carbon`** : optimisé pour les travaux longs en arrière-plan (refactorisation massive, audit de sécurité).
  * **`Gemini 4 Argon`** : raisonnement complexe avec moins de tokens générés que `Carbon`.
  * **`Orchestrator`** : mode hybride associant automatiquement `Neon` pour planifier et `Hydrogen` pour exécuter rapidement.
  * **`Claude Sonnet 5.5` / `Claude Opus 5.5`** : modèles partenaires d'Anthropic.
### 3. Équivalence avec l'interface Web de Gemini
Sur l'interface Web de Gemini, le modèle ajuste automatiquement son niveau de réflexion selon la complexité de la demande. Voici comment retrouver un comportement équivalent dans **Antigravity CLI (`agy`)** :

| Usage (Interface Web Gemini) | Équivalent offre Gratuite (`agy`) | Équivalent offre Payante (`agy`) |
|---|---|---|
| Questions rapides, docs, revues simples | **`Gemini 4 Hydrogen`** (`low`) ou **`Gemini 3.8 Flash`** | **`Gemini 4 Neon`** (`low`) |
| Usage polyvalent quotidien (standard Web) | **`Gemini 4 Hydrogen`** (`medium`) | **`Gemini 4 Neon`** (`medium`) |
| Analyse complexe, architecture, débogage | **`Gemini 4 Hydrogen`** (`high`) | **`Gemini 4 Neon`** (`high`) ou **`Carbon`** |

### 4. Procédure d'installation sous Windows et ajout au `PATH`
1. **Installer Antigravity CLI (`agy`)** dans un terminal **PowerShell** :
   `irm https://antigravity.google/cli/install.ps1 | iex`
2. **Enregistrer définitivement le dossier dans le `PATH` Windows (sans doublon) et l'activer immédiatement** (exécuter dans PowerShell) :
    $agyBin = "$env:LOCALAPPDATA\agy\bin"
    $userPath = [System.Environment]::GetEnvironmentVariable("Path", "User")
    if ($userPath -notlike "*$agyBin*") {
        [System.Environment]::SetEnvironmentVariable("Path", "$userPath;$agyBin", "User")
    }
    $env:Path += ";$agyBin"
3. **Vérifier et lancer :** exécuter `agy --version`, puis lancer `agy` à la racine du dépôt (`cd chemin\vers\votre\projet`) pour se connecter via le navigateur avec son compte Google personnel.
   *(Optionnel : importer les anciens réglages de Gemini CLI via `agy plugin import gemini`.)*

### 5. Niveaux de réflexion et astuces pour accélérer Antigravity CLI
* **Ajuster le niveau de réflexion (`low` / `medium` / `high` / `extra` via `/model`) :**
  * *Impact d'un niveau plus bas :* Réduit fortement les tokens de pensée interne, accélère les réponses, limite les erreurs de surcharge (`Model unavailable`) et **économise 2 à 3 fois plus de quota gratuit**.
  * *`low` (rapide / économe) :* lecture de fichiers, rédaction de docs, micro-décisions validées, lancement de tests.
  * *`medium` (équilibré) :* codage standard, corrections de bugs simples et tests unitaires.
  * *`high` / `extra` (raisonnement profond) :* architectures complexes ou débogage multi-fichiers délicat (plus lent et très gourmand en quota).
* **Installer `ripgrep` (`rg`) et recharger le `PATH` :** Sans `rg`, l'agent utilise PowerShell (`Get-ChildItem`) pour chercher dans les fichiers, ce qui ajoute plusieurs secondes par commande. Installer via `winget install BurntSushi.ripgrep.MSVC`, puis fermer et rouvrir PowerShell (ou exécuter `$env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")`) pour que `rg` soit reconnu immédiatement.
* **Cibler les requêtes et répartir les usages :** Utiliser l'interface Web pour concevoir ou rédiger vite en une passe, et réserver `agy` aux modifications multi-fichiers sur disque et à l'exécution automatique des tests.
## Partie B — Gemini CLI (alternative 100 % gratuite via clé API AI Studio)

Si vous préférez conserver l'outil historique `@google/gemini-cli` sans installer la suite Antigravity, il faut obligatoirement utiliser une **clé API Google AI Studio**.

### 1. Prérequis et installation
1. Vérifier Node.js (version 18 ou supérieure) avec `node -v` dans **PowerShell** (sinon installer la version **LTS** depuis **nodejs.org** en cochant l'ajout au `Path`).
2. Installer le paquet globalement : `npm install -g @google/gemini-cli`.

### 2. Configurer la clé API gratuite (sans carte bancaire)
* **Avantages :** Gratuit sans projet Google Cloud, fonctionne sans navigateur.
* **Inconvénients :** Plafond de tokens par minute (TPM) strict sur le niveau gratuit : la lecture automatique de nombreux fichiers volumineux au démarrage peut déclencher une erreur de quota (`429`).
* **Procédure :**
  1. Se rendre sur **aistudio.google.com/apikey** et cliquer sur **Create API key** (ne jamais activer la facturation).
  2. Enregistrer la variable d'environnement utilisateur sous Windows (PowerShell) :
     `[System.Environment]::SetEnvironmentVariable("GEMINI_API_KEY", "VOTRE_CLE_ICI", "User")`
  3. Fermer puis rouvrir le terminal PowerShell, lancer `gemini` (ou taper `/auth`) et sélectionner **Use Gemini API key**.
### 3. Choisir un modèle gratuit et gérer les blocages
1. Lancer `gemini` depuis la racine du dépôt, taper `/model`, choisir un modèle et appuyer sur **Tabulation (`Tab`)** pour le mémoriser (`Remember model for future sessions: true`), puis valider avec **Entrée**.
2. **Modèles accessibles gratuitement (clé API) :**
   * **`gemini-3.5-flash-lite`** *(recommandé au quotidien)* : ultra-rapide, rarement saturé et consomme peu de quota TPM, mais moins pertinent sur les refactorisations complexes.
   * **`gemini-3.8-flash`** *(meilleur raisonnement code)* : très performant sur le code complexe, mais très sollicité (sujet aux erreurs temporaires `503 Service Unavailable`).
   * **`gemini-3-flash-preview`** *(alternatif équilibré)* : bon compromis vitesse/qualité lorsque `3.8-flash` est saturé.
   * **`gemma-4-31b-it`** *(modèle ouvert de secours)* : hébergé sur des serveurs dédiés différents, mais moins fiable pour piloter les outils du CLI.
3. **Diagnostic en cas de blocage (« Thinking... » ou « This is taking a bit longer... ») :** quitter avec `Ctrl+C` et exécuter `gemini -m gemini-3.5-flash-lite -d -p "bonjour" 2> erreur.txt` pour lire le code HTTP exact dans `erreur.txt`.

## Partie C — Exclusions de dossiers (`.agyignore` / `.geminiignore`) et sécurité
1. **Exclure les dossiers internes ou volumineux (`.watch_clipboard`, `.venv`, `__pycache__`, `node_modules`) :**
   - Créer un fichier **`.agyignore`** (pour Antigravity CLI) et/ou **`.geminiignore`** (pour Gemini CLI) à la racine du dépôt contenant la liste de ces dossiers (un par ligne).
   - Cela empêche l'agent de scanner des milliers de fichiers inutiles, accélère les recherches et économise le quota gratuit.
2. **Chargement automatique de `INSTRUCTIONS_IA.md` et règles de sécurité (Gemini CLI) :**
   - Placer `.gemini/settings.json` à la racine du projet avec `"contextFileName": "INSTRUCTIONS_IA.md"` (éviter `tools.core` qui bloque la lecture de fichiers comme `TODO.md`).
   - Configurer les règles de sécurité dans `~/.gemini/policies/securite.toml` (Policy Engine) : bloquer (`decision = "deny"`, `priority = 100`) `commandPrefix = ["rm", "del", "git push"]` et `argsPattern = ".*\\.watch_clipboard.*"`, et autoriser (`decision = "allow"`, `priority = 50`) `commandPrefix = ["pytest", "python", "node", "npm test", "git status", "git diff"]`.

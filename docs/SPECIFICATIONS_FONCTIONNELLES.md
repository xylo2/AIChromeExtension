# Spécifications Fonctionnelles Détaillées — AIChromeExtension (`ChromeAI`, `watch_clipboard`, `export`)

Document unique de référence regroupant l'architecture actuelle, les comportements
implémentés et les spécifications cibles validées (lots 3 et 4).

## 1. Objet, périmètre et architecture modulaire

### 1.1 Objectif général
**AIChromeExtension** est une chaîne d'outillage locale destinée à fluidifier et
sécuriser le développement logiciel assisté par des assistants IA web (**Google AI
Mode** et **DeepSeek**) sans transfert vers un serveur tiers.

### 1.2 Découpage modulaire (actuel et cible)
* **Structure actuelle (`tools`)** : dépôt unifié regroupant `ChromeAI/` (extension
  Chromium Manifest V3) et `watch_clipboard/` (démon Python + serveur HTTP local
  `localhost:18765` + hôte Native Messaging `com.watch_clipboard.host`), s'appuyant sur :
  1. **`TestsRunner`** (`xylo2/TestsRunner`) : exécution des tests, audit et couverture.
  2. **`ProjectExporter`** (`xylo2/ProjectExporter`) : consolidation d'arborescence.

## 2. Sécurité, isolation et protection utilisateur
- **Authentification locale** : jeton aléatoire de 48 caractères hexadécimaux stocké
  dans `chrome.storage.local` et `.native_host/session_token.txt` (`X-Watcher-Token`).
- **Garde-fou anti-traversée de chemin (`_safe_join` / `_is_within_allowed_roots`)** :
  validation systématique via `os.path.realpath` et `os.path.commonpath`.
- **Validation des projets du workspace** : tout chemin extrait du presse-papiers
  doit débuter par un répertoire projet existant sous la racine (sinon `[BLOQUÉ]`).
- **Protection de la saisie & file d'attente (`PromptQueueHelper`)** : blocage des
  envois automatiques pendant la frappe avec pastille **`📥 N message(s) en attente`**.
- **Gestion des fichiers TODO (`todo_api.py`)** : découverte de `TODO.md` et
  `doc(s)/TODO_*.md`, lecture/écriture sécurisée via `GET/POST /todo-file`.
- **Assainissement SVG (`SvgSanitizerHelper`)** : suppression des balises actives
  (`<script>`, `<foreignObject>`, `<use>`, `<set>`) et attributs `on*`, en conservant
  les animations `@keyframes` et SMIL.
- **Bouclier d'interface hôte & dépôt de pièces jointes (`ChatFileAttacher` / `ChatInjector`)** :
  blocage des clics/focus parasites sur **Microphone**, **Ajouter (+)** et **Modifier**,
  fermeture immédiate du menu `+` (`dismissPlusMenu`) après révélation d'un
  `<input type="file">` paresseux, restauration du prompt si une transition SPA vide
  le champ (`restoreClearedPromptIfNeeded`) sans réinjecter un prompt déjà présent
  dans l'historique (`isPromptAlreadyInHistory`), et blocage strict de la soumission
  automatique (`waitAndSubmit`) tant que la pièce jointe `waitForFile` n'est pas
  confirmée dans le compositeur.
## 3. Spécifications du service local `watch_clipboard`

### 3.1 Protocole de balisage, assemblage et protection des fichiers
- **Balises reconnues** : `=== FILE: ... ===`, `=== FILE_PART: ... | k/N ===`
  (`1 <= k <= 50`), `=== DELETE_FILE: ... ===`, `=== END_FILE ===`, `=== COMMIT_MESSAGE ===`.
- **Lecture/écriture native Win32 (`win32_clipboard.py`)** : sous Windows, la scrutation
  du presse-papiers utilise directement l'API Win32 (`OpenClipboard`, `GetClipboardData`,
  `SetClipboardData` en `CF_UNICODETEXT`) sans fenêtre Tkinter afin d'éliminer tout
  blocage ou erreur transitoire de boucle GUI (Tk conservé sur Unix/macOS).
- **Acquittement monotone & transfert HTTP direct (`processed_header_counts`, `3.38`)** :
  compteur monotone par en-tête dans `FileAssembler` exigé par `BlockAckHelper` avant
  toute purge DOM. Cible `3.38` : transmission directe des blocs assemblés via
  `POST /process-clipboard` (sans écriture presse-papiers en secours ; conservation
  des blocs non purgés et alerte explicite en cas d'échec réseau).
- **Rehaussement dynamique de `N` (`part_assembler.py`)** : conservation des
  fragments `.part1..part_old` existants lorsque `new_N > old_N`.
- **Blocage des troncatures (`[TRUNC]`)** : détection avant écriture des ellipses
  de code tronqué, purge du cache partiel et relance si `⚡ Fix ON`.
- **Sauvegarde `.prev`, suppression & verrouillage 🔒** : sauvegarde systématique
  dans `.watch_clipboard/<chemin>.prev` avant écrasement ou `DELETE_FILE`, diff unifié
  (`GET /diff-file-prev`), restauration (`POST /restore-file-prev`) et mise en attente
  `.staged` tant que verrouillé (`POST /toggle-file-lock`).

### 3.2 Validation syntaxique, taille et API HTTP (`localhost:18765`)
- **Syntaxe & taille** : contrôle `.py`, `.json`, `.js` avec purge du cache sur
  erreur ; alerte `[TAILLE]` au-delà de **250 lignes** (code) et **350 lignes** (`.css`).
- **Routes HTTP & cycle de vie (`3.35`, `3.36`, `3.37`, `3.39`, `3.41`)** : authentifiées par `X-Watcher-Token`
  (`/status`, `/workspace-projects`, `/read-file`, `/resolve-requested-files`,
  `/diff-file-prev`, `/restore-file-prev`, `/toggle-file-lock`, `/process-clipboard`,
  `/todo-file`, `/prompt-templates`, `/export-*`, `/git-*`, `/test-runner-args`,
  `/run-tests*`, `/build-package*`, `/shutdown`). L'option `auto_exit_on_browser_close = true`,
  le port Native Messaging persistant (`watch_lifecycle`, délai de grâce `5.0 s`, vérification
  des processus navigateurs Chromium actifs) et le port `gmc-keepalive` entre les content
  scripts et le Service Worker évitent tout arrêt intempestif lors d'une mise en veille du
  worker ou d'une bascule d'onglets, tout en arrêtant automatiquement le watcher à la
  fermeture effective du navigateur. Cible `3.39` : `GET /status` et `POST /process-clipboard`
  strictement agnostiques du projet, projet par onglet via `sessionStorage`.

## 4. Spécifications de `ChromeAI` et `ProjectExporter`
- **Popup, barre flottante & résilience `/status`** : sélecteur de projet par onglet, jauge de
  contexte monotone (`1M` Google AI / `128k` DeepSeek), raccourcis (`Alt+P/S/T`),
  `⚡ Fix ON/OFF`, `🔄 Cycle ON/OFF`, suivi des 10 derniers fichiers et rattachement
  automatique de la barre flottante après re-rendu SPA (`ensureBarAttached`). Le
  service worker applique un délai `/status` de `6500 ms` et tolère **3 échecs
  consécutifs** avant bascule à `Watcher OFF` (sauf `/shutdown` ou démarrage à froid).
- **Cycle automatique (`🔄 Cycle ON/OFF`, `3.14`, `3.15`, `3.18`)** : copie et purge
  avec latence réduite (`180 ms` après fin de streaming), envoie `Continue` dès
  qu'un fichier est en `[ATTENTE]` (même sans prose finale) ou sur question finale
  mentionnant un fichier, répond de manière autonome aux questions sur les fragments
  manquants, lance automatiquement les tests dès que tout est `[OK]`/`[COMPLET]`
  et relance l'IA avec diagnostic jusqu'à **4 plantages consécutifs** (`« aucune
  réponse disponible »`) avant arrêt sur `Cycle OFF`.
- **Détection des fichiers cités (`3.30`, `3.36`, `3.37`) & débordements (`SpillDetector`)** :
  réinjection dynamique de `file_request_detector.js`, sélection du dernier tour
  assistant contenant des candidats de fichiers sur Google AI Mode, ancrage compact
  en pied de bulle (`align-self: flex-start; height: auto`), affichage intégral des
  noms courts, filtrage de `INSTRUCTIONS_IA.md` et des fichiers déjà livrés en blocs
  `FILE`/`FILE_PART`, suppression immédiate avec mémorisation de signature à l'envoi.
- **Workflow Git (`3.31`) & export (`ProjectExporter`, `3.37`)** : nettoyage silencieux
  des URLs et fins de ligne dans `/git-diff`, mise à jour documentaire avant
  `COMMIT_MESSAGE`, cache mémoire (`10 s`) sur `preview_all_modes` (`ProjectExportRunner`),
  découpage automatique des exports volumineux en lots enchaînés (≤ `180k` tokens sur
  Google AI Mode, ≤ `22k` tokens sur DeepSeek, avec fusion d'un dernier reliquat < 15 %)
  et blocage d'envoi si pièce jointe absente.

# Spécifications Fonctionnelles Détaillées — AIChromeExtension (`ChromeAI`, `watch_clipboard`, `export`)

## 1. Objet et périmètre du système

### 1.1 Objectif général
**AIChromeExtension** est une chaîne d'outillage locale destinée à fluidifier et sécuriser le développement logiciel assisté par des assistants IA web (**Google AI Mode** et **DeepSeek**) sans transfert de données vers un serveur tiers autre que la conversation IA ouverte par l'utilisateur.

Le système repose sur trois sous-ensembles complémentaires :
1. **`ChromeAI`** : extension navigateur Chromium (Manifest V3) injectée dans les pages Google et DeepSeek pour structurer les blocs de code générés, piloter l'assemblage local, suivre la consommation de contexte, automatiser les cycles de génération/tests et exécuter les opérations Git.
2. **`watch_clipboard`** : démon local Python qui surveille le presse-papiers système, reconstitue les fichiers complets ou découpés en parties, valide leur syntaxe et leur taille, et expose une API HTTP locale (`127.0.0.1:18765`) ainsi qu'un hôte Native Messaging (`com.watch_clipboard.host`).
3. **`export` (`project_exporter`)** : moteur de consolidation d'arborescence générant des exports texte structurés selon plusieurs niveaux de détail pour alimenter efficacement le contexte de l'IA.

### 1.2 Acteurs et environnement d'exécution
- **Utilisateur (Développeur)** : pilote l'extension depuis le navigateur (popup et barre flottante), valide ou corrige les fichiers assemblés, lance les tests et effectue les commits Git.
- **Assistant IA Web** : produit des blocs de code balisés (`=== FILE: ... ===`, `=== FILE_PART: ... | k/N ===`) ou des messages de commit (`=== COMMIT_MESSAGE ===`) et reçoit les rapports d'erreurs, diffs et exports.
- **Système hôte** : Windows (support Win32 natif pour le presse-papiers, la détection du processus navigateur parent et le registre Native Messaging) et Linux / macOS (POSIX).

---

## 2. Architecture fonctionnelle et communication inter-composants

### 2.1 Flux de données de bout en bout
1. **Démarrage** : depuis la popup de l'extension ou par clic sur la pastille `🔴 Watcher OFF` dans la page web, le Service Worker (`background.js`) génère un jeton de session cryptographique de 48 caractères hexadécimaux et lance `watch_clipboard.py` via Native Messaging (`com.watch_clipboard.host`).
2. **Scrutation et état** : `background.js` interroge `GET /status` toutes les `1500 ms` avec l'en-tête `X-Watcher-Token` et diffuse l'état (`WATCHER_STATE_CHANGED`) à tous les onglets ouverts.
3. **Capture de code** : lorsqu'un bloc de code est copié (manuellement ou via `Cycle ON`), `ClipboardWatcher` lit le presse-papiers, délègue l'analyse et l'écriture à `FileAssembler`, puis restaure immédiatement le contenu antérieur du presse-papiers utilisateur.
4. **Actions locales** : les demandes d'export, de statut/diff/commit/push Git, d'édition des fichiers TODO, de génération de package et d'exécution de tests transitent par le Service Worker vers le serveur HTTP local `StatusServer`.

### 2.2 Sécurité, isolation et protection utilisateur
- **Authentification locale** : chaque session génère un jeton aléatoire stocké dans `chrome.storage.local` et dans `.native_host/session_token.txt`. Toute requête HTTP locale non munie d'un en-tête `X-Watcher-Token` valide (comparaison en temps constant via `hmac.compare_digest`) reçoit `HTTP 401 Unauthorized`.
- **Restauration automatique de jeton** : en cas de rechargement de l'extension, `BgMessageRouter` resynchronise le jeton auprès de l'hôte natif (`action: "get_token"`) sur réception d'un code `401`.
- **Garde-fou anti-traversée de chemin (`_safe_join` / `_is_within_allowed_roots`)** : tout chemin cible, cache partiel, fichier lu, script de tests ou dossier projet est résolu via `os.path.realpath` et vérifié par `os.path.commonpath` pour interdire toute écriture ou lecture hors du workspace autorisé.
- **Validation des projets du workspace** : en mode multi-projets, tout chemin extrait du presse-papiers doit obligatoirement débuter par le nom d'un répertoire projet existant à la racine du workspace (ex. `tools/...`, `AudioTranscriber/...`). Tout chemin orphelin ou inconnu est bloqué (`[BLOQUÉ]`) sans création de répertoire parasite.
- **Protection stricte de la saisie utilisateur et file d'attente** : toute soumission ou modification automatique (`insertPrompt(..., autoSubmit=true)`, `Fix ON`, `Cycle ON`, `auto-Continue`, envoi du lot suivant DeepSeek) est bloquée tant que la zone de saisie du chat contient un brouillon non vide ou vient de recevoir une frappe clavier ; une pastille cliquable **`📥 1 message en attente`** permet d'envoyer dès que le champ est libre, de fusionner avec le brouillon ou d'annuler.
- **Protection et sauvegarde des fichiers TODO** : avant toute réécriture d'un fichier `TODO.md` ou `docs/TODO_*.md`, une sauvegarde `.watch_clipboard/<fichier>.bak` est créée et toute suppression massive non autorisée est bloquée.
- **Assainissement SVG (`SvgSanitizerHelper`)** : tout aperçu SVG dans le navigateur supprime les balises actives (`<script>`, `<foreignObject>`, `<embed>`, `<object>`, `<iframe>`, `<use>`, `<set>`), les gestionnaires `on*`, les imports CSS externes (`@import`, `javascript:`, `expression()`) et les liens externes, tout en autorisant les animations CSS (`@keyframes`) et SMIL (`<animate>`, `<animateTransform>`).
- **Bouclier d'interface hôte (`ChatFileAttacher`)** : lors des interactions avec l'extension ou des soumissions automatiques, les clics/focus parasites sur les boutons natifs **Microphone** et **Ajouter (+)** de Google AI / DeepSeek sont interceptés et bloqués.
## 3. Spécifications du service local `watch_clipboard`

### 3.1 Protocole de balisage reconnu (`ClipboardBlockParser`)
- **Fichier complet** : `=== FILE: chemin/relatif/fichier.ext ===` ; **Fichier découpé** : `=== FILE_PART: chemin/relatif/fichier.ext | k/N ===` (`1 <= k <= 50`) ; **Clôture** : `=== END_FILE ===` ; **Commit** : `=== COMMIT_MESSAGE ===`.

### 3.2 Assemblage multi-parties, sauvegarde `.prev` et verrouillage
1. **Fragments et changement de découpage** : stockage dans `.watch_clipboard/<chemin>.part<k>` et `.meta` ; purge automatique des fragments obsolètes si `N` change.
2. **Détection préventive des troncatures IA (`[TRUNC]`)** : blocage avant écriture sur disque des marqueurs de troncature (`// ... rest of code`, `# ... existing code`, `/* ... */`), purge du cache partiel et relance automatique si `⚡ Fix ON`.
3. **Verrouillage manuel 🔒 avec mise en attente `.staged`** : les fichiers verrouillés (cadenas 🔒 dans `Suivi d'assemblage`, persistés dans `.watch_clipboard/locked.txt`) bloquent l'écriture directe (`[VERROUILLÉ]`) tout en conservant le contenu assemblé dans `.watch_clipboard/<chemin>.staged`, appliqué immédiatement sur disque au clic sur **🔓**.
4. **Sauvegarde `.prev` avant écrasement** : sauvegarde de la version antérieure dans `.watch_clipboard/<chemin>.prev` pour restauration en un clic via **`↩️ Restaurer`**.
5. **Assemblage final (`try_assemble_parts`)** : émission de `[ATTENTE]` tant que des fragments manquent, puis écriture atomique en fins de ligne `LF` et sans espaces traînants.

### 3.3 Validation syntaxique, contrôle de taille, signatures et historique
- **Syntaxe (`SyntaxChecker`)** : contrôle `.py` (`compile`), `.json` (`json.loads`), `.js` (`node --check`) ; sur erreur, purge du cache partiel, événement `[SYNTAXE]` et mémorisation de l'extrait `±5` lignes.
- **Taille et signatures** : écriture non bloquante avec alerte `[TAILLE]` au-delà de **250 lignes** (`.py`, `.js`, `.html` hors tests) et **350 lignes** (`.css`), et badge informatif non bloquant **`[DIFF SIGNATURES]`** en cas de suppression/modification d'API publique.
- **Historique dédupliqué** : conserve le dernier statut des **10 derniers fichiers** traités (`[OK]`, `[COMPLET]`, `[ATTENTE]`, `[SYNTAXE]`, `[TAILLE]`, `[TRUNC]`, `[VERROUILLÉ]`, `[BLOQUÉ]`).

### 3.4 Cycle de vie & API HTTP locale (`StatusServer` — `127.0.0.1:18765`)
- Scrutation presse-papiers sans contention Win32 (`GetClipboardSequenceNumber`), restauration du presse-papiers utilisateur et arrêt automatique à la fermeture du navigateur (`8s` de grâce).
- Routes authentifiées par `X-Watcher-Token` : `/status`, `/workspace-projects`, `/read-file`, `/last-syntax-error`, `/last-path-error`, `/reset-file-event`, `/ignore-file-event`, `/restore-file-prev`, `/toggle-file-lock`, `/todo-file`, `/export-folders`, `/export-preview`, `/export-project`, `/git-status`, `/git-diff`, `/git-commit`, `/git-push`, `/test-runner-args`, `/run-tests(-start|-stop)`, `/test-stream`, `/build-package(-start|-stop)`, `/build-stream`, `/shutdown`.

## 4. Spécifications de l'extension `ChromeAI` & de l'outil `export`
- **Popup & barre flottante** : statut en temps réel, configuration workspace/lanceur de tests, sélection de projet, jauge de contexte monotone (`1M` Google AI / `128k` DeepSeek ; recommande `skeleton` dès `40 %`), `⚡ Fix ON/OFF`, `🔄 Cycle ON/OFF` (armé au 1er bloc copié, arrêt au vert, au 4e KO, à `75 %` ou après `12` tours), `📝 TODO` multi-onglets avec `.bak`, `📦 Exporter le projet`, `🔨 Générer le package`, `🔀 Modifications Git` (joignant `TODO.md` et `docs/TODO_*.md`), `🧪 Lancer les tests` (option `--no-clipboard` affichée cochée et verrouillée obligatoire), `🎯 Relancer les tests KO`, `📊 Couverture de tests`, `Suivi d'assemblage` et `🧹 Purger DOM`.
- **Gestion des blocs & persistance SPA/F5** : repliage des blocs `FILE`/`FILE_PART`/`<svg>`, récupération des débordements (`SpillDetector`), regroupement par tour (`groupTurnBlocks`) et indexation **`(turnIndex, blockSig)`** persistée dans `chrome.storage.local` par **`conversationKey`** (plafond glissant de **30 conversations**, sans effacement au clic sur `🆕 Nouveau chat`).
- **Outil d'export `export` (`ProjectExporter`)** : 4 modes uniquement (`full`, `code`, `tests`, `skeleton` — le mode `modified` est supprimé partout), filtrage par sous-dossiers, inclusion optionnelle des fichiers TODO du projet actif et des contrats frères `../<Projet>/doc(s)/*_interface.md`, et découpage automatique en lots ≤ `22 000` tokens sur DeepSeek.

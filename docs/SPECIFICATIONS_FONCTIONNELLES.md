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
Le parseur reconnait les balises suivantes en première ligne d'un bloc (avec ou sans préfixe commentaire `# ` ou `// `) :
- **Fichier complet** : `=== FILE: chemin/relatif/fichier.ext ===`
- **Fichier découpé en parties** : `=== FILE_PART: chemin/relatif/fichier.ext | k/N ===` (avec `1 <= k <= max_parts`, défaut `50`)
- **Clôture de bloc** : `=== END_FILE ===` (tout texte situé après cette balise dans le presse-papiers est ignoré)
- **Message de commit** : `=== COMMIT_MESSAGE ===`

### 3.2 Assemblage multi-parties, sauvegarde `.prev` et verrouillage
1. **Stockage des fragments (`.watch_clipboard`)** : chaque partie `k/N` est écrite dans `.watch_clipboard/<chemin_relatif>.part<k>`.
2. **Changement de découpage (`_sync_batch_total`)** : un fichier `.meta` mémorise `N`. Si une nouvelle partie arrive avec un total `N'` différent (ex. passage de `4/4` à `1/3`), tous les anciens fragments `.part1..partN` sont purgés avant écriture.
3. **Détection préventive des troncatures IA (`[TRUNC]`)** : avant toute écriture sur disque, `FileAssembler` détecte les marqueurs de troncature IA (`// ... rest of code`, `# ... existing code`, `/* ... */`) ; en cas de détection, l'écriture est bloquée (`[TRUNC]`), le cache partiel purgé et le fichier intégral réclamé lorsque `⚡ Fix ON` est actif.
4. **Verrouillage manuel 🔒 avec mise en attente `.staged`** : les fichiers verrouillés par l'utilisateur (cadenas 🔒 dans `Suivi d'assemblage`, persistés dans `.watch_clipboard/locked.txt`) bloquent l'écriture directe (`[VERROUILLÉ]`) tout en conservant le contenu assemblé dans `.watch_clipboard/<chemin>.staged` ; dès que l'utilisateur clique sur **🔓** pour déverrouiller le fichier, le contenu `.staged` est immédiatement appliqué sur disque sans rien redemander à l'IA.
5. **Sauvegarde `.prev` avant écrasement** : avant toute écriture d'un fichier existant, sa version précédente est sauvegardée dans `.watch_clipboard/<chemin>.prev` afin d'alimenter le bouton **`↩️ Restaurer`** dans `Suivi d'assemblage`.
6. **Assemblage final (`try_assemble_parts`)** :
   - Tant que des parties `1..N` manquent, l'événement `[ATTENTE] <fichier> (k/N, manque [liste])` est enregistré.
   - Dès que les `N` parties sont présentes, elles sont concaténées dans l'ordre `1..N` et écrites de manière atomique vers le fichier cible en fins de ligne `LF` et sans espaces traînants en fin de ligne.
   - Si un fichier complet (`=== FILE: ... ===`) est écrit ultérieurement, ses éventuels fragments résiduels dans `.watch_clipboard` sont supprimés.

### 3.3 Validation syntaxique, contrôle de taille, signatures et historique
- **Contrôle syntaxique automatique (`SyntaxChecker`)** :
  - `.py` : compilation en mémoire via `compile(..., 'exec')`.
  - `.json` : analyse via `json.loads`.
  - `.js` : vérification via `node --check`.
  - En cas d'erreur : purge immédiate de tous les fragments `.part*` et `.meta` du fichier fautif, enregistrement de `[SYNTAXE] <fichier> (ligne L)` et mémorisation de l'extrait contextuel (`±5` lignes autour de l'erreur) pour transmission à l'IA.
- **Contrôle de taille des fichiers sources (écriture non bloquante avec alerte)** :
  - Plafond fixé à **250 lignes** pour le code applicatif (`.py`, `.js`, `.html`, hors fichiers de tests) et **350 lignes** pour les feuilles de style (`.css`).
  - En cas de dépassement lors de l'assemblage, le fichier est écrit sur disque tout en émettant l'événement `[TAILLE] <fichier> (<L> lignes > <seuil>)` (le blocage strict reste réservé à l'audit qualité `TestsRunner`).
- **Détection non bloquante des changements de signatures (`[DIFF SIGNATURES]`)** :
  - Lorsqu'un fichier `.py` ou `.js` existant voit des classes, fonctions ou méthodes publiques supprimées ou modifiées, l'écriture reste autorisée et un simple badge informatif `[DIFF SIGNATURES]` est affiché dans `Suivi d'assemblage`.
- **Historique dédupliqué (`recent_events`)** :
  - Conserve uniquement le dernier statut connu pour chacun des **10 derniers fichiers** traités (`[OK]`, `[COMPLET]`, `[ATTENTE]`, `[SYNTAXE]`, `[TAILLE]`, `[TRUNC]`, `[VERROUILLÉ]`, `[BLOQUÉ]`), affiché en ordre chronologique inversé (plus récent en haut).
  - L'utilisateur peut réinitialiser un fichier (`POST /reset-file-event`), l'ignorer (`POST /ignore-file-event`), le restaurer depuis `.prev` (`↩️ Restaurer`) ou basculer son verrouillage (`🔒 / 🔓`).

### 3.4 Cycle de vie et surveillance du presse-papiers (`ClipboardWatcher`)
- **Scrutation non bloquante et tolérante** : sous Windows, interroge `GetClipboardSequenceNumber()` avant d'ouvrir le presse-papiers afin d'éviter toute contention ; si la séquence change avec un contenu transitoirement vide, relit après `50 ms` avant de figer `_last_seq_num`, protège la boucle contre toute exception transitoire et recrée la fenêtre `tk.Tk()` après 5 erreurs consécutives.
- **Préservation du presse-papiers utilisateur** : tout texte copié ne contenant pas de balise `FILE`/`FILE_PART` est mémorisé comme presse-papiers utilisateur et restauré immédiatement après traitement d'un bloc de code.
- **Arrêt automatique à la fermeture du navigateur** : si `auto_exit_on_browser_close = true` et que le processus navigateur parent (ex. `chrome.exe`, `msedge.exe`) n'est plus actif après un délai de grâce de `8s`, le démon s'arrête proprement.
### 3.5 API HTTP locale (`StatusServer` — `127.0.0.1:18765`)

| Méthode | Route | Description fonctionnelle |
| :--- | :--- | :--- |
| `GET` | `/status`, `/health` | Retourne l'état du service, le PID, le projet actif, les capacités détectées (`has_run_tests_clip`, `has_exporter`, `has_build_package`, `has_git`, `has_todo`), le dernier événement et les indicateurs d'erreur (`has_syntax_error`, `has_path_error`). |
| `GET` | `/workspace-projects` | Liste les sous-dossiers projets présents à la racine du workspace. |
| `GET` | `/read-file?header=...` | Relit le contenu assemblé d'un fichier cible ou d'une partie `.partK` depuis `.watch_clipboard`. |
| `GET` | `/last-syntax-error` | Retourne le détail de la dernière erreur de syntaxe (`file`, `line`, `message`, `snippet`). |
| `GET` | `/last-path-error` | Retourne les en-têtes bloqués et la liste des projets racines autorisés. |
| `POST` | `/reset-file-event` | Réinitialise l'état et purge le cache `.watch_clipboard` d'un fichier donné. |
| `POST` | `/ignore-file-event` | Ajoute un fichier à la liste d'exclusion de session et nettoie son historique. |
| `POST` | `/restore-file-prev` | Restaure la sauvegarde `.watch_clipboard/<chemin>.prev` d'un fichier donné. |
| `POST` | `/toggle-file-lock` | Verrouille (`🔒`) ou déverrouille (`🔓`, avec écriture immédiate du `.staged` éventuel) un fichier. |
| `GET` / `POST` | `/todo-file` | Découvre, lit ou enregistre `TODO.md` et les fichiers `docs/TODO_*.md` du projet actif (avec sauvegarde `.bak`). |
| `GET` | `/export-folders` | Retourne les sous-dossiers exportables et les éléments complémentaires (fichiers TODO du projet et contrats frères `*_interface.md`). |
| `GET` | `/export-preview` | Calcule le nombre de fichiers et de tokens estimés pour les modes d'export. |
| `POST` | `/export-project` | Exécute `ProjectExporter` et retourne l'archive texte consolidée. |
| `GET` | `/git-status` | Retourne la liste des fichiers modifiés / non suivis (`git status --porcelain -uall`). |
| `POST` | `/git-diff` | Génère le diff unifié compact (`git diff -U2`) des fichiers sélectionnés. |
| `POST` | `/git-commit` | Exécute le nettoyage pré-commit (URLs, LF, espaces traînants), `git add` et `git commit`. |
| `POST` | `/git-push` | Exécute `git push -u <remote> <branch>` avec diagnostic d'erreur détaillé. |
| `GET` | `/test-runner-args` | Inspecte via `ast` les options CLI du script de tests actif (et de `tests_runner` s'il y délègue). |
| `POST` | `/run-tests`, `/run-tests-start` | Lance les tests en mode synchrone ou asynchrone (streaming). |
| `GET` | `/test-stream?offset=N` | Retourne les nouvelles lignes de sortie, l'avancement (`completed`/`total`/`current`) et les artefacts générés. |
| `POST` | `/run-tests-stop` | Interrompt immédiatement l'arbre de processus des tests (`taskkill /F /T` ou `SIGKILL`). |
| `POST` | `/build-package`, `/build-package-start` | Lance `tools/build_package.py` en mode synchrone ou streaming. |
| `GET` | `/build-stream?offset=N` | Retourne le flux de sortie en direct de `build_package.py`. |
| `POST` | `/build-package-stop` | Interrompt le processus `build_package.py`. |
| `POST` | `/shutdown` | Arrête proprement le serveur HTTP et le démon `watch_clipboard`. |
## 4. Spécifications de l'extension navigateur `ChromeAI`

### 4.1 Popup de contrôle (`popup.html` / `popup.js`)
- Affiche le statut en temps réel (**ACTIF** / **HORS LIGNE**), le répertoire racine du workspace et le PID du processus.
- Permet de configurer (lorsque le watcher est arrêté) :
  - La racine du workspace (`C:\git` par défaut).
  - Le chemin relatif du lanceur de tests (`tools/run_tests_clip.py` par défaut).
  - Les options CLI supplémentaires de `watch_clipboard.py`.
- Affiche l'équivalent CLI copiable et, si l'hôte Native Messaging n'est pas encore enregistré, la commande PowerShell d'installation (`install_native_host.py <ID_EXTENSION>`).

### 4.2 Barre flottante et boutons rapides du compositeur
La barre flottante (`.gmc-floating-bar`, en bas à droite de la page) s'adapte dynamiquement à l'état du service et aux capacités du projet sélectionné :
- **État hors ligne** : affiche uniquement `🔴 Watcher OFF` (cliquable pour démarrer le service).
- **Rangée 1 — Service, projet, budget & automatisation** :
  - `🟢 Watcher actif` (état du service local).
  - Sélecteur de projet (`.gmc-project-select`) : permet de basculer instantanément entre la racine `.` et les sous-projets détectés (réinitialise l'état des tests, ferme les popins ouvertes et met à jour les capacités).
  - Pastille de budget de contexte (`📊 ~N / Max`) : affiche la consommation estimée ; un clic insère un prompt demandant à l'IA de confirmer la justesse de l'estimation.
  - `⚡ Fix ON/OFF` : active/désactive l'envoi automatique des erreurs de syntaxe et troncatures `[TRUNC]` à l'IA.
  - `🔄 Cycle ON/OFF` (`⏸️ Cycle (1er bloc)` tant qu'aucune copie manuelle n'a été effectuée) : active/désactive le cycle autonome complet.
- **Rangée 2 — Actions projet** :
  - `🆕 Nouveau chat` : ouvre une nouvelle conversation vierge après confirmation.
  - `📝 TODO` : ouvre l'éditeur modal à onglets des fichiers TODO (`TODO.md` et `docs/TODO_*.md`, visible dès qu'au moins un fichier TODO existe dans le projet actif).
  - `📦 Exporter le projet` : ouvre le menu de sélection du périmètre d'export.
  - `🔨 Générer le package` + `📄 Sortie build` : lance `tools/build_package.py` en streaming (visible si le script existe).
  - `🔀 Modifications Git` + `💬 Message de commit` : inspecte `git status` et pilote le workflow diff/commit/push.
- **Rangée 3 — Tests unitaires** :
  - `🧪 Lancer les tests` (raccourci `Alt+T`) : ouvre la fenêtre d'options CLI puis exécute les tests.
  - `🎯 Relancer les tests KO (N)` : apparaît dès qu'au moins un test échoue et relance uniquement les tests en échec.
  - `📋 Sortie tests` : ouvre/masque la console de sortie des tests.
  - `📊 Couverture de tests (XX.X%)` / `✅ Couv. 100.0%` : apparaît uniquement lorsque **100 % des tests réussissent** et permet d'insérer le rapport des lignes non couvertes dans le chat.
- **Rangée 4 — DOM & historique** :
  - Pastille d'état d'assemblage (`✅ [OK]`, `✅ [COMPLET]`, `⏳ [EN ATTENTE]`, `⚠️ [SYNTAXE]`, `⚠️ [TAILLE]`, `⛔ [TRUNC]`, `🔒 [VERROUILLÉ]`, `⛔ [BLOQUÉ]`) : ouvre la popin des 10 derniers fichiers suivis (`Suivi d'assemblage`, avec actions `↩️ Restaurer`, `🔒/🔓`, `Réinitialiser`, `Ignorer`).
  - `🧹 Purger DOM` : purge manuellement tous les blocs de code du DOM et replie les anciens tours de conversation.
- **Groupe rapide près du compositeur (à côté du bouton `+`)** :
  - Pastille de file d'attente **`📥 1 message en attente`** lorsqu'un envoi automatique est différé pendant la saisie utilisateur (permet d'envoyer, fusionner avec le brouillon ou annuler).
  - Action contextuelle prioritaire (`🚨 Corriger syntaxe` ou `💬 Générer commit`), bouton d'envoi du lot suivant (`📤 Lot k/N`) sur DeepSeek, `Oui`, `Continue` (raccourci `Alt+S`) et `🎲 Excuse`.

### 4.3 Gestion des blocs de code et récupération des débordements (`CodeBlockManager` & `SpillDetector`)
1. **Détection et repliage automatique** :
   - Tout `<pre>` contenant une balise `=== FILE: ... ===`, `=== FILE_PART: ... ===` ou un `<svg>` autonome est replié derrière une carte compacte (`.gmc-placeholder`) affichant le chemin cible, son nombre de lignes et un badge d'alerte si le bloc dépasse `75` lignes (jaune) ou présente un débordement hors bloc (rouge).
   - Le bouton natif *Copier* est remplacé dans l'en-tête du bloc par **`📋 Copier & purger`** (qui copie et purge ce bloc et les suivants) et l'icône **Vérifier avec l'IA** (`verifyWithAi`, qui joint le fichier réellement écrit sur disque via `GET /read-file` pour contrôle d'intégrité).
2. **Regroupement par tour (`groupTurnBlocks`)** :
   - Lorsque la réponse d'un même tour contient plusieurs blocs de code, les cartes secondaires sont regroupées visuellement sous la carte de tête avec synthèse des langages (ex. `python et css`), tout en conservant un bouton individuel par ligne et un bouton `📋 Copier le reste & purger (N blocs)` après copie partielle.
3. **Récupération des débordements hors bloc (`SpillDetector`)** :
   - Si l'interface web (Google AI / DeepSeek) tronque prématurément la balise Markdown et affiche la suite du code en paragraphes ou blocs adjacents avant `=== END_FILE ===`, `SpillDetector` collecte les nœuds frères avant et après le `<pre>`, les réintègre dans le code copié et masque les artefacts DOM résiduels.
4. **Purge DOM strictement explicite et repliage des tours anciens (`TurnCompactorHelper`)** :
   - Aucun bloc n'est jamais purgé spontanément lors d'un scan : la purge (`purgeDomOnly`) n'intervient **que** sur action explicite de copie/purge (manuelle ou en mode `Cycle ON`) ou sur clic du bouton **`🧹 Purger DOM`**.
   - Le bouton **`🧹 Purger DOM`** purge tous les blocs actifs et replie les tours de conversation anciens au-delà des 4 derniers tours visibles derrière une pastille cliquable `(Afficher)`.

### 4.4 Suivi monotone de la consommation de contexte (`TokenBudgetManager`)
- **Plafonds par plateforme** : `1 000 000` tokens sur Google AI Mode (`google.*`), `128 000` tokens sur DeepSeek (`deepseek.com`).
- **Estimation cumulative et monotone** : additionne le surcoût système initial (`1 800` tokens), les prompts et pièces jointes envoyés (`promptTokens`), les blocs de réponse purgés dédupliqués (`purgedTokens`), les pièces jointes ajoutées manuellement via `input[type="file"]` et le volume DOM courant.
- **Persistance par conversation (`TokenBudgetStorageHelper`)** : sauvegarde l'état dans `chrome.storage.local` par clé de conversation (`deepseek:<id>`, `conv:<id>`, `path:...` ou `session:...`) et migre automatiquement le volume d'un export effectué juste avant l'ouverture d'un nouveau chat (`gmcPendingExportTokens`, TTL `120 s`).
- **Indicateurs visuels et seuil critique** :
  - **< 40 %** : pastille verte (`📊 ~X / Max tok`) et contour vert du compositeur.
  - **40 % – 69 %** : pastille orange (`🟠 ~X / Max tok (XX%)`), contour orange et recommandation de l'export `skeleton`.
  - **≥ 70 %** : pastille rouge (`🔴 ~X / Max tok (XX%)`), contour rouge, recommandation de l'export `modified` et demande de confirmation avant tout export volumineux.
### 4.5 Cycle automatique autonome (`CycleAutomationHelper`)
Le mode `🔄 Cycle ON` permet d'enchaîner automatiquement les tours de génération, de copie et de tests sous contrôle strict :
1. **Armement explicite** : l'activation de `Cycle ON` place le bouton en état d'attente (`⏸️ Cycle (1er bloc)`). Le cycle ne démarre qu'après la **première copie manuelle** d'un bloc par l'utilisateur (`armedByManualCopy = true`).
2. **Attente de fin de génération (`isAssistantStreaming`)** : tant qu'un bouton *Arrêter* / *Stop* est actif dans le DOM, aucune copie ni envoi n'est déclenché.
3. **Copie et purge des blocs propres** : `650 ms` après stabilisation du DOM, les nouveaux blocs complets sans débordement sont copiés et purgés automatiquement (`copyAndPurgeAll(true)`), et leurs fichiers sont placés en attente de validation syntaxique (`pendingVerifyFiles`).
4. **Analyse des directives de l'IA (`CycleDirectivesHelper`)** :
   - Si la prose finale de l'IA demande `Continue` (pour recevoir la suite d'un découpage), `Continue` est envoyé automatiquement (sauf si l'utilisateur rédige un brouillon, auquel cas le message est mis en file d'attente `📥`).
   - Si la prose demande de lancer les tests et que des fichiers découpés sont encore `[ATTENTE]`, l'extension réclame automatiquement les fragments manquants. Sinon, elle déclenche l'exécution des tests.
5. **Garde-fous d'arrêt automatique (repasse sur `Cycle OFF`)** :
   - **Succès des tests (`Tests OK`)** : arrêt immédiat du cycle dès que la suite complète passe au vert.
   - **4 échecs consécutifs de tests** : arrêt du cycle et envoi d'un message demandant à l'IA de reconsidérer son diagnostic.
   - **Bloc rouge corrompu** : si un bloc avec débordement (`hasSpill`) provoque une erreur `[SYNTAXE]`, arrêt immédiat, purge du cache via `RESET_FILE_EVENT` et demande de régénération en blocs ≤ 65 lignes.
   - **Seuil de sécurité budget (75 %)** : arrêt préventif avec alerte pour ouvrir un nouveau chat avant saturation.
   - **Plafond de 12 tours automatiques** : arrêt de sécurité après 12 interactions autonomes consécutives.

### 4.6 Panneaux flottants et workflows intégrés
- **Panneau Git (`GitPanelManager` & `GitCommitUiHelper`)** :
  - Liste les fichiers modifiés avec cases à cocher et propose **`📤 Diff seul et fermer`** (contexte sans commit) ou **`💬 Diff + Commit et fermer`** (analyse du diff + génération du bloc `=== COMMIT_MESSAGE ===`), en joignant automatiquement le contenu actuel des fichiers `TODO.md` et `docs/TODO_*.md` du projet actif.
  - Sous chaque bloc `=== COMMIT_MESSAGE ===`, injecte **`📋✅ Copier & git commit`** (en préservant strictement la position de scroll), puis après succès affiche **`🚀 git push origin HEAD`** et **`🆕 Nouveau chat & Exporter`**.
- **Panneau Tests & Options CLI (`TestActionsController`, `TestArgsMenuManager`, `TestOutputPanelManager`)** :
  - Découvre dynamiquement les options `argparse` et `sys.argv` du script de tests (cases à cocher, liste cochable pour `--failed-tests`, champs texte mémorisés par script).
  - Affiche la progression en direct (`done/total`), bascule entre **Synthèse** et **Détail**, et expose un bouton **`📄 Voir <fichier>`** pour inspecter ou envoyer à l'IA chaque rapport `--report-file` ou `--coverage-file` généré.
  - En cas d'échec, tronque le rapport à `6 500` caractères et l'insère automatiquement dans le chat (en préservant tout brouillon saisi par l'utilisateur).
- **Éditeur multi-TODO (`TodoPanelManager`)** : permet de naviguer par onglets entre `TODO.md` et tous les fichiers `docs/TODO_*.md` du projet actif dans une popin déplaçable/redimensionnable, d'enregistrer sur disque (`💾 Enregistrer`, avec sauvegarde `.bak`) ou de joindre à la conversation (`→ Envoyer à l'IA` par onglet ou consolidé).
- **Aperçu SVG (`SvgPreviewManager`)** : affiche une infobulle avec damier de transparence au survol des blocs SVG (animés ou statiques) et permet le téléchargement direct en `.svg`.

---

## 5. Spécifications de l'outil d'export `export` (`ProjectExporter`)

### 5.1 Modes d'export disponibles
1. **`modified` (`⚡ Fichiers modifiés Git uniquement`)** : exporte uniquement les fichiers modifiés ou non suivis détectés par `git status --porcelain -uall` dans le projet cible.
2. **`skeleton` (`🦴 Squelette / Signatures`)** : extrait uniquement les imports et signatures de classes/fonctions pour `.py` (via `ast`) et `.js` (via regex), réduisant le volume d'environ 85 %.
3. **`code` (`💻 Code uniquement`)** : exporte les fichiers applicatifs et fichiers racine en excluant les dossiers `tests`, `test`, `__tests__` et fichiers `test_*` / `*.test.js`.
4. **`tests` (`🧪 Tests uniquement`)** : exporte uniquement les suites de tests et les fichiers de configuration racine.
5. **`full` (`📦 Export complet`)** : exporte l'ensemble des fichiers sources et des tests respectant `.gitignore` et `config.ini`.

### 5.2 Filtrage, éléments complémentaires et découpage en lots
- **Filtrage par sous-dossiers (`include_subpaths`)** : permet de restreindre l'export à une sélection de répertoires de premier niveau tout en conservant les fichiers racine essentiels.
- **Éléments complémentaires (`include_extras`)** :
  - **Ensemble des fichiers TODO du projet actif (`TODO.md` + `docs/TODO_*.md`)** (décoché par défaut dans le menu).
  - **Contrats d'interface des projets frères (`../<Projet>/doc(s)/*_interface.md`)** : détectés automatiquement dans les répertoires voisins du workspace et cochés par défaut pour garantir le respect des API inter-projets.
- **Manifeste récapitulatif (`build_manifest`)** : génère en tête de fichier la liste des fichiers inclus avec leur nombre de lignes, leur estimation en tokens, les alertes de taille (`[>75l]`, `[>250l ⚠️]`, `[>350l ⚠️]` pour `.css`) et la liste des fichiers omis.
- **Découpage automatique sur DeepSeek (`ExportChunkSenderManager`)** : lorsque l'extension est utilisée sur `deepseek.com` et que l'export dépasse `22 000` tokens, `splitExportIntoChunks` découpe l'archive aux frontières de fichiers en lots numérotés (`_part1_of_N.txt`) et enchaîne automatiquement l'envoi de chaque lot dès réception de l'accusé `Lot k/N reçu`.

---

## 6. Règles de qualité et critères de qualité transverses
- **Limites structurelles** : maximum **250 lignes** par fichier source applicatif (`.py`, `.js`, `.html`), **350 lignes** pour les feuilles de style (`.css`), et **35 lignes** recommandées (50 max) par fonction/méthode.
- **Licence et documentation** : en-tête `SPDX-License-Identifier: GPL-3.0-or-later`, identifiants en anglais, commentaires/docstrings en français.
- **Validation** : 100 % des suites unitaires Python (`unittest`) et JavaScript (`node --test`) au vert, 0 avertissement (`ResourceWarning`), couverture minimale de **85 %**.

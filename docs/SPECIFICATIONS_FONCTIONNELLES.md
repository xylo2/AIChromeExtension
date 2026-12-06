# Spécifications Fonctionnelles Détaillées — AIChromeExtension (`ChromeAI`, `watch_clipboard`, `export`)

Document unique de référence regroupant l'architecture actuelle, les comportements implémentés et les spécifications cibles validées (lots 3 et 4).

## 1. Objet, périmètre et architecture modulaire

### 1.1 Objectif général
**AIChromeExtension** est une chaîne d'outillage locale destinée à fluidifier et sécuriser le développement logiciel assisté par des assistants IA web (**Google AI Mode** et **DeepSeek**) sans transfert de données vers un serveur tiers autre que la conversation IA ouverte par l'utilisateur.

### 1.2 Découpage modulaire (actuel et cible)
* **Structure actuelle (`tools`)** : dépôt unifié regroupant `ChromeAI/` (extension Chromium Manifest V3), `watch_clipboard/` (démon Python + serveur HTTP local `127.0.0.1:18765` + hôte Native Messaging `com.watch_clipboard.host`) et `export/` (package Python `project_exporter`).
* **Architecture cible validée (Lot 4 — `docs/TODO_4_DECOUPAGE_DEPOTS.md`)** : séparation en 3 dépôts Git autonomes (en plus de `TestsRunner` sur `https://github.com/xylo2/TestsRunner`) :
  1. **`ChromeAI`** (`https://github.com/xylo2/AIChromeExtension` ou dépôt dédié) : extension navigateur Manifest V3.
  2. **`WatchClipboard`** (`https://github.com/xylo2/WatchClipboard`) : service local de surveillance presse-papiers, assemblage, validation et API HTTP/Native Messaging.
  3. **`ProjectExporter`** (`https://github.com/xylo2/ProjectExporter`) : moteur Python autonome de consolidation d'arborescence.
  * Chaque dépôt doit embarquer son `README.md`, son contrat exhaustif `docs/<NOM>_INTERFACE.md` (schémas JSON HTTP, CLI, invariants et URLs explicites des dépôts frères) et passer l'audit qualité (≤ 250 lignes/fichier, ≤ 35 lignes/fonction, 0 warning, ≥ 85 % de couverture).

## 2. Sécurité, isolation et protection utilisateur
- **Authentification locale** : chaque session génère un jeton aléatoire de 48 caractères hexadécimaux stocké dans `chrome.storage.local` et `.native_host/session_token.txt` (`X-Watcher-Token`, comparaison via `hmac.compare_digest`), avec resynchronisation automatique auprès de l'hôte natif (`get_token`) sur code `401`.
- **Garde-fou anti-traversée de chemin (`_safe_join` / `_is_within_allowed_roots`)** : tout chemin cible, cache partiel, fichier lu, script de tests ou dossier projet est résolu via `os.path.realpath` et vérifié par `os.path.commonpath`.
- **Validation des projets du workspace** : en mode multi-projets, tout chemin extrait du presse-papiers doit débuter par un répertoire projet existant à la racine du workspace ; tout chemin orphelin ou inconnu est bloqué (`[BLOQUÉ]`).
- **Protection stricte de la saisie utilisateur et file d'attente (`PromptQueueHelper`)** : toute soumission ou modification automatique est bloquée tant que le champ de saisie contient un brouillon non vide ou vient de recevoir une frappe clavier ; une pastille **`📥 N message(s) en attente`** permet d'envoyer dès que le champ est libre, de fusionner avec le brouillon ou d'annuler (sans persistance des brouillons dans `chrome.storage.local`).
- **Gestion des fichiers TODO (`todo_api.py`)** : découverte de `TODO.md` (insensible à la casse) et `doc(s)/TODO_*.md` (exclus dans `.gitignore`), lecture/écriture sécurisée via `GET/POST /todo-file`.
- **Assainissement SVG (`SvgSanitizerHelper`)** : suppression des balises actives (`<script>`, `<foreignObject>`, `<embed>`, `<object>`, `<iframe>`, `<use>`, `<set>`), des attributs `on*`, des imports CSS externes et des liens externes, tout en autorisant les animations `@keyframes` et SMIL (`<animate>`, `<animateTransform>`).
- **Bouclier d'interface hôte (`ChatFileAttacher`)** : blocage des clics/focus parasites sur les boutons natifs **Microphone**, **Ajouter (+)** et **Modifier (ancien prompt)** lors des interactions automatisées.
## 3. Spécifications du service local `watch_clipboard`

### 3.1 Protocole de balisage, assemblage et protection des fichiers
- **Balises reconnues** : `=== FILE: chemin/relatif/fichier.ext ===`, `=== FILE_PART: chemin/relatif/fichier.ext | k/N ===` (`1 <= k <= 50`), `=== DELETE_FILE: chemin/relatif/fichier.ext ===`, `=== END_FILE ===`, `=== COMMIT_MESSAGE ===`. Tout en-tête malformé émet `[ENTÊTE CASSÉ]` et expose `/last-header-error`.
- **Rehaussement dynamique de `N` et réutilisation des `.partK` (`part_assembler.py`)** : lorsque `new_N > old_N` (`1/3 -> 3/4, 4/4`), `.meta` est mis à jour sans supprimer les `.part1..part_old` existants (purge uniquement si `new_N < old_N`, au démarrage du watcher ou sur reset/erreur syntaxique) ; en cours de conversation, l'IA peut ne renvoyer que les fragments `k/N` modifiés tant que `N` est inchangé.
- **Blocage préventif des troncatures (`[TRUNC]`)** : détection avant écriture des marqueurs de troncature (`// ... rest of code`, `# ... existing code`, `/* ... */`), purge du cache partiel et relance automatique si `⚡ Fix ON`.
- **Sauvegarde avant écrasement (`.prev`) & restauration (`file_protection.py`)** : sauvegarde systématique dans `.watch_clipboard/<chemin>.prev` avant écrasement pour diff unifié coloré (`±2` lignes via `GET /diff-file-prev`) et restauration (`POST /restore-file-prev`) dans `Suivi d'assemblage`.
- **Suppression sécurisée (`=== DELETE_FILE: chemin/relatif ===`)** : sauvegarde le fichier existant dans `.watch_clipboard/<chemin>.prev` avant suppression (restauration possible via `↩️ Restaurer`), respecte le verrouillage manuel 🔒 (émet `[VERROUILLÉ]` sans supprimer si verrouillé), purge le cache partiel et émet `[SUPPRIMÉ]` (`🗑️ [SUPPRIMÉ]` dans la barre flottante).
- **Verrouillage manuel 🔒 (`.staged`)** : verrouillage par fichier persisté dans `.watch_clipboard/locked.txt`, mise en attente `.staged` tant que verrouillé et écriture automatique sur disque au déverrouillage **🔓** via `POST /toggle-file-lock`.

### 3.2 Validation syntaxique, taille et API HTTP (`127.0.0.1:18765`)
- **Syntaxe & taille** : contrôle `.py` (`compile`), `.json` (`json.loads`), `.js` (`node --check`) avec purge du cache partiel sur erreur ; écriture non bloquante avec alerte `[TAILLE]` au-delà de **250 lignes** (code hors tests) et **350 lignes** (`.css`).
- **Routes HTTP actives** : authentification par `X-Watcher-Token` sur `/status`, `/workspace-projects`, `/read-file`, `/diff-file-prev`, `/restore-file-prev`, `/toggle-file-lock`, `/process-clipboard`, `/last-syntax-error`, `/last-path-error`, `/last-header-error`, `/reset-file-event`, `/ignore-file-event`, `/todo-file`, `/export-folders`, `/export-preview`, `/export-project`, `/git-status`, `/git-diff`, `/git-commit`, `/git-push`, `/test-runner-args`, `/run-tests(-start|-stop)`, `/test-stream`, `/build-package(-start|-stop)`, `/build-stream`, `/shutdown`.

## 4. Spécifications de `ChromeAI` et `ProjectExporter`
- **Popup & barre flottante** : configuration du workspace/lanceur, sélecteur de projet, jauge de contexte monotone par conversation (`1M` Google AI / `128k` DeepSeek), raccourcis clavier (`Alt+P` purger, `Alt+S` Continue, `Alt+T` tests), `⚡ Fix ON/OFF`, `🔄 Cycle ON/OFF` (armé à la 1re copie manuelle, plafond 12 tours, 75 % contexte, 4 échecs tests) et suivi d'assemblage des 10 derniers fichiers.
- **Popins & tests** : `Options de tests` (mémorisation du dernier réglage par script, `--no-clipboard` coché et verrouillé obligatoire) et `Sortie tests` (streaming en direct, bascule Synthèse / Détail, aperçu/envoi des artefacts `--report-file` / `--coverage-file` et bouton `🔀 git status et fermer` au vert).
- **Workflow Git & état des blocs** : `Modifications Git` (`Diff seul` / `Diff + Commit`), nettoyage pré-commit (URLs, LF, espaces traînants), `git commit` et `git push origin HEAD` ; mémorisation des blocs purgés par tour de conversation (`WeakMap` dans `TurnBlockGrouperHelper`).
- **Outil d'export `ProjectExporter`** : modes `full`, `code`, `tests`, `skeleton` *(suppression de `modified` planifiée en tâche `3.1`)*, filtrage par sous-dossiers, inclusion optionnelle des fichiers TODO et des contrats frères `../<Projet>/doc(s)/*_interface.md`, et découpage automatique en lots ≤ `22 000` tokens sur DeepSeek.
- **Évolutions cibles planifiées (Lot 3 — `docs/TODO_3_POPINS_ET_WORKFLOW.md`)** :
  - **Ergonomie & popins** : redimensionnement omnidirectionnel par 4 bords et 4 coins sans poignée (`PanelDragHelper`), harmonisation sombre `#0f172a` / `#1e293b` (`Périmètre d'export` et `Options de tests` avec `--fail-on-warnings` coché par défaut), et popin `Sortie tests` avec bandeau pictos/compteurs (**💥/❌/📐/⚠️**), onglets `📋 Résumé` / `📜 Log complet` et bouton `🎯 Contexte minimal` avec tooltip des fichiers ciblés.
  - **Prompts & anti-dérive** : registre `prompt_templates.js` persisté dans `chrome.storage.local` et éditable via la popup, sélecteur compact `⚡ Consignes ▾` près du compositeur (insertion sans envoi), seuil orange de budget abaissé à `35 %`, jauge pondérée de fraîcheur `T6 ⚠️` (`+0.5` tour court / `+1` tour avec code, alerte dès `6` tours) et avertissement dans `Suivi d'assemblage` au-delà de 2 fichiers modifiés par tour.
  - **Workflow Git, raccourcis & qualité** : alerte de cohérence `*_INTERFACE.md` sur changement de signatures publiques, workflow `📘 Diff + Specs + Commit` + pilule `📘 Vérifier diff specs & Commit`, raccourcis `Alt+D` (TODO) / `Alt+G` (Git), compteur `📝 TODO (N)` via `todoOpenCount` dans `/status`, détection des lignes compactées dans `tests_runner` et simplification du flux `🎯 Relancer les tests KO`.

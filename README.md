# Workspace `tools` — `watch_clipboard` & Extension `ChromeAI`

Suite d'outils locaux permettant d'assembler, vérifier, tester et versionner automatiquement le code généré par un assistant IA depuis le presse-papiers ou directement depuis le navigateur.

## Architecture des composants

### 1. Démon Python `watch_clipboard` (`tools/watch_clipboard/`)
- **`watch_clipboard.py` & `clipboard_watcher/watcher.py`** : surveillance non bloquante du presse-papiers (Win32 natif ou Tkinter), restauration du presse-papiers utilisateur et protection contre les erreurs disque (`OSError` / `UnicodeDecodeError`).
- **`clipboard_watcher/assembler.py` & `assembler_paths.py`** : analyse des balises `FILE`, `FILE_PART` et `DELETE_FILE`, validation stricte des chemins sous le workspace (`PathValidator`).
- **`clipboard_watcher/part_assembler.py`** : sauvegarde des fragments `.partN` dans `.watch_clipboard`, lecture tolérante (`errors="replace"`), réinitialisation sur baisse de `N` et assemblage complet.
- **`clipboard_watcher/syntax_checker.py`** : détection des troncatures IA, contrôle syntaxique (`.py`, `.json`, `.js`), contrôle de plafond (`250` lignes) et écriture protégée sur flux fermé (`BrokenPipeError`).
- **`clipboard_watcher/file_protection.py`** : sauvegardes `.prev`, verrouillage manuel (`🔒`) et zone d'attente `.staged`.
- **`clipboard_watcher/daemon_guard.py` & `native_host.py`** : verrou exclusif OS (`watcher_<port>.lock`), rotation des logs et pont Native Messaging Chrome.
- **`clipboard_watcher/status_server.py`** : API HTTP locale (`127.0.0.1:18765`) authentifiée par jeton de session (`status`, `git`, `tests`, `build`, `files`, `todo`).

### 2. Extension Navigateur `ChromeAI` (`tools/ChromeAI/`)
- **Capture & Purge (`block_manager.js`, `spill_detector.js`)** : capture en un clic des blocs `=== FILE ===` et conversion en pièce jointe `.txt` en cas de débordement.
- **Cycle Automatique (`cycle_automation.js`, `cycle_action_runner.js`, `cycle_quota_helper.js`, `cycle_directives.js`)** : enchaînement autonome `Continue`, pause/reprise sur quota horaire, plafond 12 tours, seuil budget 75 % et lancement automatique des tests.
- **Résolution de fichiers cités (`file_request_parser.js`, `file_request_detector.js`)** : détection des fichiers mentionnés par l'IA et dépôt direct en pièce jointe.
- **Git, Tests & Build (`git_panel.js`, `test_actions.js`, `build_package_runner.js`)** : pilotage complet du cycle de développement depuis la barre flottante.

## Exécution des tests et de l'audit qualité
```bash
python tools/watch_clipboard/run_tests_clip.py --no-clipboard

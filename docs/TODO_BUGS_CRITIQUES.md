# TODO — Bugs fonctionnels & qualité code (`ChromeAI` & `watch_clipboard`)

## 1. Gestion multi-TODO (onglets UI), protection utilisateur et récupération DOM
- [ ] **Supporter tous les fichiers TODO thématiques (`TODO.md` + `docs/TODO_*.md`) avec onglets dans la popin `📝 TODO` et exclusion `.gitignore` (`todo_api.py` / `todo_panel.js` / `export_api.py` / `.gitignore`)** :
  - Ajouter `docs/TODO_*.md` (en complément de `TODO.md`) dans `.gitignore` afin qu'aucun fichier TODO thématique ne soit versionné sur Git.
  - Étendre `todo_api.py` et `TodoPanelManager` pour découvrir automatiquement `TODO.md` à la racine ainsi que tous les fichiers `docs/TODO_*.md` (ou `doc/TODO_*.md`) du projet actif, et les afficher sous forme d'**onglets navigables** dans la popin `📝 TODO` (avec sauvegarde sur disque et envoi à l'IA par onglet ou consolidé).
  - Étendre également la popin `📦 Périmètre d'export` pour permettre d'inclure l'ensemble des fichiers TODO du projet actif.
- [ ] **Interdire strictement tout envoi ou altération automatique tant que l'utilisateur rédige un message (`chat_injector.js` / `file_attacher.js` / `cycle_automation.js`)** :
  - Si la zone de saisie du chat contient un brouillon non vide (ou si l'utilisateur vient de saisir au clavier dans les dernières secondes), bloquer toute soumission automatique (`insertPrompt(..., autoSubmit=true)`, `insertTestResults`, `auto-Continue`, `Fix ON`, `Cycle ON`, envoi du lot suivant) et ne jamais vider ni écraser le brouillon en cours.
  - Mettre les transmissions automatiques en attente afin que seul l'utilisateur puisse envoyer un message lorsqu'il est en train d'écrire.
- [ ] **Protéger `TODO.md` et `docs/TODO_*.md` contre tout effacement par mégarde et les inclure lors des envois `git status` / `git diff` (`git_api.py` / `git_panel.js` / `assembler.py` / `INSTRUCTIONS_IA.md`)** :
  - Lors de l'action **Diff seul** ou **Diff + Commit** depuis la popin `Modifications Git`, joindre automatiquement le contenu actuel des fichiers `TODO.md` et `docs/TODO_*.md` du projet actif (bien qu'ignorés par Git dans `.gitignore`) afin que l'IA les relise systématiquement et vérifie qu'aucune tâche n'a été perdue.
  - Ajouter une sauvegarde automatique `.watch_clipboard/<fichier>.bak` avant toute réécriture d'un fichier TODO et bloquer toute suppression massive non autorisée.
- [ ] **Sécuriser la survie de l'état purgé lors d'un re-rendu SPA recréant le nœud de tour (`turn_grouper.js` / `block_manager.js`)** :
  - Indexer `purgedBlocksByTurn` par position ordonnée du tour (`turnIndex` + `blockSig`) plutôt que par référence d'objet DOM (`WeakMap`) afin que la recréation du conteneur de tour par React/Google AI conserve l'état purgé sans jamais purger une nouvelle réponse.

## 2. Bugs CLI, modules cassés & qualité de code
- [ ] **Supprimer ou corriger le module cassé `watch_clipboard/clipboard_watcher/test_session.py`** : importe `clipboard_watcher.process_utils` (inexistant, renommé `test_process_utils.py`), ce qui lève `ModuleNotFoundError` à l'import et fausse la couverture de code.
- [ ] **Corriger la désactivation de `--no-clipboard` dans `Options de tests` (`test_args_menu.js` / `test_runner_api.py`)** : décocher `--no-clipboard` dans la popin est actuellement ignoré car `_build_runner_cmd` réinjecte `--no-clipboard` dès qu'il est absent de `provided_flags`.
- [ ] **Ramener les 3 fonctions > 35 lignes sous le plafond recommandé** : découper `watcher.py::_poll_loop` (37l), `exporter.py::__init__` (39l) et `bg_routes.js::buildRoutes` (46l) à ≤ 35 lignes.
- [ ] **Éliminer le `ResourceWarning: unclosed <socket.socket>` dans les tests Python** : identifier et fermer proprement le socket restant ouvert (ou le serveur HTTP/urllib de test) responsable de l'avertissement `mock.py:453`.

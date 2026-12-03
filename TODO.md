# TODO — Détection des fichiers volumineux & nettoyage barre de conversation

## 1. Contrôle bloquant dans la suite de qualité et de tests (`tools/watch_clipboard/tools/`)
- [x] Créer `tools/watch_clipboard/tools/code_size_checker.py` (module dédié ≤ 250 lignes) :
  - Parcourir les fichiers applicatifs (`.py`, `.js`, `.css`, `.html`) en excluant `tests/`, `__pycache__/`, `.venv/`, `.git/`, `node_modules/`, `.watch_clipboard/`, `.native_host/`.
  - Vérifier que chaque fichier source ne dépasse pas **250 lignes** (`MAX_FILE_LINES = 250`).
  - Vérifier via `ast` (Python) et analyse d'accolades/fonctions (JS) qu'aucune fonction ou méthode ne dépasse **35 lignes** (`MAX_FUNCTION_LINES = 35`).
- [x] Intégrer ce contrôle dans `ClipboardTestRunner.run()` (`tools/watch_clipboard/tools/run_tests_clip.py`) et ajouter `tools/watch_clipboard/tests/test_code_size_checker.py`.

## 2. Alerte immédiate à l'assemblage (`watch_clipboard`) & export (`project_exporter`)
- [x] Dans `FileAssembler._verify_written_syntax()`, enregistrer `[TAILLE] fichier (N lignes > 250)` sans déclencher `has_syntax_error`.
- [x] Mettre à jour `EventHistoryPanelManager` (`tools/ChromeAI/event_history_panel.js`) pour transmettre les alertes `[TAILLE]` à l'IA en 1 clic.
- [x] Ajouter le marqueur `[>250l ⚠️]` dans `ProjectExporter.build_manifest()` (`tools/export/project_exporter/exporter.py`).

## 3. Allègement de la barre rapide du compositeur de conversation (`ChromeAI`)
- [x] Retirer le bouton `💬 Commit` (`els.composerCommitBtn`) de la barre rapide près du champ de saisie (`tools/ChromeAI/floating_bar_ui.js`, `content.js`, `content_events.js`).
- [x] Retirer les actions de lancement de tests (`run_tests`, `rerun_failed` — `🧪 Vérifier tests` / `🎯 Relancer KO`) de l'action guidée dans la barre de conversation (`tools/ChromeAI/composer_ui.js` et `content_events.js`), tout en conservant les boutons dédiés dans la barre flottante principale.
- [x] Mettre à jour les tests unitaires impactés (`extension_automation.test.js`, `extension_budget_guided.test.js`).

## 4. Migration de `tools` vers la librairie externalisée `TestsRunner` (`tests_runner`)
- [ ] Installer le package `TestsRunner` dans l'environnement Python (`pip install -e c:\git\TestsRunner`) et nettoyer le sous-dossier résiduel `tools/TestsRunner/` s'il est dupliqué.
- [ ] Créer `tools/pyproject.toml` avec `[tool.tests-runner]` déclarant `suites = ["watch_clipboard", "export", "ChromeAI"]` et les seuils qualité (`max_file_lines = 250`, `warn_function_lines = 35`, `max_function_lines = 50`).
- [ ] Déléguer `tools/run_all_tests.py` et `tools/watch_clipboard/tools/run_tests_clip.py` à `tests_runner.run_cli` (avec compatibilité d'exécution depuis `tools/` ou `tools/watch_clipboard/`).
- [ ] Remplacer `tools.fix_urls.repair_tools_urls` dans `tools/watch_clipboard/clipboard_watcher/git_api.py` par `tests_runner.repair_project_urls`.
- [ ] Adapter les tests unitaires de `tools/watch_clipboard/tests/` (`test_run_tests_clip.py`, `test_code_size_checker.py`, `test_fix_urls.py`, etc.) et supprimer les modules internes dupliqués (`code_size_checker.py`, `coverage_report.py`, `fix_urls.py`, `suite_executor.py`).

## 5. Montée de version Python (actuellement Python 3.10.11)
- [ ] Vérifier les versions Python disponibles sur la machine (`py -0p` ou installations Python >= 3.12 / 3.13) et la compatibilité des dépendances (`nodeenv` dans `tools` et paquets des projets frères).
- [ ] Tester l'exécution complète de la suite de tests sous la nouvelle version Python, mettre à jour `requires-python` (ex. `>=3.12`) dans les `pyproject.toml`, recréer les `.venv` et réenregistrer l'hôte Native Messaging (`install_native_host.py`).

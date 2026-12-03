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
- [ ] Retirer le bouton `💬 Commit` (`els.composerCommitBtn`) de la barre rapide près du champ de saisie (`tools/ChromeAI/floating_bar_ui.js`, `content.js`, `content_events.js`).
- [ ] Retirer les actions de lancement de tests (`run_tests`, `rerun_failed` — `🧪 Vérifier tests` / `🎯 Relancer KO`) de l'action guidée dans la barre de conversation (`tools/ChromeAI/composer_ui.js` et `content_events.js`), tout en conservant les boutons dédiés dans la barre flottante principale.
- [ ] Mettre à jour les tests unitaires impactés (`extension_automation.test.js`, `extension_budget_guided.test.js`).

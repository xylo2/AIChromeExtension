# Guide des exports recommandés pour la suite (ChromeAI)

## Session 1 — Finaliser la mise au vert E2E (179/179)
- **Type d'export** : Export ciblé (via `📎 Joindre` ou sélection manuelle)
- **Objectif** : Corriger le dernier test E2E en échec (`e2e_ui_and_stop_scenarios.py` scénario 32 : `Le serveur E2E n'a pas reçu /shutdown lors de l'arrêt`).
- **Fichiers à joindre uniquement** :
  - `tools/ChromeAI/popup.js`
  - `tools/ChromeAI/popup_view.js`
  - `tools/ChromeAI/bg_routes.js`
  - `tools/ChromeAI/bg_native_flow.js`
  - `tools/ChromeAI/tests/e2e/e2e_ui_and_stop_scenarios.py`
  - `tools/run_e2e_chromium.py`

## Session 2 — Corriger les 31 erreurs qualité JS (fichiers & fonctions)
- **Type d'export** : **`CODE` (sans tests)** sur le sous-dossier **`ChromeAI`**
- **Objectif** :
  - Décompacter les 3 lignes JS longues (`bg_routes.js:221`, `block_ack_helper.js:191`, `content_events.js:233`).
  - Scinder les fonctions > 50 lignes (`background.js::broadcastStateToTabs` 126l, `file_attacher.js::selectCompatibleFileInput` 174l).
  - Découper les 11 fichiers source > 250 lignes (`spill_detector.js`, `chat_injector.js`, `event_history_panel.js`, `composer_ui.js`, `export_menu.js`, `content_automation.js`, `cycle_directives.js`, `floating_bar_ui.js`, `popup.js`, `block_manager.js`, `file_attacher.js`).

## Session 3 — Corriger les tests JS > 90 lignes
- **Type d'export** : **`TESTS`** sur le sous-dossier **`ChromeAI/tests`**
- **Objectif** :
  - Scinder `extension_grouping.test.js::createDomSandbox` (147l) et les 14 blocs `test(...)` > 90 lignes dans `ChromeAI/tests/*.test.js`.

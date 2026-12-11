# Lot 3 — Ergonomie des popins, tests, workflow Git & jauge T6 (Lot G restant)

- [ ] **3.66 [TESTS D'INTÉGRATION E2E / RECHARGEMENT EXTENSION CHROME — OPTION C VALIDÉE]**
  (`ChromeAI/tests/`, `tools/pyproject.toml`, `TestsRunner`) :
  - *Décision validée (Option C)* :
    1. Harnais d'intégration multi-contextes dans `node --test` exécuté à chaque campagne (chargement réel de `manifest.json` dans l'ordre exact, `WatcherBackgroundService` et `StatusServer` Python réel sur port libre).
    2. Suite E2E Playwright/Chromium réel avec `--load-extension=ChromeAI` exécutable localement ou avant commit sur `ChromeAI/`.
- [ ] **3.49 [BOUTON AFFICHER APRÈS PURGE DOM — OPTION A VALIDÉE : `📄 VOIR DISQUE` EN POPIN]**
  (`ChromeAI/block_controls_ui.js`, `ChromeAI/turn_grouper.js`,
  `ChromeAI/block_manager.js`, `ChromeAI/tests/extension_grouping.test.js`) :
  - *Décision validée (Option A)* :
    1. Remplacer l'action du bouton `Afficher` dès qu'un bloc (individuel ou ligne de groupe) est purgé du DOM par **`📄 Voir disque`**.
    2. Au clic sur `📄 Voir disque`, interroger `READ_SAVED_FILE` (`GET /read-file`) et afficher le contenu réel assemblé sur disque dans une popin mobile déplaçable (`PanelDragHelper`).
- [ ] **3.76 [PERTE DE LA SORTIE DES TESTS LORS DU PREMIER MESSAGE D'UNE CONVERSATION]**
  (`ChromeAI/test_actions.js`, `ChromeAI/test_panel.js`, `ChromeAI/chat_injector.js`) :
  - *Problème* : lorsque les tests échouent et que le résultat KO est envoyé automatiquement comme **premier message** d'une nouvelle conversation (Google AI Mode `/search` -> redirection SPA vers le fil), la redirection efface le rapport ou ferme le panneau `Sortie tests` avant que l'IA ne le reçoive, faisant perdre la sortie des tests.
  - *Attendus* : persister le dernier rapport d'échec dans `chrome.storage.local` (ou réinjecter / rouvrir `📋 Sortie tests` après la redirection initiale) afin de ne jamais perdre la trace complète des tests KO.
- [ ] **3.39 / 3.13 / 3.4–3.12 [ISOLATION ONGLET, CALIBRATION TOKENS & ERGONOMIE POPINS]**
  (`ChromeAI/content.js`, `ChromeAI/token_budget.js`, `ChromeAI/panel_drag_helper.js`) :
  - *Attendus* :
    1. **3.39** : isoler le projet actif par onglet via `sessionStorage` sans écraser les autres onglets ouverts.
    2. **3.13** : affiner la calibration de la jauge de tokens (estimation multi-langages et pièces jointes).
    3. **3.4–3.12** : finitions ergonomiques des popins mobiles (contraste, raccourcis clavier `Échap`, mémorisation géométrie).

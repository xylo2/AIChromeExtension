# Lot 3 — Ergonomie des popins, tests, workflow Git & jauge T6 (Lot G restant)

> **Règle impérative** : avant toute implémentation sur ces évolutions ergonomiques, soumettre **une seule micro-décision à la fois** (options nommées A, B, C… + option recommandée) à validation utilisateur.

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
- [ ] **3.77 [ERGONOMIE BARRE FLOTTANTE — DÉPLACEMENT / REPLI COMPACT]**
  (`ChromeAI/floating_bar_ui.js`, `ChromeAI/styles.css` — *soumettre une micro-décision avant implémentation*) :
  - *Problème* : en position fixe bas-droite (`bottom: 14px; right: 16px`), la barre flottante peut masquer le bouton natif Envoyer/Arrêter du compositeur sur écran réduit.
  - *Pistes* : mode repliable compact (`−` / `+`) et/ou poignée de déplacement avec mémorisation de position.
- [ ] **3.78 [ERGONOMIE POPINS — FERMETURE `ÉCHAP`, CASCADE & DENSITÉ DES LIGNES]**
  (`ChromeAI/panel_drag_helper.js`, `ChromeAI/event_history_panel.js`, `ChromeAI/styles.css` — *soumettre une micro-décision avant implémentation*) :
  - *Problème* : fermeture uniquement à la souris, superposition exacte au centre lors de l'ouverture de plusieurs popins simultanées, et surcharge horizontale des 5 boutons par ligne dans *Suivi d'assemblage*.
  - *Pistes* : raccourci clavier `Échap` sur la popin active, décalage en cascade (`+24px`) et regroupement/compaction des actions secondaires par fichier.
- [ ] **3.79 [ERGONOMIE POPUP EXTENSION — COPIE COMMANDE & SAUVEGARDE AUTO]**
  (`ChromeAI/popup.html`, `ChromeAI/popup.js`, `ChromeAI/popup_view.js` — *soumettre une micro-décision avant implémentation*) :
  - *Problème* : sélection manuelle nécessaire pour copier la commande PowerShell d'installation Native Messaging et perte des champs modifiés si la popup est fermée sans cliquer sur *Enregistrer*.
  - *Pistes* : bouton `📋 Copier` à côté de `installCommandText` et persistance automatique `oninput`/`onchange` des paramètres.
- [ ] **3.39 / 3.13 / 3.4–3.12 [ISOLATION ONGLET & CALIBRATION TOKENS]**
  (`ChromeAI/content.js`, `ChromeAI/token_budget.js`) :
  - *Attendus* : finaliser l'isolation multi-onglets (`3.39`) et affiner la calibration de la jauge de tokens multi-langages (`3.13`).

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
- [ ] **3.86 [RETOUR VISUEL SUR « 🔄 REVALIDER LA DOC » & « 💬 MESSAGE DE COMMIT »]**
  (`ChromeAI/git_panel.js`, `ChromeAI/content_events.js` — *soumettre une micro-décision avant implémentation*) :
  - *Problème* : au clic sur `🔄 Revalider la doc` (dans la barre sous `=== JOURNAL_ENTRY ===`), l'appel `requestCommitMessageWithContext` s'exécute silencieusement en arrière-plan (`GIT_COMMIT_CONTEXT` + dépôt de `git_commit_context.txt` + attente pièce jointe), donnant l'impression qu'il ne se passe rien pendant plusieurs secondes.
  - *Attendus* : désactiver le bouton déclencheur et afficher un retour visuel immédiat (`⏳ Préparation contexte...` puis `✅ Envoyé` ou `❌ Erreur`) tout au long du traitement.
- [ ] **3.87 [OPTIONS CLI & AFFICHAGE STREAMING `run_tests_clip.py` / `TestsRunner`]**
  (`tools/run_tests_clip.py`, `TestsRunner/src/tests_runner/`, `ChromeAI/test_actions.js` — *soumettre une micro-décision avant implémentation*) :
  - *Attendus* :
    1. Ajouter une option CLI **`--python-only`** pour exécuter uniquement les tests Python depuis `run_tests_clip.py` (et la rendre cochable dans la fenêtre d'options de l'extension).
    2. Ajouter une option CLI **`--node-only`** pour exécuter uniquement les tests Node.js depuis `run_tests_clip.py` (et la rendre cochable dans la fenêtre d'options de l'extension).
    3. Afficher la numérotation des tests Python au format **`[index/total]`** (ex. `[87/90] TestStatusServer.test_...` au lieu de `[87] TestStatusServer.test_...`).
    4. Diffuser la sortie des tests Node.js en **streaming temps réel** au fur et à mesure de leur exécution (sans mise en mémoire tampon globale jusqu'à la fin).
    5. Marquer clairement le **début de chaque nouveau test Node.js** dans le flux d'affichage (`[i/N]` ou en-tête explicite) afin d'identifier immédiatement le test en cours.
- [ ] **3.88 [STABILITÉ RÉINJECTION À CHAUD, SYNCHRONISATION PROJET `GIT_COMMIT` & BANNIÈRE ERREUR GIT]**
  (`ChromeAI/content.js`, `ChromeAI/bg_tab_reinjector.js`, `ChromeAI/git_commit_ui.js`, `ChromeAI/git_panel.js` — *soumettre une micro-décision avant implémentation*) :
  - *Attendus* :
    1. Purger systématiquement les anciens écouteurs et intervalles (`AbortController` / `cleanup`) lors de la réinjection à chaud de l'extension afin d'éviter la coexistence de deux instances et le clignotement du bouton `Modifications Git`. Note : il y a aussi clignotement lorsqu'on lance chrome, qu'on installe l'extension, qu'on démarre le watcher, et qu'on bascule sur le projet tools.
    2. Resynchroniser de force le projet actif du sélecteur de l'onglet (`sessionStorage` + `chrome.storage.local`) avant chaque exécution de `GIT_COMMIT` pour ne jamais envoyer l'ancien dossier (`.` au lieu de `tools`).
    3. Afficher le rapport détaillé d'échec `git commit` dans une bannière haute visible en haut de l'écran en plus du bloc contextuel sous le bouton.
- [ ] **3.39 / 3.13 / 3.4–3.12 [ISOLATION ONGLET & CALIBRATION TOKENS]**
  (`ChromeAI/content.js`, `ChromeAI/token_budget.js`) :
  - *Attendus* : finaliser l'isolation multi-onglets (`3.39`) et affiner la calibration de la jauge de tokens multi-langages (`3.13`).

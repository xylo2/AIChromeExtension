# Lot 3 — Ergonomie des popins, tests, workflow Git & jauge T6

- [ ] **3.50 [PROMPT COMMIT EN BLOC DE CODE & PURGE INSTRUCTIONS_IA] Encadrer `=== COMMIT_MESSAGE ===` et alléger `INSTRUCTIONS_IA.md`**
  (`ChromeAI/git_commit_ui.js`, `ChromeAI/prompt_templates.js`,
  `INSTRUCTIONS_IA.md`, `ChromeAI/tests/extension_git_docs_workflow.test.js`) :
  - *Problème* : lors de la génération du message de commit, l'IA peut produire `=== COMMIT_MESSAGE ===` en prose brute (sans bloc de code Markdown), ce qui empêche la détection/capture automatique par la carte de commit ; par ailleurs, `INSTRUCTIONS_IA.md` porte inutilement cette consigne à chaque tour alors qu'elle n'est utile qu'au moment du commit.
  - *Attendus* :
    1. Dans le prompt de génération de message de commit (`git_commit_ui.js` / `prompt_templates.js`), exiger explicitement que le bloc `=== COMMIT_MESSAGE ===` … `=== END_COMMIT_MESSAGE ===` soit encadré dans un **bloc de code Markdown** (` ```text ... ``` `).
    2. Purger les consignes liées au message de commit de `INSTRUCTIONS_IA.md` afin d'alléger le contexte permanent des sessions.
    3. Couvrir ce format par un test unitaire dans `extension_git_docs_workflow.test.js`.
- [ ] **3.49 [BOUTON AFFICHER APRÈS PURGE DOM] Masquer `Afficher` ou ouvrir le fichier disque en popin**
  (`ChromeAI/block_controls_ui.js`, `ChromeAI/turn_grouper.js`,
  `ChromeAI/block_manager.js`, `ChromeAI/tests/extension_grouping.test.js`) :
  - *Problème* : une fois un bloc copié et purgé du DOM (`✅ <fichier> — Contenu copié et purgé`), cliquer sur `Afficher` ne fait plus qu'ouvrir le `<pre>` remplacé par le message de purge, ce qui n'a plus d'utilité.
  - *Micro-décision à trancher avant implémentation* :
    - **Option A (Recommandée)** : remplacer l'action de `Afficher` après purge par **`📄 Voir disque`** (ou lecture via `READ_SAVED_FILE` / `GET /read-file`) ouvrant le contenu réellement enregistré sur disque (ou le fragment `.partK` en cache) dans une popin mobile déplaçable.
    - **Option B** : masquer/supprimer purement et simplement le bouton `Afficher` dès que le bloc ou la ligne de groupe est marqué comme purgé (`isItemPurged(item)`).
- [ ] **3.34 [SUPPRESSION BOUTON COMMIT COMPOSER] Retirer `💬 Générer commit` de la barre de conversation**
  (`ChromeAI/composer_ui.js`, `ChromeAI/composer_buttons.js`, `ChromeAI/content.js`,
  `ChromeAI/content_events.js`, `ChromeAI/floating_bar_ui.js`,
  `ChromeAI/tests/extension_git_docs_workflow.test.js`,
  `ChromeAI/tests/extension_budget_guided.test.js`) :
  - *Problème* : le bouton `💬 Générer commit` dans la barre de conversation fait
    doublon avec `💬 Message de commit` déjà présent dans la barre flottante en
    bas à droite, encombre la ligne du compositeur et pousse `🎲 Excuse` contre
    le bouton micro.
  - *Attendus* :
    1. Supprimer l'action guidée `commit_msg` (`💬 Générer commit`) de
       `ComposerQuickButtonsManager` (`composer_ui.js` / `composer_buttons.js`)
       et conserver uniquement le bouton `💬 Message de commit` dans la barre flottante.
    2. Mettre à jour les tests unitaires associés.
- [ ] **3.6 [DÉTECTION LIGNES COMPACTÉES JS/PY] Détecter le code compressé pendant les tests**
  (`TestsRunner` / `check_code_rules.py`) :
  - *Constat terrain* : plusieurs modules JavaScript (ex. `ChromeAI/floating_bar_ui.js`)
    et Python (`DesktopAppKit/src/desktop_app_kit/widgets.py`) contiennent des
    lignes très longues tassant plusieurs instructions (`;`), des `if/else` inline
    ou des appels sur une seule ligne, rendant la relecture pénible.
  - *Attendus* :
    1. Détecter pendant les tests (Python et JavaScript) toute ligne compactant
       plusieurs instructions (`;`), les blocs `if/for/while` sans retour à la
       ligne ou les lignes dépassant un seuil strict de longueur/densité.
    2. Remonter un avertissement/échec explicite (fichier + numéro de ligne)
       lors de `run_tests_clip.py`.
- [ ] **3.42 [DETECTION FICHIERS CITES] Barre `📎 Joindre` absente après fermeture d'un onglet**
  (`ChromeAI/file_request_detector.js`, `ChromeAI/content.js`,
  `watch_clipboard/clipboard_watcher/file_request_resolver.py`) :
  - *Constat terrain* : après fermeture d'un des deux onglets ouverts,
    l'extension n'a pas proposé le bouton `📎 Joindre N fichier(s)` sur la
    réponse de l'IA listant pourtant les 4 fichiers demandés.
  - *Attendus* :
    1. Vérifier pourquoi `FileRequestDetectorManager.scanLastTurn` n'a pas
       déclenché ou affiché la barre (état `watcherState.running`,
       `lastSignature`, `activeProject` ou résolution côté serveur).
    2. Couvrir ce scénario par un test unitaire dans `extension_file_request.test.js`.
- [ ] **3.40 [CYCLE ON CONTINUER, COPIE & TESTS AUTO] Blocage `Cycle ON` sur Google AI Mode et lots `FILE_PART`**
  (`ChromeAI/cycle_directives.js`, `ChromeAI/cycle_automation.js`,
  `ChromeAI/suite_prompt_detector.js`, `ChromeAI/tests/extension_automation.test.js`) :
  - *Constats terrain (8 cas concrets reproduits)* :
    1. **Lancement prématuré des tests** : sur *« gui_widgets.py et gui_table_helpers.py sont livrés. Répondez Continuer pour recevoir AnonVault/doc_anonymizer/gui_pages_filters.py... »*, `Cycle ON` a démarré les tests au lieu d'envoyer `Continue`.
    2. **Blocage sans envoi de `Continue` (prose impérative)** : sur ce même message, la formule impérative *« Répondez Continuer pour recevoir ... »* sans point d'interrogation n'a pas déclenché `Continue`.
    3. **Dernier bloc d'un lot `FILE_PART` oublié en cours de streaming (Google AI Mode)** : sur 4 blocs (`watcher.py | 1/4` à `4/4`), les blocs `1/4..3/4` ont été copiés/purgés (`✅`), mais le **bloc `4/4` (62 lignes) est resté non copié** (`📋 Copier le reste & purger (1 bloc)`), bloquant `[ATTENTE]` et l'envoi de `Continue`.
    4. **Sélecteurs DOM de prose absents sur Google AI Mode** : `CycleDirectivesHelper.readLastAssistantProse()` n'interroge que `.ds-markdown, .ds-message, model-response, message-content`, ignorant les conteneurs Google AI Mode (`.mZJni`, `.pWvJNd`, `[data-scope-id="turn"]`, `[data-aim-turn]`).
    5. **Zéro bloc copié automatiquement sur un tour suivant (lot avec bloc > 75l)** : avec `🔄 Cycle ON` déjà armé, livraison de 3 blocs (`1/3` 36l, `2/3` 47l, `3/3` `77 lignes — bloc long > 75`) suivis de *« tu peux maintenant relancer les tests... »* : aucun des 3 blocs n'est copié ni purgé.
    6. **Zéro bloc copié automatiquement même sur un lot de 4 blocs courts (< 50l)** : avec `🔄 Cycle ON` déjà armé, livraison de 4 blocs courts (`1/4` 47l, `2/4` 48l, `3/4` 47l, `4/4` 31l) suivis de *« tu peux maintenant relancer les tests... »* : aucun des 4 blocs n'est copié ni purgé (verrou persistant sur Google AI Mode).
    7. **Tests non lancés automatiquement malgré purge complète et invite explicite** : après purge des 4 blocs et prose *« tu peux relancer les tests... »*, `🧪 Lancer les tests` n'est pas déclenché (`readLastAssistantProse()` aveugle sur Google AI Mode et `verifiedCodeFiles` ignorant les `.md`).
    8. **Plantage serveur IA répété (`« Il semble qu'aucune réponse ne soit disponible... »`)** : lors de la livraison multi-blocs (`4/5` et `5/5`), Google AI Mode a planté deux fois de suite (sur `Continue` puis sur *"t'as planté, redonne"*), sans relance automatique par `Cycle ON` faute de sélecteurs Google AI Mode dans `readLastAssistantProse()`.
  - *Question ouverte à trancher ensemble* : valider la règle de priorité et le workflow exact entre la resynchronisation des blocs tardifs d'un même tour, la détection d'une invite de continuation/tests/plantage sur Google AI Mode / DeepSeek et la clôture de lot.
- [ ] **3.39 [PROJET PAR ONGLET] Isolation par onglet & `/status` agnostique du projet**
  (`ChromeAI/content.js`, `ChromeAI/background.js`, `ChromeAI/bg_routes.js`,
  `watch_clipboard/clipboard_watcher/http_routes.py`) :
  - *Problème* : le projet actif stocké globalement dans `chrome.storage.local`
    empêche d'ouvrir deux onglets sur deux projets différents, alors que le projet
    n'est utile que sur les actions ciblées (Export, Git, Tests, TODO, Build).
  - *Attendus* :
    1. Conserver le projet sélectionné par onglet (`sessionStorage` pour survivre
       aux rechargements/redirections SPA sans impacter les autres onglets).
    2. Ne transmettre `project` que sur les actions ciblées (Export, Git, Tests,
       TODO, Build) et rendre `/status` ainsi que l'assemblage strictement
       agnostiques du projet sélectionné.
- [ ] **3.33 [COMPOSER CHEVAUCHEMENT] Éviter le chevauchement pastille / boutons rapides**
  (`ChromeAI/composer_ui.js`, `ChromeAI/styles.css`,
  `ChromeAI/tests/extension_composer_attacher.test.js`) :
  - *Problème* : après envoi ou apparition d'une puce `Canvas ×`, la pastille budget
    chevauche `🎲 Excuse` et le micro/envoi.
  - *Attendus* :
    1. Basculer automatiquement en rangée dédiée `.gmc-composer-below` dès que la
       largeur est contrainte ou qu'une puce native est présente (`flex-wrap: wrap`).
    2. Bannir tout débordement négatif et couvrir par un test unitaire.
- [ ] **3.27 [TESTS CIBLÉS] Bouton d'exécution unitaire depuis le suivi watcher**
  (`ChromeAI/event_history_panel.js`, `ChromeAI/test_actions.js`,
  `watch_clipboard/clipboard_watcher/test_runner_api.py`, `TestsRunner`) :
  - *Besoin* : lorsqu'un fichier assemblé est un fichier de tests (`test_*.py`,
    `*.test.js`, etc.), afficher un bouton `🧪 Tester ce fichier` dans `Suivi
    d'assemblage` pour exécuter uniquement ce module sans `--min-coverage`.
- [ ] **3.20 Notification explicite des pauses volontaires de `Cycle ON`**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/suite_banner.js`,
  `ChromeAI/content_automation.js`) :
  - *Besoin* : afficher la raison et le compte à rebours lors des temporisations
    volontaires de `Cycle ON`, avec bouton d'envoi immédiat ou annulation.
- [ ] **3.21 Bouton `🔗 Voir CI GitHub` après un `git push` réussi**
  (`watch_clipboard/clipboard_watcher/git_api.py`,
  `ChromeAI/git_commit_ui.js`, `ChromeAI/bg_routes.js`) :
  - *Besoin* : retourner `ci_url` (`<repo_url>/actions`) depuis `POST /git-push` et
    afficher `🔗 Voir CI GitHub` dans la barre post-commit.
- [ ] **3.4 Popin `Sortie tests` avec pictos, onglets & contexte minimal**
  (`test_panel.js`, `test_actions.js`, `test_process_utils.py`) :
  bandeau pictos/compteurs (💥/❌/📐/⚠️), onglets `📋 Résumé` / `📜 Log complet`,
  boutons `📄 Voir <fichier>` et export ciblé `🎯 Contexte minimal`.
- [ ] **3.5 Clarifier les options d'export & harmoniser `Options de tests`**
  (`export_menu.js`, `export_prompt_helper.js`, `export_discovery.py`,
  `test_args_menu.js`, `styles.css`) :
  - *Attendus* :
    1. Expliciter l'intersection dossiers × type d'export et griser les modes à `0 fic.`.
    2. N'afficher la case `TODO` que si des fichiers `TODO` sont exclus par `.gitignore`.
    3. Ignorer les dossiers vides dans `list_top_folders`, badge `⭐ Recommandé` et
       cocher `--fail-on-warnings` par défaut.
- [ ] **3.7 Alerte `*_INTERFACE.md` & `📘 Diff + Specs + Commit`**
  (`git_panel.js`, `composer_ui.js`, `assembler.py`) : alerter sur changement de
  signatures publiques sans maj `*_INTERFACE.md` et ajouter `📘 Diff + Specs + Commit`.
- [ ] **3.8 Verrous anti-dérive IA & seuil orange à `35 %`**
  (`token_budget.js`, `event_history_panel.js`, `INSTRUCTIONS_IA.md`) : abaisser le
  seuil orange à `35 %` et alerter au-delà de 2 fichiers modifiés dans un tour.
- [ ] **3.10 Jauge pondérée de fraîcheur `T6 ⚠️`**
  (`token_budget.js`, `composer_ui.js`) : afficher `📊 ~N / Max · T6 ⚠️` (`+0.5` tour
  court, `+1` tour avec code, alerte dès `6` tours).
- [ ] **3.11 Raccourcis `Alt+D`/`Alt+G` & compteur `📝 TODO (N)`**
  (`content_events.js`, `http_routes.py`, `floating_bar_ui.js`) : exposer
  `todoOpenCount` dans `/status` et câbler `Alt+D` / `Alt+G`.
- [ ] **3.12 Simplification de « 🎯 Relancer les tests KO »**
  (`test_actions.js`, `test_args_menu.js`, `test_runner_api.py`, `TestsRunner`) :
  revoir `extractFailedTestNames`, `--failed-tests` et le retrait de `--min-coverage`.
- [ ] **3.13 Calibration de la jauge de tokens**
  (`token_budget.js`, `composer_ui.js`) : compter pièces jointes `drop`/`paste`,
  images vision (`~1,2k` tok) et calibrer le ratio autour de `2.9`.

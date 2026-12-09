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
- [ ] **3.4 – 3.13** : ergonomie des popins, relance KO simplifiée, calibration tokens et raccourcis clavier.

# Lot 3 — Ergonomie des popins, tests, workflow Git & jauge T6

- [ ] **3.54 [DOUBLE PIÈCE JOINTE AU PREMIER DÉPÔT] Éviter l'insertion en double de la première pièce jointe**
  (`ChromeAI/file_attacher.js`, `ChromeAI/tests/extension_composer_attacher.test.js`) :
  - *Constat terrain (2026-12-09)* : lors du **tout premier** dépôt de fichier via l'extension dans une conversation, deux puces de pièce jointe identiques apparaissent dans le compositeur (obligeant à en retirer une manuellement), alors que les dépôts suivants n'en insèrent qu'une seule.
  - *Cause identifiée* : au premier dépôt, l'`input[type="file"]` n'existe pas encore dans le DOM ; `attachFileDirect` déclenche à la fois le repli différé (`revealLazyFileInput` après clic sur `+`) et/ou le `drop`/`paste` de secours, qui aboutissent tous les deux dès que le champ fichier paresseux est monté.
  - *Attendus* :
    1. Poser un verrou d'attachement unique par opération (`attachId` / vérification `isAttachmentReady(inputEl, filename)` avant toute seconde injection différée) afin qu'un même fichier ne soit jamais déposé deux fois.
    2. Couvrir ce scénario par un test unitaire dans `extension_composer_attacher.test.js`.
- [ ] **3.53 [CYCLE ON — SPAM « CONTINUE » SANS RAISON] Verrouiller un seul « Continue » par tour de réponse assistant**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/cycle_directives.js`,
  `ChromeAI/tests/extension_cycle_google_ai.test.js`) :
  - *Constat terrain (2026-12-09)* : `Cycle ON` a envoyé plusieurs `Continue` consécutifs sans raison valable (notamment après une interruption/relance ou lors de re-scans DOM successifs sur un même tour, ainsi que suite à la mention de `Continue` dans le bloc `<FollowUp>` ou les balises `FILE_PART`).
  - *Attendus* :
    1. Enregistrer l'index/empreinte du dernier tour assistant traité (`handledTurnIndex`) et interdire tout nouvel envoi de `Continue` tant que le nombre de tours assistant dans le DOM n'a pas strictement augmenté.
    2. Ignorer les anciens `[ATTENTE]` d'un fichier dès lors que l'assistant a commencé à livrer un autre fichier ou après un arrêt/redémarrage manuel de `Cycle ON`.
    3. Couvrir ce comportement par un test unitaire dans `extension_cycle_google_ai.test.js`.
- [ ] **3.52 [CYCLE ON — COMPTEUR DE TOURS PRÉMATURÉ À 12] Éviter les incréments multiples de `autoTurnsCount` sur un même tour**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/content_automation.js`,
  `ChromeAI/tests/extension_cycle_google_ai.test.js`) :
  - *Constat terrain (2026-12-09)* : `Cycle ON` a déclenché `⏸️ Plafond de 12 tours automatiques atteint` après seulement **3 tours réels** dans la conversation.
  - *Attendus* :
    1. Garantir qu'un tour réel de conversation ne consomme au maximum **1 seul crédit** sur le plafond de 12 tours et que toute intervention manuelle ou réactivation remet le compteur à zéro.
    2. Couvrir ce comportement par un test unitaire dans `extension_cycle_google_ai.test.js`.
- [ ] **3.51 [CYCLE ON — BLOQUER TESTS SI LIVRAISON PARTIELLE ANNONCÉE] Envoyer `Continue` au lieu des tests lorsque l'IA annonce la suite des fichiers**
  (`ChromeAI/cycle_directives.js`, `ChromeAI/cycle_automation.js`,
  `ChromeAI/tests/extension_cycle_google_ai.test.js`,
  `ChromeAI/tests/extension_automation.test.js`) :
  - *Constat terrain (capture 2026-12-09)* : lorsque l'assistant découpe une livraison multi-fichiers et numérote temporairement `1/2` et `2/2` tout en concluant sa prose par une proposition explicite de livrer la suite (« Si tu veux, je peux te livrer immédiatement la suite des fichiers (`...`) puis les tests unitaires »), `watch_clipboard` passe le premier fichier à `[OK]` et `Cycle ON` déclenche prématurément `Lancer les tests` sur un dépôt à moitié modifié au lieu d'envoyer `Continue`.
  - *Attendus* :
    1. Dans `CycleDirectivesHelper.detectDirective`, prioriser `continue` sur `tests` dès que la prose finale de l'assistant annonce qu'il reste des fichiers, parties ou tests à livrer (ex. « livrer la suite », « suite des fichiers », « partie suivante », « puis les tests unitaires »), même si les événements watcher actuels sont tous `[OK]`.
    2. Couvrir ce scénario par un test unitaire dans `extension_cycle_google_ai.test.js`.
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
- [ ] **3.13 [CALIBRATION JAUGE TOKENS] Corriger le delta sous-estimé (~67.5k affichés vs ~160k réels)**
  (`ChromeAI/token_budget.js`, `ChromeAI/composer_ui.js`, `ChromeAI/file_attacher.js`) :
  - *Relevé terrain (session 2026-12-09, 17 tours)* : pastille affichant **`~67.5k / 1M tok`** pour un contexte réel estimé à **`~160k` tokens** (delta de **`-92.5k` tokens**, soit un ratio réel `~2.37x` supérieur à l'affichage).
  - *Causes identifiées* :
    1. Pièces jointes déposées/collées (`drop`/`paste`, notamment l'export initial `~100.8k` tokens et les diffs Git) partiellement manquées ou non enregistrées lors d'un rechargement/navigation SPA.
    2. Images/captures d'écran envoyées dans le compositeur (`~1.2k` tokens vision par image) ignorées par `trackManualAttachments`.
    3. Ratio `CHARS_PER_TOKEN` trop optimiste pour le code/JSON/diffs (calibrer autour de `2.8 – 3.0` car./token au lieu de `4`).
- [ ] **3.4 – 3.12** : ergonomie des popins, relance KO simplifiée, alerte `*_INTERFACE.md` et raccourcis clavier.

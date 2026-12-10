# Lot 3 — Ergonomie des popins, tests, workflow Git & jauge T6

- [ ] **3.73 [SEUIL PRÉVENTIF `210` LIGNES & VÉRIFICATION MÉTHODE COMPTAGE]**
  (`watch_clipboard/clipboard_watcher/syntax_checker.py`, `TestsRunner`,
  `ChromeAI/event_history_panel.js`, `watch_clipboard/tests/test_syntax_checker.py`) :
  - *Décision validée (Option A)* :
    1. Déclencher un avertissement préventif doux dès **`210` lignes** tout en conservant le blocage strict à **`250` lignes**.
    2. Dans tout message d'avertissement (`>= 210` lignes) ou de rejet (`> 250` lignes) destiné à l'IA, lui demander explicitement de vérifier sa méthode de comptage sur ce fichier (compter chaque saut de ligne ou utiliser un outil Python plutôt qu'une estimation de mémoire).
- [ ] **3.72 [JOURNAL TRANSACTIONNEL IDEMPOTENT DANS WORKFLOW GIT]**
  (`watch_clipboard/clipboard_watcher/journal_api.py`, `ChromeAI/git_panel.js`,
  `ChromeAI/git_commit_ui.js`, `ChromeAI/prompts/git_verify.md`) :
  - *Besoin & workflow validé* :
    1. L'IA n'émet plus tout `JOURNAL_REORIENTATIONS_IA.md`, mais uniquement un bloc court de session (`=== JOURNAL_ENTRY ===` … `=== END_JOURNAL ===`).
    2. L'extension affiche un bouton **`📊 Insérer dans le journal`** (`POST /journal-entry`) qui insère ou remplace de façon idempotente la ligne et la section identifiées par l'horodatage de début de session, calcule automatiquement la durée réelle de session et recalcule la ligne **`Cumul`**.
    3. Intégrer l'étape dans le workflow `Diff -> Docs & Commit` : mise à jour doc + insertion journal -> bouton **`🔄 Revalider la doc`** -> si KO correction (doc et/ou journal), si OK demande du **`=== COMMIT_MESSAGE ===`**.
- [ ] **3.71 [BOUTON « ARRÊTER » SANS EFFET DANS LA POPUP]**
  (`ChromeAI/popup.js`, `ChromeAI/background.js`,
  `watch_clipboard/clipboard_watcher/http_routes_post.py`, `ChromeAI/tests/extension_popup_folders.test.js`) :
  - *Constat terrain (2026-12-10)* : le clic sur `Arrêter` dans la popup de l'extension ne stoppe pas le processus `watch_clipboard` ; diagnostiquer et corriger l'arrêt propre du démon et couvrir par test unitaire.
- [ ] **3.70 [REDÉMARRAGE INTEMPESTIF DU WATCHER LORS D'UNE COPIE]**
  (`watch_clipboard/clipboard_watcher/watcher.py`, `watch_clipboard/clipboard_watcher/native_host.py`,
  `ChromeAI/background.js`, `ChromeAI/block_ack_helper.js`) :
  - *Constat terrain (2026-12-10)* : lors d'une copie de blocs `FILE_PART`, le watcher local s'est éteint puis rallumé spontanément ; diagnostiquer la cause (crash Win32 clipboard / exception non capturée / faux positif `_should_exit_with_browser` ou reconnexion Native Messaging) et couvrir par test unitaire.
- [ ] **3.69 [EXTENSION KO — BARRE `📎 JOINDRE` ABSENTE SUR FICHIERS CITÉS]**
  (`ChromeAI/file_request_detector.js`, `ChromeAI/content.js`,
  `ChromeAI/tests/extension_file_request.test.js`) :
  - *Constat terrain (2026-12-10)* : après commit et rechargement de l'extension, la barre `📎 Joindre N fichier(s)` n'apparaît plus dans le tour assistant lorsque l'IA liste des fichiers à transmettre en puces (`*`/`-`) ; diagnostiquer et corriger `FileRequestDetectorManager` / `content.js` et couvrir par test unitaire.
- [ ] **3.68 [NE PLUS PURGER LES PARTIES DÉJÀ REÇUES SUR `1/N` (`part_assembler.py`)]**
  (`watch_clipboard/clipboard_watcher/part_assembler.py`,
  `watch_clipboard/tests/test_part_batch_reset.py`, `docs/SPECIFICATIONS_FONCTIONNELLES.md`) :
  - *Constat terrain (2026-12-10)* : la purge automatique de tous les `.partK` existants dès réception de `part_num == 1` (`1/N`) à `total_parts` inchangé provoque une perte de fragments lorsqu'une partie est renvoyée ou reçue hors séquence (obligeant à redonner inutilement `2..N`).
  - *Attendus* : supprimer la purge sur `part_num == 1` à `N` constant ; ne purger que les fragments excédentaires (`K > N`) lorsque `N` diminue, et mettre à jour `SPECIFICATIONS_FONCTIONNELLES.md` ainsi que les tests unitaires.
- [ ] **3.67 [BLOQUER LANCEMENT TESTS SI FICHIERS EN `[ATTENTE]`]**
  (`ChromeAI/test_actions.js`, `ChromeAI/floating_bar_ui.js`,
  `ChromeAI/cycle_automation.js`, `ChromeAI/tests/extension_test_args_menu.test.js`) :
  - *Constat terrain (2026-12-10)* : il reste possible de déclencher `🧪 Lancer les tests` alors que des fichiers sont encore en cours d'assemblage (`[ATTENTE]` dans le watcher), ce qui lance les tests sur un état disque incomplet.
  - *Attendus* : désactiver et bloquer tout lancement de tests (manuel ou automatique `Cycle ON`) tant qu'au moins un fichier est en statut `[ATTENTE]` dans l'état du watcher, en affichant un message explicite listant le(s) fichier(s) incomplets.
- [ ] **3.66 [TESTS D'INTÉGRATION E2E / RECHARGEMENT EXTENSION CHROME — OPTION C VALIDÉE]**
  (`ChromeAI/tests/`, `tools/pyproject.toml`, `TestsRunner`) :
  - *Décision validée (Option C)* :
    1. Harnais d'intégration multi-contextes dans `node --test` exécuté à chaque campagne (chargement réel de `manifest.json` dans l'ordre exact, `WatcherBackgroundService` et `StatusServer` Python réel sur port libre).
    2. Suite E2E Playwright/Chromium réel avec `--load-extension=ChromeAI` exécutable localement ou avant commit sur `ChromeAI/`.
- [ ] **3.63 [RELANCE TESTS KO — GESTION TESTS NODE.JS & OPTIONS CLI]**
  (`ChromeAI/test_actions.js`, `ChromeAI/test_args_menu.js`, `TestsRunner`) :
  - *Constat terrain (2026-12-10)* : lors d'un échec de tests Node.js (`ChromeAI/tests/*.test.js`), `--failed-tests` pré-coche les titres descriptifs complets des tests JS (`✖ ...`) alors que `TestsRunner` / `node --test` ne peut pas relancer ces tests JS via `--failed-tests` (et conserve des options comme `--coverage-file coverage.txt` issues d'un lancement précédent).
  - *Attendus* :
    1. Distinguer les échecs Python (`unittest`) des échecs Node.js (`node --test`) ou transmettre un filtre `--test-name-pattern` / chemin de fichier `.test.js` compatible avec `TestsRunner`.
    2. Éviter d'afficher `--failed-tests` avec des libellés inexploitables ou d'hériter d'un `--coverage-file` parasite lors d'une relance ciblée KO.
- [ ] **3.59 [CYCLE ON — LIMITE DE QUOTA HORAIRE IA (OPTION A VALIDÉE : REPRISE HH:MM + DÉLAI 2s)]**
  (`ChromeAI/cycle_directives.js`, `ChromeAI/cycle_automation.js`,
  `ChromeAI/suite_banner.js`, `ChromeAI/tests/extension_cycle_google_ai.test.js`) :
  - *Constat terrain (2026-12-09)* : l'interface Google AI Mode affiche un blocage de quota horaire (*« Profitez d'un accès étendu au Mode IA — Votre limite d'utilisation sera réinitialisée à HH:MM CET »* / *« You've reached the request limit for AI responses right now »*).
  - *Décision validée (Option A)* :
    1. Détecter le message de limite horaire et extraire l'heure de réinitialisation annoncée (`HH:MM`, avec marge de sécurité de `+15 s`).
    2. Programmer une reprise automatique à l'heure annoncée (avec compte à rebours visible et bouton d'annulation) et appliquer une temporisation minimale de `2 s` entre deux envois automatiques consécutifs de `Cycle ON`.
- [ ] **3.58 [PROMPT DÉPASSEMENT 250 LIGNES — DEMANDER LA CAUSE]**
  (`ChromeAI/event_history_panel.js`, `ChromeAI/tests/extension_event_history.test.js`) :
  - *Attendus* : lorsqu'un prompt est envoyé à l'IA pour un fichier dépassant `250` lignes (`[TAILLE]`), inclure explicitement la question : *« Pourquoi as-tu envoyé un fichier à XX lignes alors que le maximum autorisé est 250 lignes ? »*.
- [ ] **3.57 [RELANCER TESTS KO — CAS ÉCHEC COUVERTURE]**
  (`ChromeAI/test_actions.js`, `ChromeAI/tests/extension_test_args_menu.test.js`) :
  - *Attendus* : lorsque les tests échouent uniquement sur un seuil de couverture (`coverage`), adapter ou remplacer le bouton `🎯 Relancer les tests KO (1)` inexploitable afin de permettre d'ouvrir la couverture ou de relancer la campagne complète.
- [ ] **3.56 [CYCLE ON — QUESTION PERTINENCE TESTS AU VERT]**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/tests/extension_cycle_google_ai.test.js`) :
  - *Attendus* : lorsque les tests automatiques déclenchés par `Cycle ON` passent au vert (`Tests OK`), envoyer automatiquement à l'IA un prompt du type *« Les tests sont OK. Les tests sont-ils pertinents ? »* avant de repasser `Cycle OFF`.
- [ ] **3.55 [CYCLE ON — CONSIGNE CONTINUE AU 1ER TOUR]**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/cycle_directives.js`,
  `ChromeAI/tests/extension_cycle_google_ai.test.js`) :
  - *Attendus* : lors du **tout premier** envoi `Continue` déclenché automatiquement par `Cycle ON` dans une session, accompagner `Continue` d'une consigne demandant à l'IA d'inviter systématiquement à un `Continue` lorsqu'il lui reste d'autres fichiers ou parties à livrer.
- [ ] **3.54 [DOUBLE PIÈCE JOINTE AU PREMIER DÉPÔT] Éviter l'insertion en double de la première pièce jointe**
  (`ChromeAI/file_attacher.js`, `ChromeAI/tests/extension_composer_attacher.test.js`) :
  - *Constat terrain (2026-12-09)* : lors du **tout premier** dépôt de fichier via l'extension dans une conversation, deux puces de pièce jointe identiques apparaissent dans le compositeur.
  - *Attendus* : poser un verrou d'attachement unique par opération (`attachId` / vérification `isAttachmentReady`) afin qu'un même fichier ne soit jamais déposé deux fois, et couvrir par test unitaire.
- [ ] **3.50 [PROMPT COMMIT EN BLOC DE CODE & PURGE INSTRUCTIONS_IA] Encadrer COMMIT_MESSAGE et alléger INSTRUCTIONS_IA**
  (`ChromeAI/git_commit_ui.js`, `ChromeAI/prompt_templates.js`,
  `INSTRUCTIONS_IA.md`, `ChromeAI/tests/extension_git_docs_workflow.test.js`) :
  - *Attendus* : exiger explicitement que le bloc de commit soit encadré dans un bloc de code Markdown (` ```text ... ``` `) dans le prompt de commit et purger les consignes de commit de `INSTRUCTIONS_IA.md`.
- [ ] **3.49 [BOUTON AFFICHER APRÈS PURGE DOM] Masquer Afficher ou ouvrir le fichier disque en popin**
  (`ChromeAI/block_controls_ui.js`, `ChromeAI/turn_grouper.js`,
  `ChromeAI/block_manager.js`, `ChromeAI/tests/extension_grouping.test.js`) :
  - *Micro-décision à trancher avant implémentation* :
    - **Option A (Recommandée)** : remplacer l'action de `Afficher` après purge par **`📄 Voir disque`** (lecture via `READ_SAVED_FILE` / `GET /read-file`) dans une popin mobile déplaçable.
    - **Option B** : masquer/supprimer purement et simplement le bouton `Afficher` dès que le bloc ou la ligne de groupe est marqué comme purgé.
- [ ] **3.6 [DÉTECTION LIGNES COMPACTÉES JS/PY] Détecter le code compressé pendant les tests**
  (`TestsRunner` / `check_code_rules.py`) :
  - *Attendus* : détecter pendant les tests (Python et JavaScript) toute ligne compactant plusieurs instructions (`;`), les blocs `if/for/while` sans retour à la ligne ou les lignes dépassant un seuil strict de longueur/densité.
- [ ] **3.42 / 3.43 / 3.46 / 3.48 [DETECTION FICHIERS CITES]** (`ChromeAI/file_request_detector.js`, `ChromeAI/content.js`, `watch_clipboard/clipboard_watcher/file_request_resolver.py`) : fiabiliser la barre `📎 Joindre N fichier(s)` après fermeture d'onglet, sur puces rondes (`•`), paires (`a.py et b.py`), formulations variées/répétées et exclure les fichiers déjà livrés dans le même message.
- [ ] **3.44 [CHEMIN FICHIER BOUTON TODO]** (`ChromeAI/todo_panel.js`) : préfixer explicitement `<projet>/<chemin_relatif>` dans le message joint depuis `📝 TODO`.
- [ ] **3.39 / 3.27 / 3.25 / 3.20 / 3.21 / 3.13 / 3.4–3.12** : projet isolé par onglet (`sessionStorage`), bouton `🧪 Tester ce fichier`, périmètre exact `git commit`, notification pause `Cycle ON`, bouton `🔗 Voir CI GitHub`, calibration jauge tokens + pièces jointes et ergonomie des popins.

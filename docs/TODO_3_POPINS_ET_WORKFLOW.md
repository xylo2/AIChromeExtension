# Lot 3 — Ergonomie des popins, tests, workflow Git & jauge T6

- [ ] **3.75 [ACCÉLÉRER `git diff` GROUPÉ DANS `git_api.py`]**
  (`watch_clipboard/clipboard_watcher/git_api.py`, `watch_clipboard/tests/test_assembler_and_git_compact.py`) :
  - *Attendus* : remplacer la boucle `git ls-files --others` fichier par fichier dans `diff_selected` par un seul appel groupé sur `diffable`.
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
- [ ] **3.66 [TESTS D'INTÉGRATION E2E / RECHARGEMENT EXTENSION CHROME — OPTION C VALIDÉE]**
  (`ChromeAI/tests/`, `tools/pyproject.toml`, `TestsRunner`) :
  - *Décision validée (Option C)* :
    1. Harnais d'intégration multi-contextes dans `node --test` exécuté à chaque campagne (chargement réel de `manifest.json` dans l'ordre exact, `WatcherBackgroundService` et `StatusServer` Python réel sur port libre).
    2. Suite E2E Playwright/Chromium réel avec `--load-extension=ChromeAI` exécutable localement ou avant commit sur `ChromeAI/`.
- [ ] **3.63 [RELANCE TESTS KO — GESTION TESTS NODE.JS & OPTIONS CLI]**
  (`ChromeAI/test_actions.js`, `ChromeAI/test_args_menu.js`, `TestsRunner`) :
  - *Attendus* : distinguer les échecs Python (`unittest`) des échecs Node.js (`node --test`) ou transmettre un filtre `--test-name-pattern` / chemin `.test.js` compatible avec `TestsRunner`, et éviter d'hériter d'un `--coverage-file` parasite lors d'une relance ciblée KO.
- [ ] **3.59 [CYCLE ON — LIMITE DE QUOTA HORAIRE IA (OPTION A VALIDÉE : REPRISE HH:MM + DÉLAI 2s)]**
  (`ChromeAI/cycle_directives.js`, `ChromeAI/cycle_automation.js`,
  `ChromeAI/suite_banner.js`, `ChromeAI/tests/extension_cycle_google_ai.test.js`) :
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

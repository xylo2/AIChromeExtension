# Lot 3 — Ergonomie des popins, tests, workflow Git & jauge T6

- [ ] **3.62 [PURGE CACHE `.watch_clipboard` SUR RÉCEPTION `1/N` À `N` CONSTANT]**
  (`watch_clipboard/clipboard_watcher/part_assembler.py`, `watch_clipboard/tests/test_part_batch_reset.py`) :
  - *Constat terrain (2026-12-10)* : lorsqu'un fichier est renvoyé en `1/N` avec le **même `N`** qu'une livraison précédente (`old_sig == new_sig`), `_should_purge_previous_parts` retourne `False` et conserve les anciens `.part2..partN`, déclenchant immédiatement un faux `[COMPLET]` dès la réception de `1/N` avec des fragments périmés.
  - *Attendus* : purger systématiquement les anciens `.partK` dès qu'une partie `1/N` (`part_num == 1`) est reçue (tout en préservant les parties déjà reçues lors de la réémission d'une partie isolée `k > 1`), et couvrir par test unitaire.
- [ ] **3.60 [BOUTON `📎 Joindre` SANS EFFET PUIS DISPARU]**
  (`ChromeAI/file_request_detector.js`, `ChromeAI/file_attacher.js`,
  `ChromeAI/tests/extension_file_request.test.js`) :
  - *Constat terrain (2026-12-10)* : au clic sur `📎 Joindre N fichier(s)` généré par `FileRequestDetectorManager`, aucun fichier n'a été déposé dans le compositeur et au tour suivant le bouton avait disparu.
  - *Attendus* :
    1. Vérifier pourquoi `attachResolvedBundle` / `dropFileVerified` n'a pas déposé le fichier ni affiché de message d'erreur/repli presse-papiers visible.
    2. Vérifier pourquoi `scanLastTurn` a perdu ou supprimé la barre au tour suivant (`lastSignature` / `suppressedSignature` / re-rendu DOM Google AI Mode) et couvrir par test unitaire.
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
- [ ] **3.34 [SUPPRESSION BOUTON COMMIT COMPOSER] Retirer `💬 Générer commit` de la barre de conversation**
  (`ChromeAI/composer_ui.js`, `ChromeAI/composer_buttons.js`, `ChromeAI/content.js`,
  `ChromeAI/content_events.js`, `ChromeAI/floating_bar_ui.js`,
  `ChromeAI/tests/extension_git_docs_workflow.test.js`,
  `ChromeAI/tests/extension_budget_guided.test.js`) :
  - *Attendus* : supprimer l'action guidée `commit_msg` de `ComposerQuickButtonsManager` et conserver uniquement `💬 Message de commit` dans la barre flottante.
- [ ] **3.6 [DÉTECTION LIGNES COMPACTÉES JS/PY] Détecter le code compressé pendant les tests**
  (`TestsRunner` / `check_code_rules.py`) :
  - *Attendus* : détecter pendant les tests (Python et JavaScript) toute ligne compactant plusieurs instructions (`;`), les blocs `if/for/while` sans retour à la ligne ou les lignes dépassant un seuil strict de longueur/densité.
- [ ] **3.42 [DETECTION FICHIERS CITES] Barre `📎 Joindre` absente après fermeture d'un onglet**
  (`ChromeAI/file_request_detector.js`, `ChromeAI/content.js`,
  `watch_clipboard/clipboard_watcher/file_request_resolver.py`) :
  - *Attendus* : vérifier pourquoi `FileRequestDetectorManager.scanLastTurn` n'a pas déclenché la barre après fermeture d'un onglet et couvrir par test unitaire.
- [ ] **3.39 [PROJET PAR ONGLET] Isolation par onglet & `/status` agnostique du projet**
  (`ChromeAI/content.js`, `ChromeAI/background.js`, `ChromeAI/bg_routes.js`,
  `watch_clipboard/clipboard_watcher/http_routes.py`) :
  - *Attendus* : conserver le projet sélectionné par onglet (`sessionStorage`) et rendre `/status` ainsi que l'assemblage strictement agnostiques du projet sélectionné.
- [ ] **3.33 [COMPOSER CHEVAUCHEMENT] Éviter le chevauchement pastille / boutons rapides**
  (`ChromeAI/composer_ui.js`, `ChromeAI/styles.css`,
  `ChromeAI/tests/extension_composer_attacher.test.js`) :
  - *Attendus* : basculer automatiquement en rangée dédiée `.gmc-composer-below` dès que la largeur est contrainte ou qu'une puce native est présente (`flex-wrap: wrap`).
- [ ] **3.27 [TESTS CIBLÉS] Bouton d'exécution unitaire depuis le suivi watcher**
  (`ChromeAI/event_history_panel.js`, `ChromeAI/test_actions.js`,
  `watch_clipboard/clipboard_watcher/test_runner_api.py`, `TestsRunner`) :
  - *Besoin* : lorsqu'un fichier assemblé est un fichier de tests (`test_*.py`, `*.test.js`, etc.), afficher un bouton `🧪 Tester ce fichier` dans `Suivi d'assemblage` pour exécuter uniquement ce module sans `--min-coverage`.
- [ ] **3.20 Notification explicite des pauses volontaires de `Cycle ON`**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/suite_banner.js`,
  `ChromeAI/content_automation.js`) :
  - *Besoin* : afficher la raison et le compte à rebours lors des temporisations volontaires de `Cycle ON`, avec bouton d'envoi immédiat ou annulation.
- [ ] **3.21 Bouton `🔗 Voir CI GitHub` après un `git push` réussi**
  (`watch_clipboard/clipboard_watcher/git_api.py`,
  `ChromeAI/git_commit_ui.js`, `ChromeAI/bg_routes.js`) :
  - *Besoin* : retourner `ci_url` (`<repo_url>/actions`) depuis `POST /git-push` et afficher `🔗 Voir CI GitHub` dans la barre post-commit.
- [ ] **3.13 [CALIBRATION JAUGE TOKENS] Corriger le delta sous-estimé (~67.5k affichés vs ~160k réels)**
  (`ChromeAI/token_budget.js`, `ChromeAI/composer_ui.js`, `ChromeAI/file_attacher.js`) :
  - *Attendus* : prendre en compte les pièces jointes déposées/collées et images vision, et calibrer `CHARS_PER_TOKEN` autour de `2.8 – 3.0` car./token.
- [ ] **3.4 – 3.12** : ergonomie des popins, relance KO simplifiée, alerte `*_INTERFACE.md` et raccourcis clavier.

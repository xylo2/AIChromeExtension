# Lot 3 — Ergonomie des popins, tests, workflow Git & jauge T6

- [ ] **3.68 [NE PLUS PURGER LES PARTIES DÉJÀ REÇUES SUR `1/N` (`part_assembler.py`)]**
  (`watch_clipboard/clipboard_watcher/part_assembler.py`,
  `watch_clipboard/tests/test_part_assembler.py`, `docs/SPECIFICATIONS_FONCTIONNELLES.md`) :
  - *Constat terrain (2026-12-10)* : la purge automatique de tous les `.partK` existants dès réception de `part_num == 1` (`1/N`) à `total_parts` inchangé provoque une perte de fragments lorsqu'une partie est renvoyée ou reçue hors séquence (obligeant à redonner inutilement `2..N`).
  - *Attendus* : supprimer la purge sur `part_num == 1` à `N` constant ; ne purger que les fragments excédentaires (`K > N`) lorsque `N` diminue, et mettre à jour `SPECIFICATIONS_FONCTIONNELLES.md` ainsi que les tests unitaires.
- [ ] **3.67 [BLOQUER LANCEMENT TESTS SI FICHIERS EN `[ATTENTE]`]**
  (`ChromeAI/test_actions.js`, `ChromeAI/floating_bar_ui.js`,
  `ChromeAI/cycle_automation.js`, `ChromeAI/tests/extension_test_args_menu.test.js`) :
  - *Constat terrain (2026-12-10)* : il reste possible de déclencher `🧪 Lancer les tests` alors que des fichiers sont encore en cours d'assemblage (`[ATTENTE]` dans le watcher), ce qui lance les tests sur un état disque incomplet.
  - *Attendus* : désactiver et bloquer tout lancement de tests (manuel ou automatique `Cycle ON`) tant qu'au moins un fichier est en statut `[ATTENTE]` dans l'état du watcher, en affichant un message explicite listant le(s) fichier(s) incomplets.
- [ ] **3.66 [TESTS D'INTÉGRATION E2E / RECHARGEMENT EXTENSION CHROME]**
  (`ChromeAI/tests/`, `tools/pyproject.toml`, `TestsRunner`) :
  - *Constat terrain (2026-12-10)* : régulièrement en fin de session, tous les tests unitaires passent au vert (`Tests OK`), mais après commit et rechargement de l'extension dans le navigateur, l'extension se révèle cassée en conditions réelles (Service Worker, communication `content.js` <-> `background.js`, `chrome.storage` / invalidation de contexte, cycle de vie `bfcache`, gestion du presse-papiers et Native Messaging).
  - *Conclusion & attendus* : les tests unitaires isolés à base de mocks trop permissifs sont insuffisants pour détecter les régressions d'intégration de l'extension. Mettre en place une suite de tests d'intégration réalistes (ex. chargement réel de `ChromeAI/` dans Chromium via Playwright/Puppeteer ou harnais multi-contextes exécutant l'ensemble des scripts dans l'ordre exact de `manifest.json`) exécutable avant commit.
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
- [ ] **3.42 [DETECTION FICHIERS CITES] Barre `📎 Joindre` absente après fermeture d'un onglet**
  (`ChromeAI/file_request_detector.js`, `ChromeAI/content.js`,
  `watch_clipboard/clipboard_watcher/file_request_resolver.py`) :
  - *Attendus* : vérifier pourquoi `FileRequestDetectorManager.scanLastTurn` n'a pas déclenché la barre après fermeture d'un onglet et couvrir par test unitaire.
- [ ] **3.39 [PROJET PAR ONGLET] Isolation par onglet & `/status` agnostique du projet**
  (`ChromeAI/content.js`, `ChromeAI/background.js`, `ChromeAI/bg_routes.js`,
  `watch_clipboard/clipboard_watcher/http_routes.py`) :
  - *Attendus* : conserver le projet sélectionné par onglet (`sessionStorage`) et rendre `/status` ainsi que l'assemblage strictement agnostiques du projet sélectionné.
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

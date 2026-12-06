# Lot 3 — Ergonomie des popins, tests, workflow Git & jauge T6

- [ ] **3.27 [TESTS CIBLÉS] Bouton d'exécution unitaire d'un fichier de tests depuis le suivi du watcher**
  (`ChromeAI/event_history_panel.js`, `ChromeAI/test_actions.js`,
  `watch_clipboard/clipboard_watcher/test_runner_api.py`, `TestsRunner`) :
  - *Besoin* : dans le suivi/statut du watcher (`Suivi d'assemblage`), lorsqu'un fichier assemblé est un fichier de tests (ex. `test_*.py`, `*_test.py`, `*.test.js`, `*.spec.js`), afficher un bouton dédié (ex. `🧪 Tester ce fichier`) permettant d'exécuter **uniquement** ce fichier de tests (sans lancer toute la suite ni le contrôle de couverture globale).
  - *Attendus* :
    1. Détecter les chemins de fichiers de tests dans `event_history_panel.js` et afficher un bouton d'action rapide à côté du fichier dans `Suivi d'assemblage`.
    2. Transmettre ce fichier cible à `POST /run-tests` (`test_actions.js` -> `test_runner_api.py`) pour n'exécuter que les tests de ce module (sans `--min-coverage`).
- [ ] **3.26 [COPIE BLOC] Fiabiliser le clic unique de copie d'un bloc (zéro « bourrinage »)**
  (`ChromeAI/block_ack_helper.js`, `ChromeAI/block_controls_ui.js`,
  `ChromeAI/block_manager.js`, `ChromeAI/turn_grouper.js`) :
  - *Problème* : il faut parfois cliquer à répétition sur l'icône de copie d'un bloc individuel pour qu'il soit effectivement pris en compte et purgé.
  - *Causes probables & attendus* :
    1. **Capture immédiate du payload au `pointerdown`/`click` + anti-double-clic** : figer immédiatement le code extrait (`extractSingleItemCode`) au déclenchement du clic avant tout re-rendu DOM du `<pre>` pendant le streaming, et ignorer les clics concurrents tant que `awaitingWatcherAck` est actif.
    2. **Envoi rapide vers `/process-clipboard` (`PROCESS_CLIPBOARD_DIRECT`)** : ne plus attendre 800 ms avant le repli HTTP direct ; déclencher `PROCESS_CLIPBOARD_DIRECT` dès que le presse-papiers échoue ou après un court délai (≤ 300 ms) si `REFRESH_STATUS` n'a pas encore incrémenté `processed_header_counts`, et mettre à jour le libellé de la ligne de groupe (`rowLbl`) dès l'acquittement.
    3. **Stabilité des boutons dans les cartes groupées** : empêcher `renderGroupMembersList` (`MutationObserver` toutes les 300 ms) de recréer/détacher le bouton `m._groupPurgeBtn` ou `item.placeholderPurgeBtn` pendant le clic.
- [ ] **3.25 [GIT WORKFLOW] Sécuriser le périmètre exact du `git commit` (interdire `git add -A` involontaire)**
  (`ChromeAI/git_panel.js`, `ChromeAI/bg_routes.js`,
  `watch_clipboard/clipboard_watcher/git_api.py`,
  `watch_clipboard/clipboard_watcher/http_routes_post.py`) :
  - *Problème* : lors d'un diff partiel (fichiers cochés dans `Modifications Git`), si `savedGitSelectedFiles` est vide/désynchronisé ou si `project` n'est pas propagé, `GitOperations._execute_commit` bascule silencieusement sur `git add -A` sur tout le dépôt au lieu de commiter uniquement les fichiers validés.
  - *Attendus* :
    1. Supprimer le repli silencieux `git add -A` sans chemin dans `GitOperations._execute_commit` : exiger une liste explicite de fichiers validés (ou au minimum restreindre au sous-projet actif après confirmation), et retourner une erreur explicite si aucun fichier cible n'est fourni.
    2. Persister la sélection par projet (`savedGitSelectedFilesByProject`) dans `git_panel.js`, l'afficher dans le bouton/confirmation de commit (`📋✅ Commit (N fichier(s))`) et refuser le commit si la sélection est vide ou a divergé.
- [ ] **3.24 [WATCHER CLI & SUIVI] Zéro erreur silencieuse, horodatage & logs explicites**
  (`watch_clipboard/clipboard_watcher/assembler.py`,
  `watch_clipboard/clipboard_watcher/part_assembler.py`,
  `watch_clipboard/clipboard_watcher/watcher.py`,
  `ChromeAI/event_history_panel.js`) :
  - *Besoin* : ne plus dépendre uniquement de l'extension navigateur pour signaler les anomalies (lorsque l'extension est cassée, le watcher est lancé manuellement dans une console PowerShell), rendre les logs d'assemblage explicites et horodater chaque entrée dans `Suivi d'assemblage` pour vérifier immédiatement qu'une nouvelle modification d'un même fichier a bien été prise en compte.
  - *Attendus* :
    1. Afficher systématiquement un diagnostic explicite (via `SyntaxChecker._safe_print(..., flush=True)`) pour tout événement bloquant ou anormal : `[BLOQUÉ]`, `[ENTÊTE CASSÉ]`, `[TRUNC]`, `[VERROUILLÉ]`, `[SUPPRIMÉ]`, `[RESTAURÉ]` et erreur de syntaxe/taille.
    2. Dans `ClipboardWatcher._handle_clipboard_text`, afficher un message explicite sur la console lorsque `has_file_tags(current)` est vrai mais que `process_text(current) == 0` au lieu de rester silencieux.
    3. Préciser le numéro de la partie qui vient d'être reçue lors de l'assemblage final (`[COMPLET] ... (partie 4/4 reçue -> 4/4)`) ainsi que la liste des blocs traités dans `--> Bloc(s) traité(s)`.
    4. Horodater (`HH:MM:SS`) chaque ligne d'événement dans `push_history_event` et l'afficher dans la popin `Suivi d'assemblage` (`event_history_panel.js`).
- [ ] **3.22 Récupération des débordements hors carte `<pre>` imbriquée (Google AI Mode)**
  (`ChromeAI/spill_detector.js`, `ChromeAI/block_controls_ui.js`) :
  - *Cause* : lorsque Google AI Mode coupe une carte code longue (`.aiModeUiCodeBlock__Container`), le `<pre>` est encapsulé à plus de 3 niveaux de profondeur ou dans un conteneur frère des `<p>` débordés (`proc = self._run(...)`), empêchant `findEdgeSibling` et `scanDirection` de rattacher les lignes suivantes avant un `=== END_FILE ===` tronqué.
  - *Pistes* : élargir la remontée de `findCodeBlockWrapper` (jusqu'à 6 niveaux sans franchir la frontière du tour ni englober de prose sœur) et autoriser la récupération de paragraphes de code contigus même lorsque `=== END_FILE ===` a été omis/tronqué en fin de carte.
- [ ] **3.18 Réponse autonome de `Cycle ON` aux demandes de renvoi**
  (`ChromeAI/cycle_directives.js`, `ChromeAI/cycle_automation.js`) :
  - Détecter les questions fermées demandant s'il faut renvoyer des parties (`veux-tu que je renvoie`, `dois-je renvoyer`, `k/N`) et croiser avec `watcherState.recentEvents` :
    - Si `[OK]` ou `[COMPLET]` : répondre que le fichier est déjà complet sur disque et passer à la suite.
    - Si `[ATTENTE]` : réclamer uniquement les parties manquantes.
    - Si `[SYNTAXE]` ou `[TRUNC]` : exiger la réémission intégrale.
- [ ] **3.19 Récupération et réparation JS des débordements Markdown**
  (`ChromeAI/spill_detector.js`, `ChromeAI/block_controls_ui.js`,
  `ChromeAI/turn_grouper.js`) :
  - *Cause* : Google AI ferme parfois prématurément la carte `<pre>` d'un fichier `.md` (même déclaré en bloc `text`) et rend la suite en HTML (`<ol>`, `<ul>`, `<p>`) jusqu'à `=== END_FILE ===`, voire jusqu'en fin de tour lorsque `=== END_FILE ===` a été tronqué/avalé.
  - *Pistes* : détecter `=== END_FILE ===` même fusionné en fin d'un `<p>`/`<li>`, absorber les nœuds HTML intermédiaires convertis via `extractMarkdownText`, réintégrer dans `<pre>` et rattacher toute liste `<ol>`/`<ul>` ou paragraphe de continuation suivant immédiatement un bloc `.md` (même sans `=== END_FILE ===` explicite lorsque la cible est un `.md`).
- [ ] **3.20 Notification explicite des pauses volontaires de `Cycle ON`**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/suite_banner.js`,
  `ChromeAI/content_automation.js`) :
  - *Besoin* : lorsque `Cycle ON` temporise volontairement (délai anti-spam / anti-blocage IA avant l'envoi automatique de `Continue` ou du prompt suivant, attente de fin de streaming ou temporisation inter-tours), afficher clairement à l'utilisateur la raison et le compte à rebours restant (sur la bannière flottante ou le bouton `🔄 Cycle ON` avec bouton d'envoi immédiat / annulation).
- [ ] **3.21 Bouton `🔗 Voir CI GitHub` après un `git push` réussi**
  (`watch_clipboard/clipboard_watcher/git_api.py`,
  `ChromeAI/git_commit_ui.js`, `ChromeAI/bg_routes.js`) :
  - *Besoin* : après `✅ Push origin OK`, afficher un bouton dans la barre d'action du bloc `COMMIT_MESSAGE` ouvrant un nouvel onglet sur la page Actions/CI du dépôt distant (`<url_repo>/actions`).
  - *Pistes* : dans `GitOperations._execute_push`, extraire l'URL du remote (`git remote get-url <remote>`), la normaliser en HTTPS (conversion SSH `git@host:user/repo.git` -> `https://host/user/repo` et retrait `.git`), retourner `ci_url` (`<repo_url>/actions`) dans la réponse JSON de `POST /git-push`, puis créer le bouton dans `GitCommitUiHelper.createPushButton` (`window.open(res.ci_url, "_blank", "noopener")`).
- [ ] **3.16 [CI] Finir l'agnostisme racine & tests CI Windows GitHub**
  (`export_api.py`, `prompt_templates_api.py`, `background.js`,
  `.github/workflows/ci.yml`) :
  - *Fait* : `project_resolver.py` et `native_host.py` détectent déjà la racine autonome quel que soit son nom (`tools`, `AIChromeExtension`, `Pouetpouet`).
  - *Reste* : supprimer les derniers chemins codés en dur sur `tools` dans `export_api.py`, `prompt_templates_api.py` et `background.js`, et stabiliser `.github/workflows/ci.yml` (`PYTHONPATH` + `--verbose`).
- [ ] **3.4 Popin `Sortie tests` avec pictos, onglets & contexte minimal**
  (`test_panel.js`, `test_actions.js`, `test_process_utils.py`) :
  bandeau pictos/compteurs (💥/❌/📐/⚠️), onglets `📋 Résumé` / `📜 Log complet`, boutons `📄 Voir <fichier>` et export ciblé `🎯 Contexte minimal` avec tooltip des fichiers envoyés.
- [ ] **3.5 Clarifier les options d'export & harmoniser `Options de tests`**
  (`export_menu.js`, `export_prompt_helper.js`, `export_discovery.py`,
  `test_args_menu.js`, `styles.css`) :
  - *Problème* : la combinaison entre les dossiers cochés (`ChromeAI`, `tests`, `watch_clipboard`...) et les boutons de périmètre (`Code uniquement`, `Tests uniquement`, `Squelette`, `Complet`) est ambiguë. De plus, lorsque `TODO.md` / `docs/TODO_*.md` ne sont **pas** dans `.gitignore`, ils sont déjà exportés par défaut, rendant la case `TODO` décochée trompeuse. Enfin, un dossier supprimé (`export`) peut subsister localement s'il reste vide.
  - *Attendus* :
    1. Expliciter la règle de filtrage dans la popin (`Filtre dossiers (appliqué en intersection avec le type ci-dessous)`), afficher un sous-titre clair sous chaque mode (ex. `Tests uniquement : fichiers de tests situés dans les dossiers cochés`) et désactiver (`0 fic.`) un mode lorsque l'intersection est vide.
    2. N'afficher l'option/case `TODO` (`export_discovery.py` / `ProjectExporter`) **que** pour les fichiers `TODO` effectivement exclus par `.gitignore` (si aucun fichier `TODO` n'est gitignoré, ne pas afficher cette case puisqu'ils sont inclus d'office dans l'export).
    3. Ignorer les dossiers vides dans `list_top_folders` (`export_discovery.py`), aligner les compteurs à droite, afficher le badge `⭐ Recommandé` et cocher `--fail-on-warnings` par défaut dans `Options de tests`.
- [ ] **3.6 Détection des lignes compactées/minifiées**
  (`tests_runner` / `check_code_rules.py`) : émettre un `WARNING` sur toute ligne compactant plusieurs instructions.
- [ ] **3.7 Alerte `*_INTERFACE.md` & `📘 Diff + Specs + Commit`**
  (`git_panel.js`, `composer_ui.js`, `assembler.py`) : alerter sur changement de signatures publiques sans maj `*_INTERFACE.md` et ajouter le workflow `📘 Diff + Specs + Commit`.
- [ ] **3.8 Verrous anti-dérive IA & seuil orange à `35 %`**
  (`token_budget.js`, `event_history_panel.js`, `INSTRUCTIONS_IA.md`) : abaisser le seuil orange à `35 %` et alerter dans `Suivi d'assemblage` au-delà de 2 fichiers modifiés dans un tour.
- [ ] **3.10 Jauge pondérée de fraîcheur `T6 ⚠️`**
  (`token_budget.js`, `composer_ui.js`) : afficher `📊 ~N / Max · T6 ⚠️` (`+0.5` tour court, `+1` tour avec code, alerte dès `6` tours).
- [ ] **3.11 Raccourcis `Alt+D`/`Alt+G` & compteur `📝 TODO (N)`**
  (`content_events.js`, `http_routes.py`, `floating_bar_ui.js`) : exposer `todoOpenCount` dans `/status` et câbler `Alt+D` / `Alt+G`.
- [ ] **3.12 Simplification de « 🎯 Relancer les tests KO »**
  (`test_actions.js`, `test_args_menu.js`, `test_runner_api.py`, `TestsRunner`) : revoir `extractFailedTestNames`, `--failed-tests` et la désactivation de `--min-coverage` sur run partiel KO.
- [ ] **3.13 Calibration de la jauge de tokens**
  (`token_budget.js`, `composer_ui.js`) : compter pièces jointes `drop`/`paste`, images vision (`~1,2k` tok) et calibrer le ratio caractères/token autour de `2.9`.
- [ ] **3.14 Détection générique des invites & tests auto en `Cycle ON`**
  (`ChromeAI/cycle_directives.js`, `ChromeAI/cycle_automation.js`) : auto-`Continue` concis sur question finale mentionnant un fichier et lancement auto des tests complets quand tous les blocs sont `[OK]`.
- [ ] **3.15 Optimisation de la latence entre 1er bloc et lot suivant**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/cycle_directives.js`, `ChromeAI/block_ack_helper.js`) : réduire l'attente streaming/debounce de `650 ms` entre la 1re copie manuelle et le lot suivant.

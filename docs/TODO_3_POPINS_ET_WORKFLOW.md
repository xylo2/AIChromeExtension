# Lot 3 — Ergonomie des popins, tests, workflow Git & jauge T6

- [ ] **3.23 [COPIE / ACK] Échecs silencieux d'écriture malgré `[COMPLET]` (avec `Cycle ON` et `Cycle OFF`)**
  (`ChromeAI/block_ack_helper.js`, `ChromeAI/cycle_automation.js`,
  `watch_clipboard/clipboard_watcher/watcher.py`,
  `watch_clipboard/clipboard_watcher/assembler.py`) :
  - *Symptôme constaté* : même avec `Cycle OFF` (copie manuelle), les
    cartes affichent `✅ Contenu copié et purgé` et le suivi affiche
    `[COMPLET] ... (2/2)`, mais le fichier sur disque conserve parfois
    l'ancien contenu (ex. `test_precommit_export_build_cov.py`).
  - *Causes racines identifiées & pistes de correction* :
    1. **Faux positif d'acquittement dans `BlockAckHelper.hasConfirmedHeaders`** :
       `processed_headers` (`assembler.py`) conserve les 30 derniers
       en-têtes des tours précédents ; lorsqu'un même fichier (`k/N`)
       est renvoyé dans un tour suivant, `hasConfirmedHeaders` valide
       dès le 1er poll (180 ms) sur l'ancien en-tête avant toute écriture !
       -> *Fix* : exiger `statusObj.processedSeq > baselineSeq` **et**
       un horodatage/compteur d'occurrences par en-tête (ou purger
       l'en-tête dans `processed_headers` / vérifier le SHA-256).
    2. **Blocage `current == last_seen` dans `ClipboardWatcher._handle_clipboard_text`** :
       après traitement, `watcher.py` restaure `saved_user_clip` et
       mémorise `last_seen = saved_user_clip` ; si le texte copié
       correspond à `last_seen` ou si `GetClipboardSequenceNumber` rate
       un incrément Win32, `watcher.py` ignore silencieusement le bloc.
    3. **Cap de 10 fichiers dans `recent_events`** : vérifier qu'un
       fichier sortant du top 10 n'empêche pas le rafraîchissement de
       `last_event` ni la détection d'erreur.
    4. **Course `scheduleCleanBlocksCopy` (`650 ms`) en `Cycle ON`** :
       vérifier l'intégrité disque (`GET /read-file`) avant de purger
       le DOM.
- [ ] **3.22 Récupération des débordements hors carte `<pre>` imbriquée (Google AI Mode)**
  (`ChromeAI/spill_detector.js`, `ChromeAI/block_controls_ui.js`) :
  - *Cause* : lorsque Google AI Mode coupe une carte code longue (`.aiModeUiCodeBlock__Container`), le `<pre>` est encapsulé à plus de 3 niveaux de profondeur ou dans un conteneur frère des `<p>` débordés (`proc = self._run(...)`), empêchant `findEdgeSibling` et `scanDirection` de rattacher les lignes suivantes avant un `=== END_FILE ===` tronqué.
  - *Pistes* : élargir la remontée de `findCodeBlockWrapper` (jusqu'à 6 niveaux sans franchir la frontière du tour ni englober de prose sœur) et autoriser la récupération de paragraphes de code contigus même lorsque `=== END_FILE ===` a été omis/tronqué en fin de carte.
- [ ] **3.18 Réponse autonome de `Cycle ON` aux demandes de renvoi**
  (`ChromeAI/cycle_directives.js`, `ChromeAI/cycle_automation.js`) :
  - Détecter les questions fermées demandant s'il faut renvoyer des
    parties (`veux-tu que je renvoie`, `dois-je renvoyer`, `k/N`) et
    croiser avec `watcherState.recentEvents` :
    - Si `[OK]` ou `[COMPLET]` : répondre que le fichier est déjà
      complet sur disque et passer à la suite.
    - Si `[ATTENTE]` : réclamer uniquement les parties manquantes.
    - Si `[SYNTAXE]` ou `[TRUNC]` : exiger la réémission intégrale.
- [ ] **3.19 Récupération et réparation JS des débordements Markdown**
  (`ChromeAI/spill_detector.js`, `ChromeAI/block_controls_ui.js`,
  `ChromeAI/turn_grouper.js`) :
  - *Cause* : Google AI ferme parfois la carte `<pre>` avant la fin
    d'un bloc Markdown et rend la suite en HTML (`<ul>`, `<p>`) jusqu'à
    `=== END_FILE ===`.
  - *Pistes* : détecter `=== END_FILE ===` même fusionné en fin d'un
    `<p>`/`<li>`, absorber les nœuds HTML intermédiaires convertis via
    `extractMarkdownText`, réintégrer dans `<pre>` et rattacher toute
    liste `<ul>/<ol>` suivant immédiatement un bloc `.md`.
- [ ] **3.20 Notification explicite des pauses volontaires de `Cycle ON`**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/suite_banner.js`,
  `ChromeAI/content_automation.js`) :
  - *Besoin* : lorsque `Cycle ON` temporise volontairement (délai anti-
    spam / anti-blocage IA avant l'envoi automatique de `Continue` ou
    du prompt suivant, attente de fin de streaming ou temporisation
    inter-tours), afficher clairement à l'utilisateur la raison et le
    compte à rebours restant (sur la bannière flottante ou le bouton
    `🔄 Cycle ON` avec bouton d'envoi immédiat / annulation).
- [ ] **3.21 Bouton `🔗 Voir CI GitHub` après un `git push` réussi**
  (`watch_clipboard/clipboard_watcher/git_api.py`,
  `ChromeAI/git_commit_ui.js`, `ChromeAI/bg_routes.js`) :
  - *Besoin* : après `✅ Push origin OK`, afficher un bouton dans la
    barre d'action du bloc `COMMIT_MESSAGE` ouvrant un nouvel onglet
    sur la page Actions/CI du dépôt distant (`<url_repo>/actions`).
  - *Pistes* : dans `GitOperations._execute_push`, extraire l'URL du
    remote (`git remote get-url <remote>`), la normaliser en HTTPS
    (conversion SSH `git@host:user/repo.git` -> `https://host/user/repo`
    et retrait `.git`), retourner `ci_url` (`<repo_url>/actions`) dans
    la réponse JSON de `POST /git-push`, puis créer le bouton dans
    `GitCommitUiHelper.createPushButton` (`window.open(res.ci_url, "_blank", "noopener")`).
- [ ] **3.16 [CI] Finir l'agnostisme racine & tests CI Windows GitHub**
  (`export_api.py`, `prompt_templates_api.py`, `background.js`,
  `.github/workflows/ci.yml`) :
  - *Fait* : `project_resolver.py` et `native_host.py` détectent déjà
    la racine autonome quel que soit son nom (`tools`,
    `AIChromeExtension`, `Pouetpouet`).
  - *Reste* : supprimer les derniers chemins codés en dur sur `tools`
    dans `export_api.py`, `prompt_templates_api.py` et `background.js`,
    et stabiliser `.github/workflows/ci.yml` (`PYTHONPATH` + `--verbose`).
- [ ] **3.4 Popin `Sortie tests` avec pictos, onglets & contexte minimal**
  (`test_panel.js`, `test_actions.js`, `test_process_utils.py`) :
  bandeau pictos/compteurs (💥/❌/📐/⚠️), onglets `📋 Résumé` /
  `📜 Log complet`, boutons `📄 Voir <fichier>` et export ciblé
  `🎯 Contexte minimal` avec tooltip des fichiers envoyés.
- [ ] **3.5 Harmonisation sombre `Périmètre d'export` & `Options de tests`**
  (`export_menu.js`, `test_args_menu.js`, `styles.css`) : palette sombre
  `#0f172a` / `#1e293b`, badge `⭐ Recommandé`, alignement chiffré à
  droite et `--fail-on-warnings` coché par défaut.
- [ ] **3.6 Détection des lignes compactées/minifiées**
  (`tests_runner` / `check_code_rules.py`) : émettre un `WARNING` sur
  toute ligne compactant plusieurs instructions.
- [ ] **3.7 Alerte `*_INTERFACE.md` & `📘 Diff + Specs + Commit`**
  (`git_panel.js`, `composer_ui.js`, `assembler.py`) : alerter sur
  changement de signatures publiques sans maj `*_INTERFACE.md` et
  ajouter le workflow `📘 Diff + Specs + Commit`.
- [ ] **3.8 Verrous anti-dérive IA & seuil orange à `35 %`**
  (`token_budget.js`, `event_history_panel.js`, `INSTRUCTIONS_IA.md`) :
  abaisser le seuil orange à `35 %` et alerter dans `Suivi d'assemblage`
  au-delà de 2 fichiers modifiés dans un tour.
- [ ] **3.10 Jauge pondérée de fraîcheur `T6 ⚠️`**
  (`token_budget.js`, `composer_ui.js`) : afficher `📊 ~N / Max · T6 ⚠️`
  (`+0.5` tour court, `+1` tour avec code, alerte dès `6` tours).
- [ ] **3.11 Raccourcis `Alt+D`/`Alt+G` & compteur `📝 TODO (N)`**
  (`content_events.js`, `http_routes.py`, `floating_bar_ui.js`) :
  exposer `todoOpenCount` dans `/status` et câbler `Alt+D` / `Alt+G`.
- [ ] **3.12 Simplification de « 🎯 Relancer les tests KO »**
  (`test_actions.js`, `test_args_menu.js`, `test_runner_api.py`,
  `TestsRunner`) : revoir `extractFailedTestNames`, `--failed-tests` et
  la désactivation de `--min-coverage` sur run partiel KO.
- [ ] **3.13 Calibration de la jauge de tokens**
  (`token_budget.js`, `composer_ui.js`) : compter pièces jointes
  `drop`/`paste`, images vision (`~1,2k` tok) et calibrer le ratio
  caractères/token autour de `2.9`.
- [ ] **3.14 Détection générique des invites & tests auto en `Cycle ON`**
  (`ChromeAI/cycle_directives.js`, `ChromeAI/cycle_automation.js`) :
  auto-`Continue` concis sur question finale mentionnant un fichier et
  lancement auto des tests complets quand tous les blocs sont `[OK]`.
- [ ] **3.15 Optimisation de la latence entre 1er bloc et lot suivant**
  (`ChromeAI/cycle_automation.js`, `ChromeAI/cycle_directives.js`,
  `ChromeAI/block_ack_helper.js`) : réduire l'attente streaming/debounce
  de `650 ms` entre la 1re copie manuelle et le lot suivant.

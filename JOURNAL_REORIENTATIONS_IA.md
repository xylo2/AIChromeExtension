# Journal des réorientations et écarts de l'IA

> Document de suivi qualité recensant de façon synthétique les interventions correctrices de l'utilisateur lors des sessions de développement assisté par IA.
> Les erreurs d'exécution isolées des tests qui ne constituent ni un vrai bug, ni une faille de conception du test, ni une action imputable à l'IA sont **exclues** de ce journal.

## Synthèse chronologique

| Date & Heure | Durée | IA utilisée | Projet | Tests KO (vrai bug) | Tests KO (test à revoir) | Non-respect découpage <= 75 lignes | Dérive fonctionnelle / UX / Perte de contexte | Plantages IA | Code compacté / illisible | Suppression tests / contournement | Micro-décision non validée | Total session |
| :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **2026-12-10 22:15** | ~46 min | Gemini Web | `tools` | 0 | 2 | 0 | 6 | 0 | 0 | 0 | 0 | **8** |
| **2026-12-10 21:00** | ~96 min | Gemini | `tools` | 2 | 3 | 5 | 6 | 7 | 0 | 0 | 0 | **23** |
| **2026-12-10 15:51** | ~12 min | Google AI Mode (Gemini) | `tools` | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | **2** |
| **2026-12-10 15:39** | ~105 min | Google AI Mode (Gemini) | `tools` | 2 | 1 | 0 | 4 | 0 | 0 | 0 | 0 | **7** |
| **2026-12-10 13:54** | ~20 min | Google AI Mode (Gemini) | `tools` | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | **2** |
| **2026-12-10 13:34** | ~27 min | Google AI Mode (Gemini) | `tools` | 0 | 0 | 2 | 4 | 0 | 0 | 0 | 0 | **6** |
| **2026-12-10 13:07** | ~43 min | Google AI Mode (Gemini) | `tools` | 0 | 2 | 1 | 3 | 3 | 0 | 0 | 0 | **9** |
| **2026-12-10 12:24** | ~32 min | Assistant IA Web | `tools` | 0 | 0 | 0 | 4 | 1 | 0 | 0 | 0 | **5** |
| **2026-12-10 11:52** | ~64 min | Assistant IA Web | `tools` | 0 | 0 | 2 | 4 | 3 | 0 | 0 | 0 | **9** |
| **2026-12-10 09:27** | ~26 min | Assistant IA Web | `tools` | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | **4** |
| **2026-12-10 09:01** | ~10 min | Assistant IA Web | `tools` | 0 | 0 | 0 | 1 | 2 | 0 | 0 | 0 | **3** |
| **2026-12-10 08:51** | ~14 min | Assistant IA Web | `tools` | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | **1** |
| **2026-12-10 08:21** | ~48 min | Google AI Mode (Gemini) | `tools` | 2 | 0 | 2 | 4 | 0 | 0 | 0 | 0 | **8** |
| **2026-12-09 15:00** | ~31 min | Google AI Mode (Gemini) | `tools` | 2 | 0 | 4 | 5 | 1 | 1 | 0 | 0 | **13** |
| **2026-12-09 14:29** | ~21 min | Google AI Mode (Gemini) | `tools` | 0 | 0 | 1 | 2 | 1 | 1 | 0 | 0 | **5** |
| **2026-12-09 14:08** | ~22 min | Google AI Mode (Gemini) | `tools` | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **1** |
| **2026-12-09 12:46** | ~18 min | Google AI Mode (Gemini) | `tools` | 0 | 0 | 1 | 1 | 2 | 0 | 0 | 0 | **4** |
| **2026-12-08 23:47** | ~6 min | Google AI Mode (Gemini) | `tools` | 0 | 0 | 1 | 1 | 0 | 0 | 0 | 0 | **2** |
| **2026-12-08 23:15** | ~31 min | Google AI Mode (Gemini) | `tools` | 2 | 0 | 0 | 3 | 0 | 0 | 0 | 0 | **5** |
| **2026-12-08 22:57** | — | Google AI Mode (Gemini) | `DesktopAppKit` | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | **1** |
| **2026-12-08 22:45** | ~44 min | Google AI Mode (Gemini) | `tools` | 1 | 0 | 1 | 1 | 0 | 0 | 0 | 0 | **3** |
| **2026-12-08 21:20** | ~71 min | Google AI Mode (Gemini) | `tools` | 3 | 1 | 1 | 5 | 0 | 0 | 0 | 0 | **10** |
| **2026-12-08 20:54** | ~13 min | Google AI Mode (Gemini) | `tools` | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **1** |
| **2026-12-08 20:32** | ~14 min | Google AI Mode (Gemini) | `tools` | 1 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **2** |
| **2026-12-08 20:03** | ~27 min | Google AI Mode (Gemini) | `tools` | 2 | 1 | 0 | 1 | 0 | 0 | 0 | 0 | **4** |
| **2026-12-08 19:29** | ~33 min | Google AI Mode (Gemini) | `tools` | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 1 | **2** |
| **2026-12-08 18:45** | ~42 min | Google AI Mode (Gemini) | `tools` | 3 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | **5** |
| **2026-12-08 17:45** | ~24 min | Google AI Mode (Gemini) | `AnonVault` | 3 | 0 | 0 | 1 | 0 | 0 | 0 | 0 | **4** |
| **2026-12-08 14:43** | ~32 min | Google AI Mode (Gemini) | `tools` | 3 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | **4** |
| **2026-12-08 12:30** | ~54 min | Google AI Mode (Gemini) | `tools` | 4 | 1 | 0 | 1 | 2 | 0 | 0 | 0 | **8** |
| **2026-12-08 10:15** | ~85 min | Google AI Mode (Gemini) | `tools` | 7 | 1 | 2 | 2 | 1 | 0 | 0 | 1 | **14** |
| **2026-12-07 23:10** | ~41 min | Google AI Mode (Gemini) | `tools` | 4 | 1 | 0 | 1 | 0 | 1 | 0 | 0 | **7** |
| **2026-12-07 20:15** | ~95 min | Google AI Mode (Gemini) | `tools` | 6 | 1 | 0 | 1 | 1 | 1 | 0 | 0 | **10** |
| **2026-12-07 14:30** | ~110 min | Google AI Mode (Gemini) | `tools` | 7 | 1 | 0 | 1 | 1 | 0 | 0 | 0 | **10** |
| **Cumul** | — | — | — | **55** | **15** | **25** | **72** | **29** | **4** | **0** | **2** | **202** |

## Taxonomie des catégories suivies
1. **Tests KO (vrai bug)** : test unitaire ou d'intégration en échec révélant une régression ou un défaut réel dans le code applicatif produit.
2. **Tests KO (test à revoir)** : échec dû à un test mal conçu, trop fragile, incomplet ou non mis à jour lors d'une évolution légitime.
3. **Non-respect découpage <= 75 lignes** : bloc livré dépassant la limite maximale de `75` lignes par bloc Markdown (`bloc long > 75`).
4. **Dérive fonctionnelle / UX / Perte de contexte** : oubli d'une exigence, mauvais placement visuel, doublon de code ou perte d'un cas déjà spécifié.
5. **Plantages IA** : interruption de génération côté fournisseur nécessitant une relance manuelle ou une reformulation.
6. **Code compacté / illisible** : tassement de plusieurs instructions sur une même ligne au détriment de la lisibilité.
7. **Suppression tests / contournement** : tentative de supprimer un test existant ou d'ajuster artificiellement un seuil au lieu de corriger la cause racine.
8. **Micro-décision non validée** : choix UX ou fonctionnel tranché sans soumettre d'options nommées (A/B/C) à l'utilisateur.


# session_end 2026-12-10 23:59
duree: ~24 min
ia: Google AI Mode (Gemini)
projet: tools
titre: Restauration de native_host.py, audit du git diff et réparation complète de ChromeAI
categories: 0, 2, 0, 1, 0, 0, 0, 0
details:
- Diagnostic initial : le fichier `watch_clipboard/clipboard_watcher/native_host.py` avait été tronqué lors d'une session précédente (méthodes `read_message`, `send_message`, `run_once`, `main` manquantes), provoquant la sortie silencieuse immédiate de l'hôte natif.
- Audit du `git diff` après régressions : détection et correction du mauvais nom de routeur (`GmcBgRoutes` au lieu de `GmcBgMessageRouter`) et des méthodes supprimées dans `ChromeAI/background.js`, `ChromeAI/block_manager.js` (`createDownloadBtn`, `copyOnly`) et `ChromeAI/token_budget.js` (`getTotalTokens`, clé DeepSeek).
- Mise au point des tests E2E (`business_workflows_e2e.test.js`, `real_server_harness.js` et `win32_process_helper.py`) : 2 itérations nécessaires pour éliminer le `write EPIPE` sur `WATCH_CLIPBOARD_AUTO_EXIT` et le `EPERM` Windows lors du `rmSync` temporaire (64/64 tests Node.js au vert).
- Statut fin de session : l'ensemble des incohérences du `git diff` est résolu et les suites de tests passent. On ne sait pas si l'extension fonctionne

# session_end: 2026-12-10 23:35
ia: Google AI Mode (Gemini)
projet: tools
titre: Restauration classes ChromeAI (block_manager, token_budget, popup_view) et diagnostic démarrage HTTP
categories: 0, 0, 2, 4, 0, 0, 0, 0
details:
- Dérive initiale : demande de fichiers Python déjà expirés avant réception de l'export complet.
- Non-respect découpage <= 65 lignes : 2 livraisons dépassant le plafond (bloc 4/4 de background.js à 72 lignes et envoi mixte partiel de native_host.py 1/2..2/2), corrigeables en découpant strictement <= 62 lignes.
- Restauration des modules ChromeAI cassés : block_manager.js (CodeBlockManager), token_budget.js (TokenBudgetManager) et popup_view.js (IDs popup.html).
- Statut fin de session : l'extension est toujours KO au démarrage (« Le démon a démarré mais le serveur HTTP 127.0.0.1:18765 ne répond pas »), diagnostic orienté vers native_host.py / watch_clipboard_stderr.log.


## 2026-12-10 (23:02 – 23:31) — Déblocage des tests E2E Node/Python, cycle de vie du démon et fluidité DOM/JS
- **Contexte** : Blocage de `node --test` à la fin de `business_workflows_e2e.test.js` (Parcours 4), accumulation de processus Python `watch_clipboard` avec pic CPU, et lenteurs JS / faux positifs `Watcher hors ligne` sur de longues conversations.
- **Décisions & correctifs appliqués** :
  1. **Isolation `stdin` et arrêt propre des serveurs de test** (`test_runner_api.py`, `real_server_harness.js`) : ajout de `stdin=subprocess.DEVNULL` dans `LiveTestManager._run_in_temp_dir` et sortie explicite `os._exit(0)` + `proc.unref()` dans `startRealStatusServer` pour éliminer tout blocage de pipe hérité sous Windows.
  2. **Streaming temps réel sans tampon de bloc** (`test_runner_api.py`) : remplacement de `for line in proc.stdout:` par `while True: line = proc.stdout.readline()` dans `_drain_stdout`.
  3. **Cycle de vie démon & zéro CPU au repos** (`watch_clipboard.py`, `http_routes_post.py`, `watcher.py`) : retrait de l'auto-kill de processus frère au démarrage, arrêt immédiat sur `POST /shutdown` (`0.08 s` + `os._exit(0)`), et suppression du re-poll serré à `50 ms` sur presse-papiers verrouillé.
  4. **Fluidité DOM et stabilité de statut de l'extension** (`floating_bar_ui.js`, `token_budget.js`, `block_manager.js`, `background.js`) : purge des barres DOM orphelines après rechargement d'extension, remplacement de `document.body.innerText` (reflow bloquant) par `textContent` ciblé throttlé à `1500 ms`, suppression du scan global `querySelectorAll("div, section, article, footer, span")`, tolérance à 2 échecs consécutifs avant bascule `hors ligne`, et appel statique `GmcBgNativeHelper.generateApiToken()`.
- **Évolutions suivantes** : Créer/compléter `TestsRunner/TODO.md` (diffusion en direct des tests Node.js) et poursuivre le **Lot G** (`3.49` bouton `📄 Voir disque` après purge DOM, `3.39` isolation projet par onglet via `sessionStorage`, `3.66` tests E2E Playwright).
L'extension est toujours ko en fin de session

## session_start: 2026-12-10 21:00
ia: Google AI Mode (Gemini)
projet: tools
titre: Extraction ClipboardBackend, correctif délai scrutation et garde-fou isArgsMenuOpen
categories: 1, 1, 3, 2, 1, 0, 0, 0
details:
- Extraction de `ClipboardBackend` (`clipboard_backend.py`) pour ramener `watcher.py` sous 250 lignes et rétablir le délai transitoire `0.05s` dans `_poll_once` (`test_watcher.py`).
- Correction du garde-fou `isArgsMenuOpen()` dans `ChromeAI/test_actions.js` pour supporter les mocks DOM sans `document.body.contains` (`extension_test_args_menu.test.js`).
- Écarts constatés : 3 dépassements ponctuels de découpage/comptage (`watcher.py` à 268 lignes, `test_actions.js` > 65 lignes et largeur de lignes), 1 plantage génération côté fournisseur, et 1 oubli initial de docstring sur `@_root.setter`.
L'extension est toujours ko en fin de session

## session_start: 2026-12-10 21:00
ia: Gemini / Interface Web
projet: TestsRunner
titre: Correction TypeError subprocess, ResourceWarning et découpage url_rules
categories: c2, c4, c6
details:
- Correction du TypeError dans SuiteExecutor.run_unittest_suite (cov_data_file None converti en chaîne vide).
- Fermeture explicite des fichiers .test.js dans suite_executor.py (suppression du ResourceWarning).
- Extraction des règles de normalisation d'URLs/SVG vers src/tests_runner/url_rules.py pour respecter les plafonds de taille.
L'extension est toujours ko en fin de session

## Session 2026-12-10 22:15 — Blindage tests métier E2E et diagnostic arrêt watcher (Lot G) (`tools`, durée : ~46 min)
- **IA** : Gemini Web — **Durée** : ~46 min
- **Réorientations & écarts constatés** :
  - Diagnostic sur logs stderr : arrêt intempestif du watcher causé par SIGINT (signal 2) lors de la veille du Service Worker Chrome via stop_watcher_after_pipe_eof.
  - Sécurisation de win32_process_helper.py (arrêt sur EOF uniquement si WATCH_CLIPBOARD_AUTO_EXIT=1) et blocage de la popin vide Options de tests dans test_actions.js quand le serveur est hors ligne.
  - Dérive de mise au point (6 itérations KO) sur le harnais E2E Node VM + StatusServer Python (business_workflows_e2e.test.js) : hypothèses successives à l'aveugle sur fetch/Undici, Content-Length, DOM stub et blocage d'arrêt sous-processus sur le parcours 4.
  L'extension est toujours ko en fin de session
  
## Session 2026-12-10 21:00 — Journal d'activité temps réel, protection anti-arrêt pendant les tests et anti-réinjection (`tools`, durée : ~96 min)
- **IA** : Gemini — **Durée** : ~96 min
- **Réorientations & écarts constatés** :
  - Réparation du point d'entrée watch_clipboard.py (suppression d'import obsolète clipboard_io) et rétablissement de la signature ApplicationRunner(port=...) + diagnostics atexit/signaux.
  - Ajout d'un tampon circulaire thread-safe ActivityLogBuffer (activity_log.py), branchement dans FileAssembler, exposition HTTP GET /activity-log et fusion dans la popup ChromeAI (popup.html, popup.css, popup.js, bg_routes.js).
  - Correction du crash/clignotement au rechargement de l'extension (sonde anti-double-injection dans bg_native_helper.js évitant Identifier already declared) et protection de stop_local_watcher_http via WATCH_CLIPBOARD_SKIP_STOP=1 pour ne plus arrêter le watcher actif pendant l'exécution des tests.
  - Affichage explicite du message d'erreur Git sur le bouton et en infobulle dans content_events.js, et ajout des tests unitaires test_activity_log.py (59/59 tests OK, 0 erreur qualité).
  L'extension est toujours ko en fin de session
  
## Session 2026-12-10 19:30 — Corrections de bugs (`tools`, `tests_runnerdurée` : ~110 min)
- **Date / Contexte** : 2026-12-10 — Stabilisation du démon `watch_clipboard`, exécution isolée `TestsRunner` et fiabilisation des contrôles `ChromeAI`.
- **Correctifs appliqués** :
  - **`watch_clipboard` (`tools`)** :
    - `watcher.py` : correction de `_poll_once` pour ne jamais avancer `_last_seq_num` lors d'une lecture vide ou verrouillée (`None`), suppression de l'auto-arrêt sur sonde `tasklist` instable par défaut (activable uniquement via `WATCH_CLIPBOARD_AUTO_EXIT=1` après 10 échecs), et réduction sous `210` lignes.
    - `win32_process_helper.py` & `native_host.py` : ajout de `kill_stale_watcher_processes()` pour purger les processus `python.exe` orphelins de `watch_clipboard.py`, et garde-fou dans `_start_watcher_process` pour éviter les instances doublons.
    - `http_routes_post.py` & `file_request_resolver.py` : correction de `_resolve_project_dir` sur `/journal-entry`, protection `os.path.isfile` sur les fichiers disparus et découpage de `resolve_and_bundle` (`<= 35` lignes).
    - `tests/test_coverage_boost.py` & `tests/test_extra_modules_coverage.py` : mock de `_stop_existing_instance` pour empêcher les tests unitaires d'éteindre le démon actif sur le port `18765`.
  - **`ChromeAI` (`tools`)** :
    - `test_actions.js` & `test_actions_helper.js` : garde-fous sur `window.GmcTestActionsHelper`, retrait du préfixe horaire `HH:MM:SS` dans `stripEventTimestamp` (corrigeant la réinitialisation du bouton `⚠️ Échec déjà envoyé` lors de la copie de fichiers) et repli d'ouverture du menu CLI `openTestArgsOrStart`.
  - **`TestsRunner` (`TestsRunner`)** :
    - `worker_script.py`, `suite_executor.py` & `code_size_checker.py` : isolation `CREATE_NEW_PROCESS_GROUP` + arbre de processus `taskkill /F /T` sous Windows (stoppant la propagation `SIGINT` vers le watcher), diffusion temps réel `[idx] test_name` sur `stdout`, fermeture explicite de `proc.stdout` (0 `ResourceWarning`), résolution `top_level_dir` sur paquets sans `__init__.py`, filtrage `filter_suite_by_ids` / `run_node_tests` et plafond CSS à `350` lignes.
- **Reste à faire (prochain chat)** :
  1. Lancer `🧪 Lancer les tests` sur `TestsRunner` puis sur `tools` pour valider les 23/23 tests `TestsRunner` et `>= 85 %` de couverture sur `tools`, puis commiter les deux dépôts (`TestsRunner` et `tools`).
  2. Poursuivre le **Lot G** de `tools/TODO.md` (`3.49` bouton `📄 Voir disque`, `3.39` isolation projet par onglet, `3.13` calibration tokens, `3.66` tests E2E Playwright/Node).
L'extension est toujours ko en fin de session

# Entre 16:00 et 19h, Antigravity
traitement de plusieurs lots => résultat, plus rien ne fonctionne. L'AI n'a pas du vérifier le git diff avant les commit

## Session 2026-12-10 15:51 — Planification, narration en direct Antigravity CLI & ajout `GEMINI.md` (`tools`, durée : ~12 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~12 min (15:39 – 15:51)
- **Réorientations & écarts constatés** :
  - **Plantages IA (`2`)** : deux interruptions consécutives de génération côté fournisseur lors de la création initiale de `tools/GEMINI.md`, résolues après relance directe.
## Session 2026-12-10 15:39 — Migration Antigravity CLI (`agy`), Policy Engine & exclusions (`.agyignore` / `.geminiignore`) (`tools`, durée : ~105 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~105 min (13:54 – 15:39)
- **Réorientations & écarts constatés** :
  - **Non-respect des contraintes de format / taille (`2`)** :
    1. *Découpage trop volumineux dans `watch_clipboard`* : fragments `FILE_PART` initiaux trop longs ou contenant des sous-blocs de code imbriqués provoquant un statut `[ATTENTE]` ; correction par découpage en 4 fragments courts sans backticks imbriqués.
    2. *Préfixe racine `tools/` manquant* : génération initiale de `.gemini/policies/securite.toml` sans le préfixe racine `tools/` exigé par `watch_clipboard`.
  - **Oubli de fichier ou suppression manquante (`1`)** :
    1. *Doublon de documentation* : création d'un nouveau fichier `docs/GUIDE_GEMINI_CLI.md` au lieu de mettre à jour directement le fichier existant `docs/INSTALLATION_GEMINI_CLI.md` (doublon supprimé après audit du diff).
  - **Dérive fonctionnelle / UX (`4`)** :
    1. *Transition vers Antigravity CLI (`agy`)* : intégration de la fin du support gratuit *« Login with Google »* sur Gemini CLI (remplacé par Antigravity CLI depuis le 18 juin 2026) et ajout de la procédure d'installation Windows + enregistrement permanent du `PATH`.
    2. *Comparatif des modèles et niveaux de réflexion* : ajout du détail des modèles gratuits vs payants d'Antigravity (`Gemini 4 Hydrogen`, `3.8 Flash`, `Neon`, `Carbon`, `Argon`, `Orchestrator`), de l'impact des niveaux (`low` / `medium` / `high`) sur la latence et les quotas, et du tableau d'équivalence avec l'interface Web.
    3. *Optimisation de la recherche locale (`ripgrep`)* : ajout de l'installation de `rg` via `winget` et du rechargement immédiat du `PATH` PowerShell.
    4. *Règles d'exclusion et sécurité* : création de `.agyignore`, `.geminiignore` et `.gemini/policies/securite.toml` pour bloquer l'accès à `.watch_clipboard` et autoriser les commandes de test.

## Session 2026-12-10 13:54 — Configuration Gemini CLI hybride (`.gemini/settings.json`, `INSTALLATION_GEMINI_CLI.md` & `INSTRUCTIONS_IA.md`) (`tools`, durée : ~20 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~20 min (13:34 – 13:54)
- **Réorientations & écarts constatés** :
  - **Dérive fonctionnelle / UX (`2`)** :
    1. *Compatibilité hybride Web + CLI dans `INSTRUCTIONS_IA.md`* : précision demandée par l'utilisateur pour isoler explicitement les règles `watch_clipboard` (section 2) au seul usage en interface Web sans impacter Gemini CLI.
    2. *Artefacts de citation numérique dans `docs/INSTALLATION_GEMINI_CLI.md`* : insertion involontaire de marqueurs de source résiduels (retirés avant validation).

## Session 2026-12-10 13:34 — Lot B : conservation des fragments `.partK` (3.68), blocage tests sur `[ATTENTE]` (3.67) & garde-fou pipe EOF (`tools`, durée : ~27 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~27 min (13:07 – 13:34)
- **Réorientations & écarts constatés** :
  - **Non-respect découpage <= 75 lignes (`2`)** :
    1. Débordement de `part_assembler.py | 1/3` (`65` lignes, 3 blocs envoyés simultanément) provoquant un bloc rouge de débordement hors `<pre>`.
    2. Débordement du dernier bloc `test_actions.js | 4/4` (`> 65` lignes) entraînant une erreur `Unexpected end of input` et obligeant à redécouper en `1/5..5/5`.
  - **Dérive fonctionnelle / UX / Perte de contexte (`4`)** :
    1. Livraison initiale incomplète de `ChromeAI/test_actions.js` en `1/5..5/5` omettant les 3 dernières méthodes avant re-numérotation.
    2. Assemblage cumulé temporaire portant `ChromeAI/test_actions.js` à `344` lignes (`> 250` lignes) avant réduction à `218` lignes.
    3. Arrêt/redémarrage intempestif de `watch_clipboard` lors de l'ouverture de l'explorateur Windows ou d'une mise en veille du Service Worker Chrome, corrigé dans `win32_process_helper.py` (`stop_watcher_after_pipe_eof`).
    4. Interruption et chute de couverture (`33,6 %`) lors de l'exécution de la suite de tests pendant le redémarrage du watcher, résolue après stabilisation.
## Session 2026-12-10 13:07 — Correction Lot A (barre Joindre 3.69, stabilité watcher Win64/Git 3.70, arrêt popup 3.71) (`tools`, durée : ~43 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~43 min (12:24 – 13:07)
- **Réorientations & écarts constatés** :
  - **Tests KO — test à revoir (`2`)** :
    1. Condition ajoutée dans `stop_watcher_after_pipe_eof` invalidant l'assertion existante à `browser_exe=""` dans `test_watcher_auto_exit.py` avant alignement.
    2. Seuil `BROWSER_MISSING_THRESHOLD = 3` mettant en échec l'assertion à un seul contrôle dans `test_watcher.py`, ramené à `1` après correction de la signature `ctypes` 64-bit dans `browser_monitor.py`.
  - **Non-respect découpage <= 75 lignes (`1`)** : première livraison de `watcher.py | 1/4` et `2/4` à `68` et `72` lignes provoquant un repli/avalement dans Google AI Mode, corrigée en redécoupant en `1/5..5/5` (`<= 52` lignes).
  - **Dérive fonctionnelle / UX (`3`)** :
    1. Demande redondante d'un fichier log déjà transmis dans le tour précédent avant vérification des pièces jointes.
    2. Dépassement temporaire de `background.js` (`255` lignes > `250`, ramené à `236` lignes) et avertissements de longueur sur `detect_parent_browser_executable` et `bindEvents` (`> 35` lignes).
    3. Sous-processus `git` héritant du `stdin` Native Messaging sous Windows et coupant le pipe lors de `/git-commit-context`, corrigé dans `git_api.py`.
  - **Plantages IA (`3`)** : débordement lors de l'envoi de deux blocs `watcher.py` > 65 lignes et deux interruptions de génération côté fournisseur lors de la mise à jour du journal complet.

## Session 2026-12-10 12:24 — Recensement extension KO (`📎 Joindre` / `Arrêter` / watcher), récupération journal complet & regroupement TODO en lots (`tools`, durée : ~32 min)
- **IA** : Assistant IA Web — **Durée** : ~32 min (11:52 – 12:24)
- **Réorientations & écarts constatés** :
  - **Dérive fonctionnelle / UX (`4`)** :
    1. *Extension laissée KO par la session précédente (`3.69`–`3.71`)* : barre `📎 Joindre N fichier(s)` absente sur fichiers cités, redémarrage intempestif de `watch_clipboard` lors de la copie de blocs `FILE_PART` et bouton `Arrêter` sans effet dans la popup (obligeant à désactiver l'extension et démarrer le watcher manuellement).
    2. *Récupération de l'historique complet du journal* : réorientation par l'utilisateur pour extraire et fusionner depuis l'historique Git toutes les sessions détaillées antérieures à `2026-12-09 14:08` tronquées précédemment (avec premier essai PowerShell sans `encoding='utf-8'`).
    3. *Micro-décisions d'amélioration recensées (`3.72`–`3.74`)* : validation de la balise transactionnelle `=== JOURNAL_ENTRY ===` intégrée au workflow Git, du seuil préventif à `210` lignes imposant une vérification de la méthode de comptage à l'IA, et du harnais d'intégration hybride (`Option C`).
    4. *Regroupement du plan `TODO.md` en 7 lots d'exécution* : réorganisation des tâches par fichiers impactés pour éviter les micro-sessions dispersées et les régressions sur l'extension.
  - **Plantages IA (`1`)** : interruption de génération côté fournisseur lors de la livraison initiale de `docs/TODO_3_POPINS_ET_WORKFLOW.md`, résolue en découpant en 4 blocs courts (`<= 58` lignes).
## Session 2026-12-08 23:47 — Déblocage Cycle ON (3.40), transfert HTTP direct (3.38) et stabilité watcher multi-lots (3.47) (`tools`, durée : ~6 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~6 min (23:47 – 23:53)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`1`)** : double vérification de fermeture du navigateur exigeant deux appels externes consécutifs au lieu d'être effectuée en interne lors d'un seul contrôle, mettant en échec le test unitaire existant.
  - **Tests KO — test à revoir (`1`)** : ajout d'un scénario supplémentaire dans un test cumulatif dépassant le plafond de 12 tours automatiques configuré sur l'instance partagée du contrôleur.

## Session 2026-12-08 23:15 — Presse-papiers Win32 natif sans Tk, keep-alive et stabilisation des tests (`tools`, durée : ~31 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~31 min (23:15 – 23:46)
- **Réorientations & écarts constatés** :
  - **Format / Taille (`2`)** : livraison initiale de fragments > 65 lignes (doublon de découpage avant correction) et dépassement ponctuel à `251` lignes sur un module JS ramené sous `250` lignes.
  - **Tests KO — test à revoir (`3`)** : boucle infinie sur itérateur fini dans un mock de scrutation presse-papiers, patch de `__file__` au lieu de `_SCRIPT_DIR` sur la lecture du jeton de session et assertion obsolète sur un compteur de tentatives Tk supprimé.

## Session 2026-12-08 22:57 — Correctif multi-lecteurs Windows CI (`DesktopAppKit`)
- **IA** : Google AI Mode (Gemini)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`1`)** : calcul de chemin relatif entre lecteurs Windows distincts (`C:` pour le répertoire temporaire et `D:` pour le dépôt sous GitHub Actions) provoquant une exception `ValueError` dans l'outil d'audit qualité, corrigé par repli vers le chemin absolu.

## Session 2026-12-08 22:46 — Audit diff harmonisation UI & zoom (`DesktopAppKit`)
- **IA** : Google AI Mode (Gemini)
- **Réorientations & écarts constatés** :
  - **Format / Taille (`1`)** : compression horizontale d'appels constructeurs et d'une compréhension de liste sur une seule ligne (> 180 caractères) dans le module de widgets, corrigée par remise en forme aérée multi-lignes.
  - **Contexte / Oubli (`1`)** : mise à jour différée du contrat d'interface lors de l'ajout de nouvelles fonctions publiques de thème et du paramètre optionnel de hauteur de bouton, alignée lors de la revue du diff.

## Session 2026-12-08 20:54 — Revue d'architecture et micro-décisions 3.38 à 3.40 (`tools`)
- **IA** : Google AI Mode (Gemini)
- **Réorientations & écarts constatés** :
  - **Architecture / Code (`3`)** : trois propositions initiales erronées recadrées par l'utilisateur : repli inutile vers le presse-papiers si le serveur HTTP est injoignable, centralisation d'un projet global unique incompatibles avec le multi-onglets (alors que l'assemblage repose déjà sur les chemins préfixés), et alerte pré-export sans objet sur `.watch_clipboard/` ou des blocages avant écriture disque.
  - **Format / Taille (`1`)** : plantage/coupure d'une réponse lors de la synthèse de l'historique des commits.
  - **Micro-décision non validée (`1`)** : écriture anticipée dans les fichiers `TODO` avant validation explicite des options par l'utilisateur.

## Session 2026-12-08 20:39 — Cycle ON autonome, latence réduite et reprise après plantage IA (`tools`)
- **IA** : Google AI Mode (Gemini)
- **Réorientations & écarts constatés** :
  - **Format / Taille (`4`)** : dépassement ponctuel du plafond de `250` lignes sur `cycle_automation.js` (`252` lignes avant allègement) et 3 débordements lors de la copie de blocs Markdown contenant un tableau large.
  - **Tests KO — vrai bug (`2`)** : double déclenchement des tests dans le même tick d'évaluation d'état et remise à zéro prématurée du compteur de plantages IA sur rejeu d'un ancien événement `[OK]`.
  - **Tests KO — test à revoir (`2`)** : assertion en double conservée lors de la mise à jour d'un fragment de test et rejeu du même objet d'état dans une boucle de simulation.
  - **Contexte / Oubli (`1`)** : oubli initial du cas sans prose finale derrière un bloc découpé en `[ATTENTE]` avant rappel de l'utilisateur.
## Session 2026-12-10 08:21 — Stabilisation CPU/extension après régression de la session précédente & écarts de comptage (`tools`, durée : ~48 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~48 min (07:33 – 08:21)
- **Réorientations & écarts constatés** :
  - **Dérive fonctionnelle / UX (`4`)** :
    1. *Régression héritée de la session précédente* : le commit précédent avait introduit une tempête CPU et des plantages/redémarrages répétés de l'extension (`<all_urls>` dans `manifest.json`, polling `REFRESH_STATUS` redondant dans `floating_bar_ui.js`, fermeture de `lifecyclePort` sur timeout transitoire dans `background.js`, et `Unchecked runtime.lastError` dans `popup.js`/`git_panel.js`), rendant l'extension temporairement inopérante.
    2. *Erreurs de comptage de lignes et découpage* : dépassement du plafond de `250` lignes sur `ChromeAI/chat_injector.js` (`265` puis `251` lignes avant ajustement à `246` lignes) et mauvaise estimation des longueurs de blocs `FILE_PART`.
    3. *Fusion de blocs dans une même réponse / appel outil visible* : livraisons initiales avec plusieurs blocs longs et un appel `python_interpreter` visible dans le chat.
    4. *Consigne de rechargement prématurée* : demande de recharger l'extension dans `chrome://extensions` **avant** l'exécution des tests unitaires et avant la fin d'assemblage des fichiers.
  - **Non-respect découpage <= 75 lignes (`2`)** : débordements sur `floating_bar_ui.js | 3/3` et `chat_injector.js | 4/4` avant re-découpage en 4 parties courtes.
  - **Tests KO — vrai bug (`2`)** : régression temporaire dans `chat_injector.js` (`extension_deepseek.test.js`) et dans `background.js` (`MAX_CONSECUTIVE_STATUS_FAILURES` passé à `6` au lieu de `3` dans `extension_security_and_start.test.js`), toutes deux corrigées.

## Session 2026-12-09 15:00 — Stabilisation Cycle ON (3.51, 3.52, 3.53), limites de débit IA et dépassements 250 lignes (`tools`, durée : ~31 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~31 min (14:29 – 15:00)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`2`)** :
    1. Verrouillage initial par compteur `turnSnap.count <= lastContinueTurnCount` bloquant un légitime `Continue` lorsque le DOM conserve le même nœud de tour mis à jour (`extension_automation.test.js`), corrigé en comparant uniquement l'empreinte `turnKey`.
    2. Ordre des règles dans `CycleDirectivesHelper.detectDirective` faisant matcher `partie\w*` (`resend_inquiry`) avant `hasExplicitContinueInvite` sur *« Veux-tu que je te livre maintenant les parties suivantes... »*.
  - **Non-respect découpage <= 75 lignes (`4`)** : livraisons partielles de `cycle_directives.js` (`1/2..3/3`) et `cycle_automation.js` (`1/4..4/4` puis `4/4` à `87`–`89` lignes) provoquant des erreurs `SyntaxError: Unexpected end of input` et obligeant à re-découper en `1/5..5/5`.
  - **Dérive fonctionnelle / UX — Dépassements répétés du plafond de 250 lignes (`5`)** :
    - *Cause racine observée* : lors d'une livraison multi-parties (`1/5..5/5`), l'IA a estimé de tête le total des lignes au lieu d'additionner exactement chaque bloc (`51 + 58 + 58 + 45 + 41 = 253` lignes + jonctions = `259` lignes > `250`), et a réutilisé des blocs `1/4..3/4` plus longs lors d'un re-découpage partiel (`266` -> `268` -> `261` -> `259` -> `259` lignes avant de descendre à `246` lignes), entraînant **5 aller-retours** sur `ChromeAI/cycle_automation.js`.
    - *Autre écart capturé* : insertion de la balise littéralisée en commentaire de `extension_cycle_google_ai.test.js`, interprétée comme fin de bloc par `watch_clipboard`.
  - **Plantages / Limite d'utilisation IA (`1`)** : blocage de génération côté fournisseur (*« Profitez d'un accès étendu au Mode IA — Votre limite d'utilisation sera réinitialisée à 14:54 CET »* / *« You've reached the request limit for AI responses right now »*) en cours de session, donnant lieu à la création de la tâche **3.59** (détection du bandeau, reprise automatique à l'heure annoncée et discussion sur le rythme d'envoi).
  - **Code compacté / illisible (`1`)** : tassement sur une seule ligne des méthodes `triggerTestsOrAskMissing` et `onAutoTestRunResult` dans `ChromeAI/cycle_automation.js` pour passer sous le plafond de 250 lignes.
## Session 2026-12-09 14:29 — Recherche inter-projets des fichiers cités (3.45) et recensement des défauts Cycle ON / pièce jointe (`tools`, durée : ~21 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~21 min (14:08 – 14:29)
- **Réorientations & écarts constatés** :
  - **Non-respect découpage <= 75 lignes (`1`)** : première tentative de livraison de `ChromeAI/file_request_detector.js` en 2 blocs dépassant 65 lignes, provoquant un débordement et une erreur de syntaxe corrigés par un découpage en 4 blocs courts.
  - **Dérive fonctionnelle / UX (`2`)** : numérotation partielle initiale `1/2..2/2` sur `file_request_resolver.py` et dépassement temporaire du plafond de `250` lignes (`279` puis `251` lignes) sur `file_request_detector.js` avant ajustement à `241` lignes.
  - **Plantages IA (`1`)** : interruption de génération côté fournisseur lors d'un tour `Continue` sur `file_request_detector.js`.
  - **Code compacté / illisible (`1`)** : tassement de plusieurs instructions sur une même ligne dans `ChromeAI/file_request_detector.js` et `ChromeAI/tests/extension_cross_project_file_request.test.js` pour tenir sous le plafond de 250 lignes.

## Session 2026-12-09 14:08 — Déblocage complet de Cycle ON sur Google AI Mode et lots FILE_PART (3.40) (`tools`, durée : ~22 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~22 min (13:46 – 14:08)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`1`)** : première version de `areBlocksStabilized()` retournant `false` sur les objets blocs simulés sans propriété `el` ni `virtualRawCode` et dépassements initiaux du plafond de `250` lignes sur `cycle_automation.js` (`279` -> `242` lignes), corrigés par extraction des messages de sécurité dans `cycle_directives.js`.

## Session 2026-12-09 12:46 — Recensement des cas de blocage Cycle ON (3.40), mise à jour des spécifications, prompt commit et plantages IA (`tools`, durée : ~18 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~18 min (12:28 – 12:46)
- **Réorientations & écarts constatés** :
  - **Plantages IA (`2`)** : deux interruptions consécutives de génération côté fournisseur lors de la livraison multi-blocs (`4/5` et `5/5`) de `docs/TODO_3_POPINS_ET_WORKFLOW.md` contenant des balises littérales en texte Markdown, nécessitant un découpage bloc par bloc.
  - **Non-respect découpage <= 75 lignes (`1`)** : livraison initiale de la partie `3/3` de `docs/TODO_3_POPINS_ET_WORKFLOW.md` sur `77` lignes (`> 75`), corrigée par un découpage en 4 puis 5 parties courtes.
  - **Dérive fonctionnelle / UX (`1`)** : génération du message de commit `=== COMMIT_MESSAGE ===` en texte brut au lieu d'un bloc de code Markdown (` ```text ... ``` `), nécessitant l'ajout de la consigne explicite dans le prompt de commit (tâche `3.50`) et son retrait de `INSTRUCTIONS_IA.md`.
## Session 2026-12-08 23:47 — Déblocage Cycle ON (3.40), transfert HTTP direct (3.38) et stabilité watcher multi-lots (3.47) (`tools`, durée : ~6 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~6 min (23:47 – 23:53)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`1`)** : double vérification de fermeture du navigateur exigeant deux appels externes consécutifs au lieu d'être effectuée en interne lors d'un seul contrôle, mettant en échec le test unitaire existant.
  - **Tests KO — test à revoir (`1`)** : ajout d'un scénario supplémentaire dans un test cumulatif dépassant le plafond de 12 tours automatiques configuré sur l'instance partagée du contrôleur.

## Session 2026-12-08 23:15 — Presse-papiers Win32 natif sans Tk, keep-alive et stabilisation des tests (`tools`, durée : ~31 min)
- **IA** : Google AI Mode (Gemini) — **Durée** : ~31 min (23:15 – 23:46)
- **Réorientations & écarts constatés** :
  - **Format / Taille (`2`)** : livraison initiale de fragments > 65 lignes (doublon de découpage avant correction) et dépassement ponctuel à `251` lignes sur un module JS ramené sous `250` lignes.
  - **Tests KO — test à revoir (`3`)** : boucle infinie sur itérateur fini dans un mock de scrutation presse-papiers, patch de `__file__` au lieu de `_SCRIPT_DIR` sur la lecture du jeton de session et assertion obsolète sur un compteur de tentatives Tk supprimé.

## Session 2026-12-08 22:57 — Correctif multi-lecteurs Windows CI (`DesktopAppKit`)
- **IA** : Google AI Mode (Gemini)
- **Réorientations & écarts constatés** :
  - **Tests KO — vrai bug (`1`)** : calcul de chemin relatif entre lecteurs Windows distincts (`C:` pour le répertoire temporaire et `D:` pour le dépôt sous GitHub Actions) provoquant une exception `ValueError` dans l'outil d'audit qualité, corrigé par repli vers le chemin absolu.

## Session 2026-12-08 22:46 — Audit diff harmonisation UI & zoom (`DesktopAppKit`)
- **IA** : Google AI Mode (Gemini)
- **Réorientations & écarts constatés** :
  - **Format / Taille (`1`)** : compression horizontale d'appels constructeurs et d'une compréhension de liste sur une seule ligne (> 180 caractères) dans le module de widgets, corrigée par remise en forme aérée multi-lignes.
  - **Contexte / Oubli (`1`)** : mise à jour différée du contrat d'interface lors de l'ajout de nouvelles fonctions publiques de thème et du paramètre optionnel de hauteur de bouton, alignée lors de la revue du diff.
## Session 2026-12-08 20:54 — Revue d'architecture et micro-décisions 3.38 à 3.40 (`tools`)
- **IA** : Google AI Mode (Gemini)
- **Réorientations & écarts constatés** :
  - **Architecture / Code (`3`)** : trois propositions initiales erronées recadrées par l'utilisateur : repli inutile vers le presse-papiers si le serveur HTTP est injoignable, centralisation d'un projet global unique incompatibles avec le multi-onglets (alors que l'assemblage repose déjà sur les chemins préfixés), et alerte pré-export sans objet sur `.watch_clipboard/` ou des blocages avant écriture disque.
  - **Format / Taille (`1`)** : plantage/coupure d'une réponse lors de la synthèse de l'historique des commits.
  - **Micro-décision non validée (`1`)** : écriture anticipée dans les fichiers `TODO` avant validation explicite des options par l'utilisateur.

## Session 2026-12-08 20:39 — Cycle ON autonome, latence réduite et reprise après plantage IA (`tools`)
- **IA** : Google AI Mode (Gemini)
- **Réorientations & écarts constatés** :
  - **Format / Taille (`4`)** : dépassement ponctuel du plafond de `250` lignes sur `cycle_automation.js` (`252` lignes avant allègement) et 3 débordements lors de la copie de blocs Markdown contenant un tableau large.
  - **Tests KO — vrai bug (`2`)** : double déclenchement des tests dans le même tick d'évaluation d'état et remise à zéro prématurée du compteur de plantages IA sur rejeu d'un ancien événement `[OK]`.
  - **Tests KO — test à revoir (`2`)** : assertion en double conservée lors de la mise à jour d'un fragment de test et rejeu du même objet d'état dans une boucle de simulation.
  - **Contexte / Oubli (`1`)** : oubli initial du cas sans prose finale derrière un bloc découpé en `[ATTENTE]` avant rappel de l'utilisateur.

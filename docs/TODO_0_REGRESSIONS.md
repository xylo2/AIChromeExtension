# Lot 0 — Réparation des régressions post-commit `8ef06dd6` (`ChromeAI` & `watch_clipboard`)

Plan de remise en état fonctionnelle suite à l'audit du `git diff` entre `8ef06dd607bd2dce7522621143dbb8c64801da8a` et `HEAD`.
**Règle d'exécution** : traiter chaque étape dans l'ordre et valider 100 % des tests unitaires et E2E avant de passer à la suivante.

---

## Étape 4 — Fiabiliser l'extraction des chemins de fichiers cités (`file_request_detector.js`)
- [ ] **5.4 [DÉTECTION FICHIERS CITÉS — FAUX NÉGATIFS]**
  (`ChromeAI/file_request_detector.js`, `ChromeAI/tests/extension_file_request.test.js`) :
  - *Problème* : le filtrage par `slashBases` et la regex `INLINE_FILE_RE` élargie avec des caractères Unicode sous `/i` peuvent masquer des chemins légitimes cités dans la réponse de l'assistant.
  - *Correctifs à appliquer* :
    1. Simplifier `INLINE_FILE_RE` en séparant le nettoyage des délimiteurs typographiques (`«»“”‘’•◦▪▸►`) de la regex de capture des chemins ASCII (`[A-Za-z0-9_.-]`).
    2. Ne dédupliquer `nom.ext` vs `dossier/nom.ext` que si `dossier/nom.ext` résout effectivement vers le même fichier (ou laisser `RequestedFilesResolver` trancher côté Python).

---

## Étape 5 — Stabilité démon : anti-pic CPU, anti-fantômes, logs d'erreurs réelles, arrêt différé & multi-onglets
- [ ] **5.6 [STABILITÉ DÉMON & LOGS D'ERREURS APPLICATIVES : ANTI-PIC CPU, ANTI-FANTÔMES & ANTI-ARRÊTS]**
  (`watch_clipboard/clipboard_watcher/watcher.py`, `watch_clipboard/watch_clipboard.py`, `watch_clipboard/clipboard_watcher/win32_process_helper.py`, `watch_clipboard/clipboard_watcher/native_host.py`, `watch_clipboard/clipboard_watcher/native_host_process.py`) :
  1. **Journalisation ciblée des vraies erreurs applicatives dans `.native_host/watch_clipboard_stderr.log` (sans bruit métier)** : rediriger uniquement `stderr` du démon (garder `stdout` hors fichier pour ne jamais polluer avec `[OK]`, `[ATTENTE]`, `[SYNTAXE]`, `[TRUNC]` ou `[REJET]`), installer `sys.excepthook` et `threading.excepthook` avec traceback complet, journaliser les vraies anomalies techniques (exceptions HTTP/socket non réseau-client, échecs `Popen`/crashs de sous-processus, erreurs Win32/presse-papiers persistantes, conflits de port/verrou, erreurs `native_host.py` et motif d'arrêt) avec rotation auto > `512 Ko`.
  2. **Backoff adaptatif & anti-boucle verrou presse-papiers (`watcher.py`)** : plafonner les tentatives sur un même `seq_num` verrouillé (`current is None`), avancer `_last_seq_num` après échec de lecture et espacer progressivement la scrutation au repos (`0.15 s` -> `0.5 s` après `5 s` d'inactivité).
  3. **Verrou d'instance unique & purge des zombies (`watch_clipboard.py`, `win32_process_helper.py`)** : poser un verrou exclusif (`PID` / `msvcrt.locking`) pour empêcher deux démons simultanés sur le même port et nettoyer systématiquement tout processus `watch_clipboard.py` zombie avant démarrage.
- [ ] **5.7 [ARRÊT AUTOMATIQUE DIFFÉRÉ APRÈS FERMETURE DE CHROME (SI LANCÉ PAR L'EXTENSION)]**
  (`watch_clipboard/clipboard_watcher/native_host.py`, `watch_clipboard/clipboard_watcher/watcher.py`, `watch_clipboard/config_watch_clipboard.ini`, `ChromeAI/popup.html`, `ChromeAI/popup.js`) :
  1. Marquer explicitement les instances démarrées par l'extension (`WATCH_CLIPBOARD_LAUNCHED_BY=extension` + `WATCH_CLIPBOARD_BROWSER_EXE`), en laissant les instances lancées en console actives sans limite de durée.
  2. Arrêter proprement le watcher après un délai configurable (ex. `60 s` par défaut, paramètre `browser_close_timeout_sec` dans `config_watch_clipboard.ini` et champ dans la popup) dès qu'aucun processus navigateur n'est plus actif, sans arrêt prématuré lors de la veille du Service Worker MV3.
- [ ] **5.8 [MULTI-ONGLETS SIMULTANÉS SUR DES PROJETS DIFFÉRENTS AVEC UN SEUL WATCHER]**
  (`ChromeAI/content.js`, `ChromeAI/bg_routes.js`, `ChromeAI/test_actions.js`, `watch_clipboard/clipboard_watcher/test_runner_api.py`, `watch_clipboard/clipboard_watcher/build_api.py`) :
  1. Isoler le projet actif par onglet via `sessionStorage` (`3.39`) au lieu du stockage global `activeWorkspaceProject`, et transmettre systématiquement `project` dans chaque requête HTTP (`GET_TEST_RUNNER_ARGS`, `START_PROJECT_TESTS`, `POLL_TEST_STREAM`, `GET_SYNTAX_ERROR`, `GIT_*`, `EXPORT_*`).
  2. Indexer l'état de streaming des tests et du build par projet (`_states[project]`) dans `LiveTestManager` et `PackageBuildRunner` afin de permettre l'exécution simultanée sur deux projets distincts.

---

## Étape 6 — Audit final & validation globale avant commit
- [ ] **5.5 [VALIDATION COMPLÈTE & PRÉ-COMMIT]** :
  1. Exécuter `python run_tests_clip.py --no-clipboard` (100 % pass, 0 warning, couverture ≥ 85 %, taille fichiers ≤ 250 lignes et fonctions ≤ 35 lignes).
  2. Tester manuellement dans Chrome : rechargement à chaud de `ChromeAI`, clic sur `🔴 Watcher OFF` / `Démarrer` depuis la popup, copie d'un bloc et exécution d'un tour `Cycle ON`.
  3. Mettre à jour `docs/SPECIFICATIONS_FONCTIONNELLES.md` et insérer l'entrée de session dans `JOURNAL_REORIENTATIONS_IA.md`.

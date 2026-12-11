# Lot 1 — Bugs fonctionnels & qualité code

*(Les tâches `1.2`, `1.3`, `1.4` et `1.5` du Lot 1 ont été réalisées, testées au vert et supprimées.)*

## Lot 2 — Logs popup, configuration `rootDir`, `git commit` & ergonomie popup
- [ ] **1.1 [CRITIQUE — LOGS POPUP]** `GET /activity-log?system_only=1` dans `watch_clipboard/clipboard_watcher/http_routes.py` ignore le paramètre `system_only` et n'inclut pas `watch_clipboard_stderr.log` (`read_stderr_entries`), affichant les `[OK]`/`[COMPLET]` déjà présents dans *Suivi d'assemblage*.
- [ ] **1.6 [MOYEN — CLÉ ROOTDIR POPUP]** `ChromeAI/bg_routes.js` (`saveDiagConfig`) sauvegarde `savedRootDir` sans synchroniser `customRootDir` lu par `ChromeAI/popup.js` (`loadStoredConfig`), faisant réapparaître l'ancien chemin à la réouverture de la popup.
- [ ] **1.7 [MINEUR — GIT COMMIT --ONLY]** `GitOperations._execute_commit` (`watch_clipboard/clipboard_watcher/git_api.py`) combine `git add -A -- <files>` et `git commit --only -- <files>`, pouvant contourner l'index préparé lors d'un commit partiel.
- [ ] **1.8 [MINEUR — BOUTON STOP POPUP]** `WatcherPopupController.bindLifecycleButtons` (`ChromeAI/popup.js`) laisse `stopBtn` désactivé si `STOP_WATCHER` échoue sans objet `state` complet dans la réponse.

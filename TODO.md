# TODO — Workspace `tools` (`watch_clipboard` & `ChromeAI`)

> **Règle impérative** : avant toute implémentation, soumettre **une seule micro-décision à la fois** (options nommées A, B, C… + option recommandée) à validation utilisateur.

## Priorité haute — Qualité statique
- [ ] **2.3 [COMPRÉHENSIONS PYTHON — OPTION A VALIDÉE]** (`TestsRunner/src/tests_runner/`) : bloquer par analyse AST toute compréhension (`ListComp`, `SetComp`, `DictComp`, `GeneratorExp`) dépassant `88` caractères sur une ligne ou ayant `len(node.generators) > 1` ou `sum(len(g.ifs) for g in node.generators) > 1` (voir `docs/TODO_2_QUALITE_ET_TESTS.md`).

## Priorité basse — Améliorations futures
- [ ] **3.2** — Étendre la liste des navigateurs dans `native_host.py` (`BROWSER_EXECUTABLES`) et `win32_process_helper.py` (`KNOWN_BROWSERS` : Zen, Floorp, Waterfox) pour la fermeture automatique différée.
- [ ] **3.3** — Ignorer les contenus presse-papiers ou requêtes HTTP géants (`> 10 Mo` dans `watcher.py`, `> 15 Mo` dans `status_server.py._read_json_body`) pour éviter tout pic RAM sur copie de fichier binaire/Base64.
- [ ] **3.80 [ARCHITECTURE]** — Unifier le double parseur de balises `FILE` / `FILE_PART` / `DELETE_FILE` entre `parser.py` (`ClipboardBlockParser`) et `assembler.py` (`FileAssembler`).
- [ ] **3.81 [ARCHITECTURE]** — Centraliser les clés `chrome.storage.local` (`customRootDir`/`savedRootDir`, `gmcAutoCycle`, etc.) dans un module `ChromeAI/storage_schema.js`.
- [ ] **3.82 [RÉSILIENCE]** — Rendre atomique l'écriture disque dans `assembler.py` et `file_lock_manager.py` via fichier temporaire adjacent + `os.replace()`.
- [ ] **3.83 [PERFORMANCE]** — Ajouter un cache d'indexation court (TTL `5 s`, invalidé sur événement `FileAssembler`) dans `RequestedFilesResolver` (`file_request_resolver.py`) pour éviter les `os.walk` répétés.
- [ ] **3.84 [PERFORMANCE]** — Remplacer le polling HTTP `/status` (`2,5 s`) par un flux Server-Sent Events (`/events`) dans `status_server.py` et `background.js` pour un retour instantané (`< 20 ms`).
- [ ] **3.85 [QUALITÉ & PRÉ-COMMIT]** — Vérifier les plafonds de taille (`250` lignes/fichier, `35` lignes/fonction) dans `git_precommit.py` avant commit et découper les suites de tests `> 250` lignes (`business_workflows_e2e.test.js`, `extension_file_request.test.js`, `real_server_harness.js`).

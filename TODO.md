# TODO — Workspace `tools` (`watch_clipboard` & `ChromeAI`)

## Priorité basse — Améliorations futures
- [ ] **3.2** — Étendre la liste des navigateurs dans `native_host.py` (`BROWSER_EXECUTABLES`) et `win32_process_helper.py` (`KNOWN_BROWSERS` : Zen, Floorp, Waterfox) pour la fermeture automatique différée.
- [ ] **3.3** — Ignorer les contenus presse-papiers ou requêtes HTTP géants (`> 10 Mo` dans `watcher.py`, `> 15 Mo` dans `status_server.py._read_json_body`) pour éviter tout pic RAM sur copie de fichier binaire/Base64.

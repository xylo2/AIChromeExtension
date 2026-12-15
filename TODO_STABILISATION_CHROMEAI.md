# TODO — Stabilisation ChromeAI, Popup < 600 px & Tests E2E Chromium

> **Règle impérative (`INSTRUCTIONS_IA.md`)** : traiter **un seul fichier source par tour**, valider les tests unitaires/E2E avant d'enchaîner, et soumettre **une seule micro-décision métier à la fois** avant toute nouvelle évolution.

---

## 1. Ce qui est déjà fait et validé (174/174 tests OK, 33 scénarios E2E Chromium OK)
1. **Suppression de la boucle `watch_lifecycle` & arrêt franc (`STOP_WATCHER`)** :
   - `tools/ChromeAI/bg_native_helper.js` (`ensureLifecyclePort()` appelle `closeLifecyclePort()`, aucun port permanent ouvert).
   - `tools/ChromeAI/bg_native_flow.js` (`stopWatcherFlow()` purge immédiatement `lastOnlineState`, met `consecutiveStatusFailures` au max et attend `4500 ms`).
2. **Déblocage du sélecteur de projet `<select>` & ancrage bas-droite de `🔴 Watcher OFF`** :
   - `tools/ChromeAI/panel_resize_math.js` + `tools/ChromeAI/panel_drag_helper.js` (`isInteractiveTarget()` exclut `select/button/input/...` du drag ; `resetToDefaultCorner(panel, "floating_bar")` réinitialise le style inline ; écouteur `resize` conservé).
   - `tools/ChromeAI/floating_bar_ui.js` (appelle `PanelDragHelper.resetToDefaultCorner(floatingBar, "floating_bar")` dès que `!st?.running`).
3. **Report du scan des fichiers cités en fin de rédaction IA (`2500 ms` sécurité)** :
   - `tools/ChromeAI/file_request_bar_ui.js` + `tools/ChromeAI/file_request_detector.js` (`isAiGenerating()` + minuteur `STREAM_IDLE_FALLBACK_MS = 2500`).
4. **Popup compactée (`< 600 px`) & sauvegarde automatique (`change`)** :
   - `tools/ChromeAI/popup.css` (`520 px` de large, `.config-grid` 2 colonnes, `.log-box` à `90 px`), `tools/ChromeAI/popup.html` et `tools/ChromeAI/popup.js` (`saveConfig(silent)` sur `change` des 4 paramètres).
5. **Nouveaux tests E2E Chromium (`e2e_ui_and_stop_scenarios.py` & `e2e_assertions.py`)** :
   - Scénarios 30 à 33 couvrant l'ancrage bas-droite de `🔴 Watcher OFF`, l'ouverture du sélecteur `.gmc-project-select` sans blocage drag, l'arrêt franc sans auto-relance ni port `watch_lifecycle` et la hauteur de `popup.html` sous `600 px`.

---

## 2. Chantier suivant — Cache court 5 s sur la recherche de fichiers (`TODO.md` 3.83) & logs `.native_host`
* **Cache `RequestedFilesResolver`** (`tools/watch_clipboard/clipboard_watcher/file_request_resolver.py`) :
  - Mettre en cache l'index `(rel_path, lower_basename)` des fichiers du workspace pendant `5.0 s` (`time.monotonic()`), et invalider ce cache dès qu'un fichier est écrit ou supprimé dans `FileAssembler` (`assembler.py`).
* **Unification des deux répertoires `.native_host` sur ton poste** :
  - Après rechargement de `ChromeAI` dans `chrome://extensions`, exécuter `python C:\git\tools\watch_clipboard\install_native_host.py <ID_EXTENSION>` pour pointer le registre Windows uniquement vers `C:\git\tools\watch_clipboard\.native_host`, puis supprimer l'ancien dossier vestige `C:\git\tools\.native_host`.

---

## 3. Découpage des modules > 250 lignes (`DECOUPAGE_CHROMEAI_GUIDE.md`)
* Résorber les 13 fichiers JS > 250 lignes (`popup.js`, `floating_bar_ui.js`, etc.) et les 3 fonctions > 50 lignes (`background.js::broadcastStateToTabs`, `file_attacher.js::selectCompatibleFileInput`, `extension_grouping.test.js::createDomSandbox`).

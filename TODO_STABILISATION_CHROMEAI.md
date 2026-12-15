# TODO — Stabilisation ChromeAI, Cycle de vie, Barre flottante & Tests E2E

> **Règle impérative (`INSTRUCTIONS_IA.md`)** : traiter **un seul fichier source par tour**, valider les tests unitaires/E2E avant d'enchaîner, et soumettre **une seule micro-décision métier à la fois** avant toute nouvelle évolution.

---

## 1. Travail déjà réalisé dans la session du 15/12/2026 (08h56–09h27)
1. **`tools/ChromeAI/bg_native_helper.js`** : suppression de l'ouverture du port persistant `watch_lifecycle` dans `ensureLifecyclePort()` (remplacé par `this.closeLifecyclePort()`) pour éliminer la boucle de reconnexion et les `read fail` lors de la mise en veille du Service Worker MV3.
2. **`tools/ChromeAI/bg_native_flow.js`** : réinitialisation immédiate de `svc.consecutiveStatusFailures` et `svc.lastOnlineState = null` avant et après `POST /shutdown` dans `stopWatcherFlow()`, avec attente étendue à `4500 ms` pour un arrêt franc sans auto-redémarrage.
3. **`tools/ChromeAI/panel_resize_math.js` (nouveau) & `tools/ChromeAI/panel_drag_helper.js`** :
   - Extraction des calculs géométriques dans `GmcPanelResizeMathHelper`.
   - Ajout de `PanelDragHelper.isInteractiveTarget(target)` dans `beginPanelDrag()` pour ne plus bloquer `mousedown` sur `<select>`, `<button>`, `<input>`, etc. (débloque l'ouverture du sélecteur de projet).
   - Ajout de `PanelDragHelper.resetToDefaultCorner(panel, "floating_bar")` pour réinitialiser le style inline lorsque la barre repasse en mode réduit `OFF`.
4. **`tools/ChromeAI/floating_bar_ui.js`** : appel à `PanelDragHelper.resetToDefaultCorner(floatingBar, "floating_bar")` dès que `!st?.running` dans `syncBarVisibility()` (ancrage fixe en bas à droite).
5. **`tools/ChromeAI/manifest.json` & `tools/ChromeAI/bg_tab_reinjector.js`** : déclaration de `panel_resize_math.js` juste avant `panel_drag_helper.js`.

---

## 2. Étape immédiate — Corriger les 4 tests JS en échec (62/66 -> 66/66)

### Échec 1 & 2 : Tests liés à l'ancien port `watch_lifecycle` (micro-décision Option A validée)
* **`tools/ChromeAI/tests/extension_lifecycle_port.test.js` (ligne 79)** :
  - *Cause* : le test vérifiait l'ouverture de `chrome.runtime.connectNative` (`0 !== 1`) pour `watch_lifecycle`.
  - *Action* : mettre à jour ce test pour vérifier qu'aucun port permanent `connectNative` n'est ouvert au passage `ON` et qu'un appel à `STOP_WATCHER` purge immédiatement `lastOnlineState` et passe `running` à `false` sans attendre 15 s de grâce.
* **`tools/ChromeAI/tests/extension_orphans.test.js` (ligne 102)** :
  - *Cause* : `TypeError: disconnectCb is not a function` car le test simulait `connectNative` et invoquait le callback `onDisconnect` sur `ensureLifecyclePort()`.
  - *Action* : adapter le test d'invalidation/reconnexion pour tester `GmcBgTabReinjector` et la gestion d'hôte absent sans dépendre de `disconnectCb` sur `ensureLifecyclePort()`.

### Échec 3 : Liste manuelle des modules dans `extension_logic.test.js`
* **`tools/ChromeAI/tests/extension_logic.test.js` (lignes 12–38, constante `JS_MODULES`)** :
  - *Cause* : `manifest.json` contient désormais `'panel_resize_math.js'` juste avant `'panel_drag_helper.js'`, mais `JS_MODULES` dans `extension_logic.test.js` ne le liste pas encore (et vérifier aussi la liste de modules chargés dans `extension_todo_panel.test.js`).
  - *Action* : ajouter `'panel_resize_math.js'` avant `'panel_drag_helper.js'` dans `JS_MODULES` (et dans le tableau `extra` ou les chargeurs isolés concernés).

### Échec 4 : Repli autonome de `PanelDragHelper` sans `GmcPanelResizeMathHelper`
* **`tools/ChromeAI/tests/extension_todo_panel.test.js` (ligne 62 : `'420px' !== '540px'`)** :
  - *Cause* : `extension_todo_panel.test.js` charge `panel_drag_helper.js` de façon isolée sans `panel_resize_math.js`, et le repli local de `PanelDragHelper.computeResizedRect` retournait la taille initiale (`420px`) au lieu de calculer `startRect.right + dx` (`540px`).
  - *Action* : charger `panel_resize_math.js` avant `panel_drag_helper.js` dans `extension_todo_panel.test.js` **et** compléter le fallback local de `PanelDragHelper.computeResizedRect` dans `panel_drag_helper.js`.
---

## 3. Chantiers restants (à traiter après retour au vert des 66/66 tests JS)

### A. Taille de `floating_bar_ui.js` (279 lignes > 250)
* **`tools/ChromeAI/floating_bar_ui.js`** dépasse de 29 lignes le plafond de 250 lignes.
* *Action* : extraire `_createBarControls()` et `formatCleanEventPill()` vers `tools/ChromeAI/floating_bar_widgets.js` (conformément au Lot C de `DECOUPAGE_CHROMEAI_GUIDE.md`), et déclarer `floating_bar_widgets.js` dans `manifest.json`, `bg_tab_reinjector.js` et `extension_logic.test.js`.

### B. Popup `watch_clipboard` coupée en hauteur (< 600 px) + sauvegarde auto
* *Problème* : `ChromeAI/popup.html` et `ChromeAI/popup.css` (`width: 340px`, 1 seule colonne) dépassent les 600 px max autorisés par Chrome et obligent à scroller.
* *Action (soumettre micro-décision métier avant de coder)* : passer la popup à `520 px` de large en grille 2 colonnes pour la section Configuration, réduire `.log-box` à `max-height: 95px` afin que 100 % des contrôles tiennent sous `540 px` sans scroll, et ajouter la sauvegarde automatique `input`/`change`.

### C. Performance CPU & unification des logs `.native_host`
* *Performance (`TODO.md` 3.83)* : ajouter un cache court (TTL `5 s`, invalidé sur écriture `FileAssembler`) dans `watch_clipboard/clipboard_watcher/file_request_resolver.py` pour éviter les `os.walk` répétés sur tout `C:\git` pendant le streaming IA.
* *Logs `.native_host` en double* : exécuter `python C:\git\tools\watch_clipboard\install_native_host.py <ID_EXTENSION>` après rechargement de l'extension pour pointer le registre Windows uniquement vers `C:\git\tools\watch_clipboard\.native_host`, et supprimer l'ancien dossier vestige `C:\git\tools\.native_host`.

### D. Nouveaux tests E2E Chromium (`ChromeAI/tests/e2e/` & `run_e2e_chromium.py`)
* Ajouter des scénarios Playwright vérifiant :
  1. **Position bas-droite de `🔴 Watcher OFF`** au chargement initial et après bascule `ON -> OFF` (`Math.abs((viewport.width - rect.right) - 16) <= 4`).
  2. **Ouverture effective du sélecteur `<select>` projet** (`mousedown` non bloqué par `defaultPrevented` et changement réel de `activeProject`).
  3. **Hauteur de `popup.html`** dans un viewport `360x600` (`scrollHeight <= 600`).
  4. **Arrêt franc (`STOP_WATCHER`)** sans auto-redémarrage ni réouverture du port `watch_lifecycle`.
  5. **Rechargement à chaud de l'extension** (`chrome.runtime.reload()` / réinjection) sans doublon de barre ni clignotement.

### E. Qualité globale restante (`DECOUPAGE_CHROMEAI_GUIDE.md`)
* Résorber les 13 autres fichiers JS > 250 lignes, les 3 fonctions > 50 lignes (`background.js::broadcastStateToTabs`, `file_attacher.js::selectCompatibleFileInput`, `extension_grouping.test.js::createDomSandbox`) et les 14 suites de tests > 90 lignes.

# Lot 0 — Réparation des régressions post-commit `8ef06dd6` (`ChromeAI` & `watch_clipboard`)

Plan de remise en état fonctionnelle suite à l'audit du `git diff` entre `8ef06dd607bd2dce7522621143dbb8c64801da8a` et `HEAD`.
**Règle d'exécution** : traiter chaque étape dans l'ordre et valider 100 % des tests unitaires et E2E avant de passer à la suivante.

---

## Étape 1 — Rétablir le démarrage fiable du watcher & la configuration racine (`popup` / `native_host`)
- [ ] **5.1 [DEMARRAGE KO — CHEMIN RACINE & NATIVE HOST]**
  (`ChromeAI/popup.html`, `ChromeAI/popup.js`, `ChromeAI/popup_view.js`, `ChromeAI/background.js`, `watch_clipboard/clipboard_watcher/native_host.py`) :
  - *Problème* : la suppression de `rootDirInput` dans `popup.html` et l'envoi systématique de `targetDir: "."` empêchent de corriger le répertoire cible lorsque l'hôte natif est invoqué depuis un autre contexte, et la perte de `savedRootDir` casse l'aperçu CLI et la commande `install_native_host.py`.
  - *Correctifs à appliquer* :
    1. Rétablir le champ configurable `rootDirInput` (défaut `C:\git`, persisté dans `savedRootDir`) dans `popup.html`, `popup_view.js` et `popup.js`.
    2. Dans `popup.js`, protéger tous les appels `chrome.runtime.sendMessage` en consommant `chrome.runtime.lastError` et nettoyer le `setInterval` sur `unload` / `pagehide`.
    3. Dans `native_host.py` (`_start_watcher_process`), journaliser systématiquement la commande exacte (`cmd`), `cwd` et les erreurs de démarrage dans `watch_clipboard_stderr.log` si le processus fils se termine dans les `500 ms`, et renvoyer l'extrait `stderr` dans la réponse JSON en cas d'échec.

---

## Étape 2 — Corriger la réinjection à chaud lors du rechargement de l'extension (`bg_native_helper.js`)
- [ ] **5.2 [BARRE FLOTTANTE DISPARAÎT AU RECHARGEMENT EXTENSION]**
  (`ChromeAI/bg_native_helper.js`, `ChromeAI/content.js`, `ChromeAI/tests/extension_orphans.test.js`) :
  - *Problème* : dans `reinjectContentScripts()`, la sonde `Boolean(window.GmcCodeBlockManager || window.__gmcInitialized)` abandonne l'injection (`continue`) dès que les anciennes classes existent encore dans l'onglet, alors que l'ancienne instance vient de détecter l'invalidation de `chrome.runtime.id` et détruit son DOM (`stopOrphanedInstance`).
  - *Correctifs à appliquer* :
    1. Stocker l'identifiant d'instance `window.__gmcRuntimeId = chrome.runtime.id` dans `content.js`.
    2. Dans `reinjectContentScripts()`, ne sauter l'onglet **que** si `window.__gmcInitialized === true && window.__gmcRuntimeId === chrome.runtime.id` ; sinon, exécuter `buildTabResetFunction()` puis réinjecter `styles.css` et les scripts.
    3. Vérifier dans `content.js` que les déclarations de classes (`class ...`) ou leur exposition `window.Gmc...` supportent une réinjection propre sans `SyntaxError: Identifier has already been declared` (en encapsulant ou en chargeant via `manifest.json` / IIFE si nécessaire).

---

## Étape 3 — Supprimer le double envoi automatique de `Continue` en mode `Cycle ON`
- [ ] **5.3 [DOUBLON CONTINUE EN MODE CYCLE ON]**
  (`ChromeAI/block_manager.js`, `ChromeAI/suite_banner.js`, `ChromeAI/cycle_automation.js`, `ChromeAI/tests/extension_autosuite_cancel.test.js`) :
  - *Problème* : lors de la purge d'un bloc en mode `Cycle ON`, `CodeBlockManager.copyAndPurgeTargets()` déclenche `maybeAutoSendSuite()` (`SuiteBannerHelper` -> envoi `Continue` après `2,8 s`), pendant que `CycleAutomationHelper.evaluateDirectives()` détecte simultanément `[OK]` + directive `continue` et déclenche un second envoi `Continue`.
  - *Correctifs à appliquer* :
    1. Unifier le pilotage de `Continue` : lorsque `CycleAutomationHelper` est actif (`autoCycleEnabled`), désactiver l'auto-envoi parallèle de `SuiteBannerHelper.scheduleAutoSuite()` (réserver `SuiteBannerHelper` uniquement à l'affichage du compte à rebours ou au mode manuel) afin de garantir **strictement 1 seul envoi `Continue` par tour**.
    2. Ajouter un verrou anti-double-envoi dans `CycleDirectivesHelper.dispatchPrompt()` si un prompt identique a déjà été émis sur le même `turnKey`.

---

## Étape 4 — Fiabiliser l'extraction des chemins de fichiers cités (`file_request_detector.js`)
- [ ] **5.4 [DÉTECTION FICHIERS CITÉS — FAUX NÉGATIFS]**
  (`ChromeAI/file_request_detector.js`, `ChromeAI/tests/extension_file_request.test.js`) :
  - *Problème* : le filtrage par `slashBases` et la regex `INLINE_FILE_RE` élargie avec des caractères Unicode sous `/i` peuvent masquer des chemins légitimes cités dans la réponse de l'assistant.
  - *Correctifs à appliquer* :
    1. Simplifier `INLINE_FILE_RE` en séparant le nettoyage des délimiteurs typographiques (`«»“”‘’•◦▪▸►`) de la regex de capture des chemins ASCII (`[A-Za-z0-9_.-]`).
    2. Ne dédupliquer `nom.ext` vs `dossier/nom.ext` que si `dossier/nom.ext` résout effectivement vers le même fichier (ou laisser `RequestedFilesResolver` trancher côté Python).

---

## Étape 5 — Audit final & validation globale avant commit
- [ ] **5.5 [VALIDATION COMPLÈTE & PRÉ-COMMIT]** :
  1. Exécuter `python run_tests_clip.py --no-clipboard` (100 % pass, 0 warning, couverture ≥ 85 %, taille fichiers ≤ 250 lignes et fonctions ≤ 35 lignes).
  2. Tester manuellement dans Chrome : rechargement à chaud de `ChromeAI`, clic sur `🔴 Watcher OFF` / `Démarrer` depuis la popup, copie d'un bloc et exécution d'un tour `Cycle ON`.
  3. Mettre à jour `docs/SPECIFICATIONS_FONCTIONNELLES.md` et insérer l'entrée de session dans `JOURNAL_REORIENTATIONS_IA.md`.

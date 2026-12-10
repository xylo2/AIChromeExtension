# Spécifications fonctionnelles — Espace de travail `tools` (`watch_clipboard` & `ChromeAI`)

> Ce document décrit uniquement l'état validé et en production du dépôt `tools`.
> Les évolutions prévues ou en cours sont centralisées dans [`TODO.md`](../TODO.md).

---

## 1. Surveillance et assemblage de fichiers (`watch_clipboard`)

### 1.1 Protocoles d'ingestion
- **Double canal avec repli automatique (`3.65`)** :
  1. **HTTP direct** (`POST /process-clipboard`, canal principal depuis l'extension Chrome) : envoi direct de la charge utile sans écriture préalable dans le presse-papiers système (`BlockAckHelper.copyAndConfirmBeforePurge`), avec acquittement monotone sur `processed_seq` et `processed_header_counts`, et bascule automatique vers le presse-papiers système (`writeClipboardSafe`) en cas d'échec ou délai dépassé HTTP.
  2. **Presse-papiers système (`win32_clipboard.py`, `watcher.py`)** : surveillance continue en mémoire (`12` tentatives Win32 avec `20 ms` pour absorber le verrou navigateur, sans figer `_last_seq_num` sur une lecture vide transitoire et avec journalisation explicite si le presse-papiers est verrouillé ou rejeté) pour la copie manuelle autonome hors extension ou le repli automatique, avec restauration immédiate du contenu utilisateur précédent.
- **Format des blocs (`3.68`)** :
  - Fichier complet : `=== FILE: <chemin> ===` … `=== END_FILE ===`.
  - Fichier découpé : `=== FILE_PART: <chemin> | K/N ===` … `=== END_FILE ===` (assemblage automatique dès que les parties `1..N` sont reçues et contiguës, quel que soit l'ordre d'arrivée ; conservation des fragments `.partK` existants à `N` constant ou lors d'un rehaussement de `N`, et purge uniquement si `N` diminue, sur reset ou sur erreur syntaxique).
  - Suppression : `=== DELETE_FILE: <chemin> ===` (sauvegarde `.prev` avant suppression ; refusée si le fichier est verrouillé).
- **Contrôles d'intégrité** :
  - Validation syntaxique immédiate avant écriture (Python via `ast.parse`, JSON via `json.loads`, JavaScript via `node --check`), détection des troncatures (`...`, `pass` placeholder), alerte préventive dès `210` lignes et blocage dur à `250` lignes (`3.73`, `2.2`) avec rappel de vérification de la méthode de comptage (sauts de ligne / outil Python), complétés dans `TestsRunner` par la détection des lignes compactées JS/PY (`3.6`).
  - Sauvegarde automatique `.prev` avant écrasement permettant la restauration ou l'affichage du diff unifié depuis l'extension.
  - Verrouillage par fichier (`.lock`) et mise en quarantaine (`.staged`) des fichiers reçus avant validation manuelle.

### 1.2 Gestion multi-projets & sécurité
- **Détection automatique** : `project_resolver.py` identifie les projets du répertoire parent (`c:\git\<Projet>`) et bloque tout chemin hors workspace (`Path Traversal`) ou toute création involontaire d'un dossier projet inexistant.
- **Résolution des fichiers demandés** : `file_request_resolver.py` résout les chemins complets, les noms courts uniques (avec repli automatique sur les projets frères du workspace et détection de `suggested_project`) et les fichiers de tests associés, puis génère des lots autonomes (`<= 22k` tokens par lot).
- **Fermeture automatique avec le navigateur (`3.70`, `3.71`)** : `win32_process_helper.py` et `watcher.py` arrêtent proprement le démon local uniquement lorsque aucun navigateur actif n'est détecté après le délai de grâce (`STARTUP_GRACE_SECONDS = 8.0 s`) et double confirmation (`_confirm_browser_closed`), ou sur `POST /shutdown`.

## 2. Barre flottante, popins et workflow Git (`ChromeAI`)

- **Sobriété CPU, `bfcache` & cycle de vie (`3.61`, `3.65`)** : injection des content scripts restreinte aux domaines IA supportés (`google.com`, `google.fr`, `deepseek.com`), diffusion ciblée de l'état par le Service Worker (`2,5 s`, timeout `10 s`) sans port persistant `gmc-keepalive` côté onglet (gestion propre de `pagehide` / `pageshow` pour éviter les erreurs `back/forward cache`), maintenance locale suspendue sur onglet masqué (`4 s`), cache court (`350 ms`) sur `ChatInjector.findChatInputElement`, consommation systématique de `chrome.runtime.lastError` et maintien du port `watch_lifecycle`.
- **Barre flottante, tests & workflow Git (`3.64`, `3.67`)** : affiche l'état du watcher, les bascules `Fix ON/OFF` et `Cycle ON/OFF`, le sélecteur de projet, `Nouveau chat`, `TODO`, `Exporter le projet`, `Modifications Git` (`Diff seul` / `Diff -> Docs & Commit`), `Message de commit` (qui joint automatiquement `git_commit_context.txt` consolidant le diff courant et la documentation projet via `POST /git-commit-context` pour vérification réelle avant génération de `=== COMMIT_MESSAGE ===`), `Lancer les tests` et `Relancer les tests KO (N)` (automatiquement désactivés et bloqués tant qu'au moins un fichier est en `[ATTENTE]`, `[SYNTAXE]`, `[BLOQUÉ]` ou `[ENTÊTE CASSÉ]` dans l'historique du watcher), la pastille de statut watcher et `Purger DOM`.
- **Détection & regroupement des blocs** : `SpillDetector`, `TurnGrouperHelper` et `CodeBlockManager` regroupent tous les blocs `FILE` / `FILE_PART` / `DELETE_FILE` d'un même tour en une carte unique, rattachent les débordements Markdown jusqu'à `=== END_FILE ===` (carte rouge en cas de débordement) et ne purgent le DOM qu'après acquittement confirmé du watcher ou repli presse-papiers.
- **Popins mobiles déplaçables et redimensionnables** (`PanelDragHelper`) : `Suivi d'assemblage` (`event_history_panel.js`), `Modifications Git` (`git_panel.js`), `Exporter le projet` (`export_menu.js`), `Sortie tests` (`test_panel.js`) et `TODO` (`todo_panel.js`).
- **Compositeur (`3.60`, `3.69`)** : jauge de budget tokens, détection des fichiers cités par l'IA (y compris en listes à puces sans balise `<code>` ni slash via `FileRequestDetectorManager` avec bouton `📎 Joindre N fichier(s)` exempté du bouclier global sur `.gmc-file-req-bar`, ré-injection automatique si la barre est détachée lors d'un re-rendu DOM, suggestion `🔄 Basculer vers <Projet>` et purge automatique du cache au changement de projet), file d'attente interactive pendant la frappe utilisateur et insertion sécurisée des pièces jointes (`ChatFileAttacher`).

## 3. Cycle automatique et auto-correction (`CycleAutomationHelper`)

- **Armement & stabilisation (`3.40`)** : `Cycle ON` reste en attente (`⏸️ Cycle (1er bloc)`) jusqu'à la première copie manuelle d'un bloc ; avant toute copie automatique, `areBlocksStabilized` attend la fermeture effective (`=== END_FILE ===`) du dernier bloc hors streaming, relance un balayage s'il reste des blocs non purgés et arme un watchdog (`4.5 s`) sur `isCopyInProgress`.
- **Priorité d'évaluation des directives & verrouillage par tour (`3.51`–`3.53`, `3.55`, `3.56`)** : `CycleDirectivesHelper.resolveTurnAction` calcule une empreinte stable du dernier tour assistant (`computeAssistantTurnSnapshot`) garantissant au maximum **1 seul `Continue`** (`lastContinueTurnKey`) et **1 seul crédit** (`lastTurnQuotaKey`) par tour réel de conversation (réarmable sur nouvelle copie manuelle) : `quota_limit`, `ai_crash` (max 4), `continue` (avec consigne explicite d'invitation au 1er envoi de la session), `resend_inquiry`, `tests`. Lorsque les tests automatiques passent au vert (`Tests OK`), envoie automatiquement *« Les tests sont OK. Les tests sont-ils pertinents ? »* avant de repasser `Cycle OFF` (ou arrêt au 4e échec consécutif).
- **Quota horaire, temporisation & notifications de pause (`3.59`, `3.20`)** : temporisation minimale de `2 s` entre deux envois automatiques consécutifs de `Cycle ON` (`MIN_AUTO_SEND_INTERVAL_MS`), détection des messages de limite horaire avec extraction de l'heure de réinitialisation (`HH:MM` + marge `+15 s`), bascule en pause (`⏸️ Cycle (Quota)` + notification navigateur si autorisée + bannière flottante `SuiteBannerHelper` avec compte à rebours et bouton `Annuler`) et reprise automatique à l'échéance.
- **Garde-fous** : arrêt automatique à `75 %` du budget de contexte, plafond de `12` tours automatiques consécutifs et arrêt immédiat en cas de fichier corrompu après copie d'un bloc rouge (`handleCorruptRedFile`).

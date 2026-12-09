# Spécifications fonctionnelles — Espace de travail `tools` (`watch_clipboard` & `ChromeAI`)

> Ce document décrit uniquement l'état validé et en production du dépôt `tools`.
> Les évolutions prévues ou en cours sont centralisées dans [`TODO.md`](../TODO.md).

---

## 1. Surveillance et assemblage de fichiers (`watch_clipboard`)

### 1.1 Protocoles d'ingestion
- **Double canal** :
  1. **HTTP direct** (`POST /process-clipboard`, canal principal depuis l'extension Chrome) : envoi direct de la charge utile sans écriture dans le presse-papiers système (`BlockAckHelper.sendDirectAndConfirm`), avec acquittement monotone sur `processed_seq` et `processed_header_counts`.
  2. **Presse-papiers système** : surveillance continue en mémoire (`win32_clipboard.py` via Win32 natif sous Windows ou `tkinter` sous Unix/macOS) pour la copie manuelle autonome hors extension, avec restauration immédiate du contenu utilisateur précédent.
- **Format des blocs** :
  - Fichier complet : `=== FILE: <chemin> ===` … `=== END_FILE ===`.
  - Fichier découpé : `=== FILE_PART: <chemin> | K/N ===` … `=== END_FILE ===` (assemblage automatique dès que les parties `1..N` sont reçues et contiguës ; purge automatique des fragments excédentaires si `N` diminue).
  - Suppression : `=== DELETE_FILE: <chemin> ===` (sauvegarde `.prev` avant suppression ; refusée si le fichier est verrouillé).
- **Contrôles d'intégrité** :
  - Validation syntaxique immédiate avant écriture (Python via `ast.parse`, JSON via `json.loads`, JavaScript via `node --check`) et détection des troncatures (`...`, `pass` placeholder).
  - Sauvegarde automatique `.prev` avant écrasement permettant la restauration ou l'affichage du diff unifié depuis l'extension.
  - Verrouillage par fichier (`.lock`) et mise en quarantaine (`.staged`) des fichiers reçus avant validation manuelle.

### 1.2 Gestion multi-projets & sécurité
- **Détection automatique** : `project_resolver.py` identifie les projets du répertoire parent (`c:\git\<Projet>`) et bloque tout chemin hors workspace (`Path Traversal`) ou toute création involontaire d'un dossier projet inexistant.
- **Résolution des fichiers demandés** : `file_request_resolver.py` résout les chemins complets, les noms courts uniques (avec repli automatique sur les projets frères du workspace et détection de `suggested_project`) et les fichiers de tests associés, puis génère des lots autonomes (`<= 22k` tokens par lot).
- **Fermeture automatique avec le navigateur** : `win32_process_helper.py` et `watcher.py` arrêtent proprement le démon local à la fermeture du navigateur parent après le délai de grâce (`STARTUP_GRACE_SECONDS = 8.0 s`) et double confirmation (`_confirm_browser_closed`).

## 2. Barre flottante, popins et workflow Git (`ChromeAI`)

- **Barre flottante** : affiche l'état du watcher (`Watcher actif` / `Démarrer watcher`), les bascules `Fix ON/OFF` et `Cycle ON/OFF`, le sélecteur de projet, les actions `Nouveau chat`, `TODO`, `Exporter le projet`, `Modifications Git`, `Lancer les tests`, `Relancer les tests KO (N)`, la pastille de statut watcher et `Purger DOM`.
- **Détection & regroupement des blocs** : `SpillDetector`, `TurnGrouperHelper` et `CodeBlockManager` regroupent tous les blocs `FILE` / `FILE_PART` / `DELETE_FILE` d'un même tour en une carte unique, rattachent les débordements Markdown jusqu'à `=== END_FILE ===` (carte rouge en cas de débordement) et ne purgent le DOM qu'après acquittement confirmé du watcher.
- **Popins mobiles déplaçables et redimensionnables** (`PanelDragHelper`) :
  - `Suivi d'assemblage` (`event_history_panel.js`) : statut par fichier, diff `.prev`, cadenas `🔒/🔓`, badge `.staged`, restauration et purge.
  - `Modifications Git` (`git_panel.js`) : sélection granulaire des fichiers, diff unifié, génération du message de commit, `git commit` et `git push`.
  - `Exporter le projet` (`export_menu.js`) : filtrage par dossiers et type d'export (`Code + Tests + Docs`, `Code + Tests`, `Code uniquement`, `Tests uniquement`), prévisualisation de volume et découpage multi-lots.
  - `Sortie tests` (`test_panel.js`) : streaming temps réel des logs, bascule synthèse/détail, aperçu des artefacts générés et arrêt de processus.
  - `TODO` (`todo_panel.js`) : édition locale multi-onglets sans passer par l'IA et envoi ciblé d'un fichier TODO.
- **Compositeur** : jauge de budget tokens, détection des fichiers cités par l'IA (`FileRequestDetectorManager` avec bouton `📎 Joindre N fichier(s)`, suggestion `🔄 Basculer vers <Projet>` et purge automatique du cache au changement de projet), file d'attente interactive pendant la frappe utilisateur et insertion sécurisée des pièces jointes (`ChatFileAttacher`).

---

## 3. Cycle automatique et auto-correction (`CycleAutomationHelper`)

- **Armement & stabilisation (`3.40`)** : `Cycle ON` reste en attente (`⏸️ Cycle (1er bloc)`) jusqu'à la première copie manuelle d'un bloc ; avant toute copie automatique, `areBlocksStabilized` attend la fermeture effective (`=== END_FILE ===`) du dernier bloc hors streaming, relance un balayage s'il reste des blocs non purgés et arme un watchdog (`4.5 s`) sur `isCopyInProgress`.
- **Priorité d'évaluation des directives & verrouillage par tour (`3.51`–`3.53`)** : `CycleDirectivesHelper.resolveTurnAction` calcule une empreinte stable du dernier tour assistant (`computeAssistantTurnSnapshot`) garantissant au maximum **1 seul `Continue`** (`lastContinueTurnKey`) et **1 seul crédit** (`lastTurnQuotaKey`) par tour réel de conversation (réarmable sur nouvelle copie manuelle) :
  1. `ai_crash` : relance automatique en cas d'erreur de génération IA (plafond à `4` essais consécutifs).
  2. `continue` : envoi automatique de `Continue` dès qu'un fichier découpé est en `[ATTENTE]` ou que l'assistant invite à continuer / propose de livrer la suite des fichiers ou parties (prioritaire sur `resend_inquiry` et `tests`).
  3. `resend_inquiry` : réponse autonome listant les fragments `[ATTENTE]` manquants lorsque l'assistant demande quelle partie manque.
  4. `tests` : lancement automatique des tests une fois tous les blocs assemblés et valides (`[OK]`, y compris après livraison documentaire `.md` avec invite de tests), avec arrêt automatique au vert ou au `4e` échec consécutif (`Cycle OFF`).
- **Garde-fous** : arrêt automatique à `75 %` du budget de contexte, plafond de `12` tours automatiques consécutifs et arrêt immédiat en cas de fichier corrompu après copie d'un bloc rouge (`handleCorruptRedFile`).

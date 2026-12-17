# Spécifications fonctionnelles — `tools` (`watch_clipboard` & `ChromeAI`)

## 1. Démon d'assemblage & API locale (`watch_clipboard`)
- **Surveillance du presse-papiers** : détection des blocs encadrés par `=== FILE: chemin ===`, `=== FILE_PART: chemin | k/N ===` et `=== DELETE_FILE: chemin ===` suivis de `=== END_FILE ===`, avec restauration du contenu texte précédent.
- **Validation & garde-fous à l'écriture** :
  - Contrôle syntaxique immédiat (`.py`, `.json`, `.js`), détection des troncatures (`[TRUNC]`), vérification des en-têtes (`[ENTÊTE CASSÉ]`) et restriction stricte aux répertoires racines existants du workspace (`[BLOQUÉ]`).
  - Alerte douce au-delà de `210` lignes et rejet au-delà de `250` lignes (`[TAILLE]`).
- **Serveur HTTP local (`StatusServer`)** :
  - Authentification par jeton de session (`X-Watcher-Token`) transmis via Native Messaging (`com.watch_clipboard.host`).
  - Exécution concurrente par projet : `LiveTestManager` (`test_runner_api.py`) et `PackageBuildRunner` (`build_api.py`) indexent leurs états de streaming par projet (`_states[project]`) pour permettre le lancement simultané sur plusieurs projets distincts.
  - Résolution des fichiers demandés : `file_request_resolver.py` résout les chemins complets, les noms courts uniques (avec repli automatique sur un cache global workspace de `5 s` invalidé sur événement `FileAssembler`, restriction des tests associés aux projets effectivement résolus et détection de `suggested_project`), puis génère des lots autonomes (`<= 22k` tokens par lot).
- **Architecture réveil à la demande (`GET /wakeup`), sondage parallèle & extinction sur inactivité (`3.106`, `3.107`, `3.110`)** :
  - `watch_clipboard` fonctionne en instance unique (`InstanceLock`) sans surveillance des processus navigateurs et s'arrête automatiquement après `idle_shutdown_sec = 1800` (30 min sans requête HTTP ni changement presse-papiers).
  - Côté extension, `StatusPoller.resolveAvailablePort` sonde en parallèle (`Promise.all`, timeout `450 ms`) la plage `base..base+5` (`18765..18770`) ; un cache court de disponibilité (`lastAliveAt` / `setAlive`, `2,5 s`, invalidé sur erreur réseau ou arrêt) et la mutualisation `activeCheckPromise` évitent les rafales de sondes lors des actions consécutives ou des changements de focus multi-onglets.
  - L'extension `ChromeAI` n'exécute aucun polling permanent en arrière-plan : elle affiche la barre d'outils sur les domaines IA reconnus lorsque l'interrupteur maître est activé, réveille silencieusement le service au focus d'un onglet IA (`ContentLifecycleHelper`, déduplication *leading-edge* `150 ms` sur `visibilitychange` / `focus`) et avant chaque action active (`ensureWatcherReady`), tandis que la lecture passive du journal (`GET /activity-log`) n'entraîne aucun redémarrage après un arrêt explicite.
  - Dans la popup : interrupteur maître **« Extension activée / désactivée »**, réglage du port par défaut (`18765`) et deux boutons explicites **« ▶ Réveiller le service »** et **« ■ Arrêter le service »**.
- **Suite E2E Chromium (`run_e2e_chromium.py`)** : validation automatisée des 35 scénarios navigateur dans Chromium réel (`--e2e`), avec maintien du proxy loopback sur l'ensemble de la plage `18765..18770` même après recyclage du Service Worker Manifest V3.

## 2. Barre flottante, popins et workflow Git (`ChromeAI`)
- **Compression & purge DOM** : repliage des blocs de code longs en cartes compactes, récupération du code débordé hors `<pre>` (`SpillDetector`), aperçu SVG sécurisé au survol et purge DOM après acquittement HTTP direct (`PROCESS_CLIPBOARD_DIRECT`) ou presse-papiers.
- **Popins déplaçables et redimensionnables** : *Suivi d'assemblage* (verrouillage manuel `🔒/🔓` avec mise en attente `.staged`), *TODO.md* à onglets, *Exporter* (découpage auto en lots `<= 22k` tokens sur DeepSeek / `<= 180k` sur Google AI), *Modifications Git* (`Diff seul` vs `Diff -> Docs & Commit`, insertion dans `JOURNAL_REORIENTATIONS_IA.md` et `git push`) et *Tests CLI*.
- **Cycle automatique (`Cycle ON`)** : enchaînement borné (`<= 12` tours, budget `< 75 %`) des livraisons (`Continue`), lancement des tests unitaires et relance ciblée des tests KO.

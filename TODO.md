# Plan d'action (TODO)

## 0. Priorité immédiate — Migration vers `ChromeAI-Assistant` (abandon de `ChromeAI`)
*Contexte : `ChromeAI` (assemblage automatique et pont `watch_clipboard`) est officiellement abandonnée. Tout le développement se concentre désormais sur **`ChromeAI-Assistant`** (outil autonome d'assistance au chat) et sur une nouvelle extension dédiée proprement structurée pour les fonctionnalités avancées.*
- [x] **0.1 — Documenter l'abandon de `ChromeAI` et acter la cible `ChromeAI-Assistant`** : Mettre à jour `docs/SPECIFICATIONS_FONCTIONNELLES.md`, `TODO.md` et `JOURNAL_REORIENTATIONS_IA.md` pour acter l'arrêt de `ChromeAI`.
- [x] **0.2 — Documenter la gestion des blocs dans Chrome (`blocs_chrome.md`)** : Créer `tools/blocs_chrome.md` recensant toutes les problématiques rencontrées sur les blocs de code (coupure de fin de bloc, sortie de cadre, sous-blocs imbriqués, clones cachés, rendu LaTeX, triples accents graves) et les solutions retenues.
- [x] **0.3 — Fiabiliser `ChromeAI-Assistant` et restreindre les permissions** : Corriger tous les cas de débordement et d'imbrication de blocs `FILE`/`FILE_PART`/`DELETE_FILE` dans `ChromeAI-Assistant`, restreindre les permissions au strict minimum (`storage`, hôtes IA) et aligner le comportement sur `blocs_chrome.md`.
- [x] **0.4 — Ajouter l'aperçu SVG et la jauge de contexte dans `ChromeAI-Assistant`** : Porter dans `ChromeAI-Assistant` l'aperçu visuel au survol / téléchargement `.svg`, la jauge de contexte (compteur de tokens, teinte du champ, vérification IA au clic) et la file d'attente anti-écrasement de brouillon.
- [ ] **0.5 — Créer une nouvelle extension propre pour les fonctionnalités avancées de `ChromeAI` non migrées** : Concevoir une nouvelle extension dédiée (remplaçant proprement `ChromeAI`) pour l'assemblage automatique des fichiers, l'exécution des tests, l'export de projet, les opérations Git et le pilotage du serveur local `watch_clipboard`.

## 1. Documentation & Architecture (Priorité haute)
- [ ] **1.1 — Compléter `docs/SPECIFICATIONS_FONCTIONNELLES.md` pour `ChromeAI-Assistant`** : Documenter l'architecture cible (`ChromeAI-Assistant` autonome vs `watch_clipboard`), les parcours utilisateurs, la gestion des blocs, l'aperçu SVG et la jauge de contexte.
- [ ] **1.2 — Mettre à jour le diagramme d'architecture dans `README.md`** : Refléter le périmètre actif (`ChromeAI-Assistant` et `watch_clipboard`) et retirer les références actives à `ChromeAI`.

## 2. Qualité & Maintenance (Priorité normale)
- [ ] **2.1 — Réduire la taille des fonctions Python de plus de 35 lignes** : Découper progressivement les fonctions signalées en avertissement dans `watch_clipboard/clipboard_watcher/` (`http_routes.py`, `http_routes_files.py`, `http_routes_status.py`, `native_host_stdio.py`, `script_args_inspector.py`, `watcher_browser_guard.py`, `git_precommit_docs.py`).
- [ ] **2.2 — Réduire la taille des fichiers Python approchant 250 lignes** : Scinder `http_routes.py` (236 lignes), `file_request_resolver.py` (223 lignes) et `git_api.py` (219 lignes) pour repasser sous le seuil d'avertissement de 210 lignes.
- [ ] **2.3 — Réduire les avertissements `ResourceWarning` et `RuntimeWarning` dans `watch_clipboard/tests`** : Fermer explicitement les sockets de test dans `mock.py` et isoler le cycle de vie Tcl dans `_parser.py`.
- [ ] **2.4 — Supprimer l'avertissement `MODULE_TYPELESS_PACKAGE_JSON` dans `ChromeAI-Assistant/tests`** : Harmoniser l'import dans `composer_layout.test.js` (CommonJS ou `"type": "module"` dans `package.json`) pour éviter le reparsing Node.js.
- [ ] **2.5 — Compléter l'audit et la pertinence des tests `ChromeAI-Assistant`** : Enrichir la couverture des adaptateurs de sites et du menu des consignes `.md` selon les critères d'audit qualité.

## 3. Historique des évolutions validées (Archives)
- [x] **3.109 — Bascule de la suite de tests et E2E vers `ChromeAI-Assistant` seul** : Exclusion de `ChromeAI` dans `pyproject.toml` et `run_e2e_chromium.py`, et validation E2E Chromium de la jauge de contexte et de l'aperçu SVG.
- [x] **3.108 — Création de `ChromeAI-Assistant` (extension autonome sans `watch_clipboard`)** : Extension dédiée au regroupement par tour des blocs `FILE`/`FILE_PART`/`DELETE_FILE`, aux boutons rapides (`Oui`, `Continue`, `Consignes ▾` depuis `prompts/*.md`, `Excuse`) et au banc E2E Chromium réel.
- [x] **3.107 — Sécurité de `watch_clipboard` : blocage des chemins hors projet** : Refus systématique dans `assembler_paths.py` et `file_request_resolver.py` de tout chemin absolu ou traversant hors du dossier projet actif (`ValueError`).
- [x] **3.106 — Stabilisation du watcher et de la barre flottante** : Suppression des démarrages en boucle du watcher sur erreur native et maintien de la barre flottante visible même lorsque le statut est `idle`.

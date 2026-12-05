# AIChromeExtension (`ChromeAI`, `watch_clipboard` & `export`)

[![CI][ci-badge]][ci-url]
[![License: GPL v3][lic-badge]](LICENSE)

Extension Chromium (Manifest V3) et service local Python permettant de collaborer efficacement avec les assistants IA web (Google AI Mode, DeepSeek) pour générer, assembler, vérifier, tester et versionner du code localement sans transfert réseau externe.

## Fonctionnalités principales

- **Extension `ChromeAI`** :
  - Repliage, regroupement par tour et purge DOM à la demande des blocs de code (`=== FILE: ... ===` et `=== FILE_PART: ... | k/N ===`), acquittement en deux temps avec `watch_clipboard`, récupération des débordements hors bloc, repliage manuel des anciens tours et aperçu/téléchargement sécurisé des images SVG.
  - Protection stricte de la saisie utilisateur via file d'attente interactive (`📥 N message(s) en attente`) et bouclier anti-clics parasites sur les contrôles natifs.
  - Barre flottante modulaire : sélecteur de projet actif, jauge de contexte monotone par conversation (`1M` Google AI / `128k` DeepSeek) avec teinte progressive du compositeur, correction syntaxique automatique (`⚡ Fix ON`), cycle automatique sécurisé (`🔄 Cycle ON/OFF`), fenêtre interactive des options CLI de tests, exécution et streaming en direct (`🧪 Lancer les tests`, `🎯 Relancer les tests KO`, `📊 Couverture de tests`), panneau `Git` (`Diff seul` / `Diff + Commit`, `commit`, `push`), éditeur `TODO.md` à onglets, `🔨 Générer le package` et export consolidé par lots.
- **Service local `watch_clipboard`** :
  - Surveillance continue du presse-papiers système (sans verrouillage Win32 via `GetClipboardSequenceNumber`) et assemblage multi-parties (avec rehaussement dynamique de `N` et réutilisation des `.partK`) vers le répertoire cible avec garde-fou anti-traversée de chemin et validation des projets du workspace.
  - Sauvegarde automatique `.watch_clipboard/<chemin>.prev` avant écrasement, diff unifié coloré (`±2` lignes) et restauration en un clic (`↩️ Restaurer`) depuis `Suivi d'assemblage`.
  - Validation syntaxique automatique après écriture (`.py`, `.json`, `.js`), contrôle du plafond de 250 lignes par fichier source, purge automatique du cache partiel en cas d'erreur de syntaxe et historique dédupliqué des 10 derniers fichiers.
  - Micro-serveur HTTP local (`127.0.0.1:18765`) authentifié par jeton de session (`X-Watcher-Token`) et hôte Native Messaging (`com.watch_clipboard.host`).
- **Outil d'export `export` (`ProjectExporter`)** :
  - Consolidation d'un projet selon 5 périmètres (`modified`, `skeleton`, `code`, `tests`, `full`) avec filtrage par sous-dossiers, inclusion optionnelle des fichiers `TODO` et des contrats d'interface des projets frères (`*_interface.md`).

## Documentation

- [`docs/SPECIFICATIONS_FONCTIONNELLES.md`](docs/SPECIFICATIONS_FONCTIONNELLES.md) : spécifications fonctionnelles détaillées de l'ensemble du système (`ChromeAI`, `watch_clipboard`, `export`).
- [`docs/TOOLS_ENVIRONMENT_INTERFACE.md`](docs/TOOLS_ENVIRONMENT_INTERFACE.md) : contrat d'interface partagé avec les projets frères du workspace.

## Architecture du dépôt

- `ChromeAI/` : extension navigateur Manifest V3 (`manifest.json`, `background.js`, modules UI/automatisation et suite de tests `node --test`).
- `watch_clipboard/` : démon Python de surveillance presse-papiers, serveur HTTP local, hôte Native Messaging et lanceurs de tests.
- `export/` : utilitaire CLI et bibliothèque `project_exporter` d'export consolidé.
- `docs/` : spécifications fonctionnelles et contrats d'interface.

## Installation et démarrage rapide

### 1. Prérequis et environnement Python

- Créer et activer un environnement virtuel :
  - `python -m venv .venv`
  - Windows PowerShell : `.venv\Scripts\Activate.ps1`
  - Linux / macOS : `source .venv/bin/activate`
- Installer les dépendances :
  - `pip install -e .`

### 2. Installation de l'extension et de l'hôte Native Messaging

1. Ouvrir `chrome://extensions` (ou `edge://extensions`), activer le **Mode développeur** et charger le dossier `ChromeAI/`.
2. Copier l'identifiant de l'extension généré, puis enregistrer l'hôte natif :
   - `python watch_clipboard/install_native_host.py <ID_EXTENSION_CHROME>`

## Exécution des tests

- Lancer l'ensemble des suites Python et Node.js :
  - `python watch_clipboard/tools/run_tests_clip.py --no-clipboard`

## Licence

Ce projet est distribué sous licence **GNU General Public License v3.0 (GPL-3.0-or-later)** — voir le fichier [`LICENSE`](LICENSE).

[ci-badge]: https://github.com/xylo2/AIChromeExtension/actions/workflows/ci.yml/badge.svg
[ci-url]: https://github.com/xylo2/AIChromeExtension/actions/workflows/ci.yml
[lic-badge]: https://img.shields.io/badge/License-GPLv3-blue.svg

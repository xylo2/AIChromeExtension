# AIChromeExtension (`ChromeAI` & `watch_clipboard`)

[![CI][ci-badge]][ci-url]
[![License: GPL v3][lic-badge]](LICENSE)

Extension Chromium (Manifest V3) et service local Python permettant de collaborer efficacement avec les assistants IA web (Google AI Mode, DeepSeek) pour générer, assembler, vérifier et tester du code localement sans transfert réseau externe.

## Fonctionnalités principales

- **Extension `ChromeAI`** :
  - Repliage et regroupement automatique par tour des blocs de code (`=== FILE: ... ===` et `=== FILE_PART: ... | k/N ===`).
  - Récupération des débordements hors bloc, purge DOM à la demande et aperçu/téléchargement sécurisé des images SVG.
  - Barre flottante d'actions rapides : sélecteur de projet actif, suivi du budget de tokens, correction syntaxique automatique (`⚡ Fix ON`), exécution et streaming en direct des tests unitaires (`🧪 Tests`, `🎯 Relancer KO`, `📊 Couverture`), panneau `Git` (`status`, `diff -U2`, `commit`, `push`), consultation de `TODO.md` et export consolidé par lots.
- **Service local `watch_clipboard`** :
  - Surveillance continue du presse-papiers système et assemblage multi-parties vers le répertoire cible avec garde-fou anti-traversée de chemin.
  - Validation syntaxique automatique après écriture (`.py`, `.json`, `.js`) et contrôle de taille des fichiers/fonctions.
  - Micro-serveur HTTP local (`127.0.0.1:18765`) authentifié par jeton de session et hôte Native Messaging (`com.watch_clipboard.host`).
- **Outil d'export `export` (`ProjectExporter`)** :
  - Consolidation d'un projet selon 5 périmètres (`full`, `code`, `tests`, `modified`, `skeleton`) en respectant `.gitignore` et les contrats d'interface des projets frères.
## Architecture du dépôt

- `ChromeAI/` : extension navigateur Manifest V3 (`manifest.json`, `background.js`, scripts d'interface et suite de tests `node --test`).
- `watch_clipboard/` : démon Python de surveillance presse-papiers, serveur HTTP local, hôte Native Messaging et lanceur de tests.
- `export/` : utilitaire CLI et bibliothèque `project_exporter` d'export consolidé.
- `docs/` : contrats d'interface et documentation technique (`TOOLS_ENVIRONMENT_INTERFACE.md`).

## Installation et démarrage rapide

### 1. Prérequis et environnement Python

- Créer et activer un environnement virtuel :
  - `python -m venv .venv`
  - Windows PowerShell : `.venv\Scripts\Activate.ps1`
  - Linux / macOS : `source .venv/bin/activate`
- Installer les dépendances :
  - `pip install -r requirements.txt`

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

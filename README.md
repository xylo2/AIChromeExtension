# AIChromeExtension (`ChromeAI-Assistant`, `watch_clipboard` & future extension PC)

[![CI][ci-badge]][ci-url]
[![License: GPL v3][lic-badge]](LICENSE)

**AIChromeExtension**, c'est le projet né d'une frustration 😱🗣️ très simple : vouloir coder avec des assistants 💻 IA gratuits, sans envoyer son code sur un serveur tiers, et surtout sans passer sa vie 👶🧒🧑🧓 à faire du copier-coller manuel 🔨 ou à réparer des fichiers coupés en plein milieu 💔.

L'architecture repose désormais sur **deux extensions distinctes et isolées** dans le même onglet navigateur (l'extension historique `ChromeAI/` étant gelée comme simple base de travail de référence) :

![Architecture cible des deux extensions isolées et du service local](docs/architecture.svg)

### L'histoire racontée par ses commits : le « dogfooding » 🐶🥣 intégral
Ce qui rend ce dépôt unique, c'est qu'il s'est construit **en s'utilisant lui-même**. Au fil de plus de 120 commits, on voit l'outil mûrir 🍏🍎 à chaque friction rencontrée en conditions réelles :
1. **D'abord, faire marcher le tuyau 🪠🚶‍♂️** : relier Chrome et Python 🐍 proprement sous Windows 🪟 comme sous Linux 🐧 via Native Messaging et un micro-serveur HTTP local authentifié, sans processus fantôme 👻 à la fermeture du navigateur ⛵.
2. **Ensuite, ne plus jamais faire confiance ⚠️⚠️⚠️ aveuglément à l'IA 🕶️💻** : parce qu'un LLM finit toujours par oublier une accolade 🤗, tronquer une fonction ou faire déborder du code hors des balises (à ne pas confondre avec des valises 🧳), l'outil a appris à découper les blocs fusionnés, récupérer les débordements 🌊💦, valider la syntaxe à la volée 🦅🪽 et relancer automatiquement une correction ciblée 🎯.
3. **Enfin, passer à l'échelle 🪜 multi-projets & scinder proprement** : séparation nette entre l'assistant de chat autonome (`ChromeAI-Assistant/`) et le futur pilote PC connecté à `watch_clipboard`.

## Fonctionnalités principales

- **Extension `ChromeAI-Assistant` (active, sans service local)** :
  - Repliage immédiat et regroupement par tour des blocs de code (`=== FILE: ... ===` et `=== FILE_PART: ... | k/N ===`), détection des anomalies (blocs coupés, en-têtes décalés, débordements) avec bouton **Corriger** en un clic, aperçu/téléchargement SVG et jauge de contexte.
  - Boutons rapides (`Oui`, `Continue`, menu `💡 Consignes ▾` alimenté par `prompts/*.md`, `😅 Excuse`) ancrés près du champ de saisie sur Google AI Mode et DeepSeek, avec file d'attente anti-écrasement de brouillon et arrêt net dès la désactivation.

- **Service local `watch_clipboard` (et future extension PC dédiée)** :
  - Surveillance continue du presse-papiers système (sans verrouillage Win32 via `GetClipboardSequenceNumber`) et assemblage multi-parties vers le répertoire cible avec garde-fou anti-traversée de chemin.
  - Sauvegarde automatique `.watch_clipboard/<chemin>.prev` avant écrasement, diff unifié coloré (`±2` lignes) et restauration en un clic (`↩️ Restaurer`).
  - Validation syntaxique automatique après écriture (`.py`, `.json`, `.js`), contrôle du plafond de 250 lignes par fichier source, purge automatique du cache partiel en cas d'erreur de syntaxe et historique dédupliqué des 10 derniers fichiers.
  - Micro-serveur HTTP local (`127.0.0.1:18765`, bascule séquentielle `+1..+5` et extinction après `30 min` d'inactivité) authentifié par jeton de session (`X-Watcher-Token`) et hôte Native Messaging (`com.watch_clipboard.host`).
  - Routes d'API `status`, `git`, `tests`, `build`, `files` et `todo` (`status_server.py`) pilotables depuis la future extension PC dédiée.
## Documentation

- [`docs/SPECIFICATIONS_FONCTIONNELLES.md`](docs/SPECIFICATIONS_FONCTIONNELLES.md) : spécifications fonctionnelles détaillées de l'ensemble du système (`ChromeAI-Assistant`, `watch_clipboard` & future extension PC).
- [`docs/TOOLS_ENVIRONMENT_INTERFACE.md`](docs/TOOLS_ENVIRONMENT_INTERFACE.md) : contrat d'interface partagé avec les projets frères du workspace.

## Architecture du dépôt

- `ChromeAI-Assistant/` : extension navigateur Manifest V3 active et autonome (regroupement des blocs, jauge de contexte, aperçu SVG et boutons rapides de conversation, préfixes `.gmc-*`).
- `watch_clipboard/` : démon Python de surveillance presse-papiers, serveur HTTP local, hôte Native Messaging et lanceurs de tests.
- `ChromeAI/` : ancienne extension historique (gelée et non utilisée, conservée uniquement comme base de travail de référence en attendant la 2e extension PC).
- `docs/` : spécifications fonctionnelles et contrats d'interface.

## Installation et démarrage rapide

### 1. Prérequis et environnement Python

- Créer et activer un environnement virtuel :
  - `python -m venv .venv`
  - Windows PowerShell : `.venv\Scripts\Activate.ps1`
  - Linux / macOS : `source .venv/bin/activate`
- Installer les dépendances :
  - `pip install -e .`

### 2. Installation de l'extension `ChromeAI-Assistant`

1. Ouvrir `chrome://extensions` (ou `edge://extensions`), activer le **Mode développeur** et charger le dossier `ChromeAI-Assistant/`.
2. *(Optionnel — pour le service local `watch_clipboard`)* : enregistrer l'hôte natif via `python watch_clipboard/install_native_host.py <ID_EXTENSION_CHROME>`.

## Exécution des tests, validation navigateur (E2E) et audit qualité

- **Installation des dépendances de test & navigateur (une seule fois)** :
  ```bash
  pip install -r requirements.txt
  # Avec affichage détaillé de l'avancement du téléchargement et de l'installation :
  python -u -m pip install -v -r requirements.txt
  ```
- **Tests unitaires & qualité (quotidien)** :
  ```bash
  python run_tests_clip.py --no-clipboard
  ```
- **Validation complète avec vrai navigateur Chromium (obligatoire avant tout commit modifiant l'extension)** :
  ```bash
  python run_tests_clip.py --no-clipboard --e2e
  ```
  *(Télécharge automatiquement le binaire Chromium au premier lancement si absent.)*

## Licence

Ce projet est distribué sous licence **GNU General Public License v3.0 (GPL-3.0-or-later)** — voir le fichier [`LICENSE`](LICENSE).

## L'histoire en images

😱🗣️ 💻 👶🧒🧑🧓 🔨 💔 🌊🌉 ⛵ ⛵ 🪄🦁 📄✈️ 🌫️🌧️⛈️☀️ 🛒🏪 ✈️ 3️⃣ 2️⃣ 1️⃣ 🚀 🎰 🐍 💂‍♂️🤪🌀 🥅🎣 🌈 🚫🍔↩️ 🐶🥣 🍏🍎 🪠🚶‍♂️ 🐍 🪟 🐧 👻 ⛵ ⚠️⚠️⚠️ 🕶️💻 🤗 🧳 🌊💦 🦅🪽 🎯 🪜 🧘‍♂️⛰️ 🧱 🚫💊 ♾️ ⚡ 👨👩 💻

[ci-badge]: https://github.com/xylo2/AIChromeExtension/actions/workflows/ci.yml/badge.svg
[ci-url]: https://github.com/xylo2/AIChromeExtension/actions/workflows/ci.yml
[lic-badge]: https://img.shields.io/badge/License-GPLv3-blue.svg

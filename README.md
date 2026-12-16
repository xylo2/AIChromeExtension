# AIChromeExtension (`ChromeAI`, `watch_clipboard` & `export`)

[![CI][ci-badge]][ci-url]
[![License: GPL v3][lic-badge]](LICENSE)

**AIChromeExtension**, c'est le projet né d'une frustration 😱🗣️ très simple : vouloir coder avec des assistants 💻 IA gratuits, sans envoyer son code sur un serveur tiers, et surtout sans passer sa vie 👶🧒🧑🧓 à faire du copier-coller manuel 🔨 ou à réparer des fichiers coupés en plein milieu 💔.

En deux semaines (fin novembre à début décembre 2026), l'idée s'est transformée en un véritable **« IDE pont 🌊🌉 » local** entre le navigateur ⛵ et le disque dur, composé de deux moitiés inséparables :
* **Côté navigateur ⛵ (`ChromeAI`, extension Manifest V3)** : elle dompte l'interface web 🪄🦁. Elle replie 📄✈️ et regroupe les blocs de code par tour, surveille la jauge de contexte en temps réel 🌫️🌧️⛈️☀️, protège votre brouillon contre les envois intempestifs grâce à une file d'attente 🛒🏪, et vous offre un cockpit complet ✈️ juste au-dessus du champ de saisie (lancement des tests en direct 3️⃣ 2️⃣ 1️⃣ 🚀, panneau Git, éditeur `TODO` à onglets, export par lots 🎰).
* **Côté machine (`watch_clipboard`, service Python 🐍 local)** : c'est le garde-fou 💂‍♂️🤪🌀 transactionnel. Il intercepte les trames de fichiers 🥅🎣, assemble les découpages multi-parties, bloque les troncatures ou erreurs de syntaxe **avant** d'abîmer vos fichiers, et sauvegarde systématiquement l'ancienne version avec diff coloré 🌈 et restauration en un clic 🚫🍔↩️.

### L'histoire racontée par ses commits : le « dogfooding » 🐶🥣 intégral
Ce qui rend ce dépôt unique, c'est qu'il s'est construit **en s'utilisant lui-même**. Au fil de plus de 120 commits, on voit l'outil mûrir 🍏🍎 à chaque friction rencontrée en conditions réelles :
1. **D'abord, faire marcher le tuyau 🪠🚶‍♂️** : relier Chrome et Python 🐍 proprement sous Windows 🪟 comme sous Linux 🐧 via Native Messaging et un micro-serveur HTTP local authentifié, sans processus fantôme 👻 à la fermeture du navigateur ⛵.
2. **Ensuite, ne plus jamais faire confiance ⚠️⚠️⚠️ aveuglément à l'IA 🕶️💻** : parce qu'un LLM finit toujours par oublier une accolade 🤗, tronquer une fonction ou faire déborder du code hors des balises (à ne pas confondre avec des valises 🧳), l'outil a appris à découper les blocs fusionnés, récupérer les débordements 🌊💦, valider la syntaxe à la volée 🦅🪽 et relancer automatiquement une correction ciblée 🎯.
3. **Enfin, passer à l'échelle 🪜 multi-projets** : plutôt que de rester un script isolé 🧘‍♂️⛰️, le système s'est ouvert à tout un espace de travail (`AudioTranscriber`, `ContactsNormalizer`, `DesktopAppKit`, `DocumentExtractor`, `TextAnonymizer`), tout en externalisant ses propres briques 🧱 réutilisables (`ProjectExporter`, `TestsRunner`, et même une extension dédiée aux pauses santé 🚫💊, `CareBreakAI`).

Aujourd'hui, **AIChromeExtension** est bien plus qu'un utilitaire de copier-coller : c'est une boucle ♾️ de développement assistée par IA **rapide ⚡, réversible et sous contrôle humain 👨👩**, où l'assistant 💻 génère, vérifie et documente pendant que vous gardez la main sur chaque fichier et chaque commit.

## Fonctionnalités principales

- **Extension `ChromeAI`** :
  - Repliage, regroupement par tour et purge DOM à la demande des blocs de code (`=== FILE: ... ===` et `=== FILE_PART: ... | k/N ===`), acquittement en deux temps avec `watch_clipboard`, récupération des débordements hors bloc, repliage manuel des anciens tours et aperçu/téléchargement sécurisé des images SVG.
  - Protection stricte de la saisie utilisateur via file d'attente interactive (`📥 N message(s) en attente`) et bouclier anti-clics parasites sur les contrôles natifs.
  - Barre flottante modulaire : sélecteur de projet actif, jauge de contexte monotone par conversation (`1M` Google AI / `128k` DeepSeek) avec teinte progressive du compositeur, correction syntaxique automatique (`⚡ Fix ON`), cycle automatique sécurisé (`🔄 Cycle ON/OFF`), fenêtre interactive des options CLI de tests, exécution et streaming en direct (`🧪 Lancer les tests`, `🎯 Relancer les tests KO`, `📊 Couverture de tests`), panneau `Git` (`Diff seul` / `Diff + Commit`, `commit`, `push`), éditeur `TODO.md` à onglets, `🔨 Générer le package` et export consolidé par lots.
  - Capture en un clic des blocs (`block_manager.js`, `spill_detector.js`) avec conversion en pièce jointe `.txt` en cas de débordement.
  - Cycle automatique (`cycle_automation.js`, `cycle_action_runner.js`, `cycle_quota_helper.js`, `cycle_directives.js`) : enchaînement autonome `Continue`, pause/reprise sur quota horaire, plafond de 12 tours, seuil budget à 75 % et lancement automatique des tests.
  - Résolution de fichiers cités (`file_request_parser.js`, `file_request_detector.js`) : détection des fichiers mentionnés par l'IA et dépôt direct en pièce jointe.
  - Pilotage Git, tests et build (`git_panel.js`, `test_actions.js`, `build_package_runner.js`) depuis la barre flottante.

- **Service local `watch_clipboard`** :
  - Surveillance continue du presse-papiers système (sans verrouillage Win32 via `GetClipboardSequenceNumber`) et assemblage multi-parties (avec rehaussement dynamique de `N` et réutilisation des `.partK`) vers le répertoire cible avec garde-fou anti-traversée de chemin et validation des projets du workspace.
  - Sauvegarde automatique `.watch_clipboard/<chemin>.prev` avant écrasement, diff unifié coloré (`±2` lignes) et restauration en un clic (`↩️ Restaurer`) depuis `Suivi d'assemblage`.
  - Validation syntaxique automatique après écriture (`.py`, `.json`, `.js`), contrôle du plafond de 250 lignes par fichier source, purge automatique du cache partiel en cas d'erreur de syntaxe et historique dédupliqué des 10 derniers fichiers.
  - Micro-serveur HTTP local (`127.0.0.1:18765`) authentifié par jeton de session (`X-Watcher-Token`) et hôte Native Messaging (`com.watch_clipboard.host`).
  - Repli Tkinter en complément de Win32 natif (`watch_clipboard.py`, `clipboard_watcher/watcher.py`), restauration du presse-papiers utilisateur et protection contre les erreurs disque (`OSError` / `UnicodeDecodeError`).
  - Validation stricte des chemins sous le workspace (`PathValidator` dans `assembler_paths.py`), lecture tolérante des fragments `.partN` (`errors="replace"`) et réinitialisation si `N` baisse (`part_assembler.py`).
  - Détection des troncatures IA, écriture protégée sur flux fermé (`BrokenPipeError` dans `syntax_checker.py`), verrouillage manuel et zone d'attente `.staged` (`file_protection.py`).
  - Verrou exclusif OS (`watcher_<port>.lock`) et rotation des journaux (`daemon_guard.py`, `native_host.py`), plus routes d'API `status`, `git`, `tests`, `build`, `files` et `todo` (`status_server.py`).  
  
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
- **Validation complète avec vrai navigateur Chromium (obligatoire avant tout commit modifiant `ChromeAI/`)** :
  ```bash
  python run_tests_clip.py --no-clipboard --e2e
  ```
  *(Télécharge automatiquement le binaire Chromium au premier lancement si absent.)*
  > Tout `git commit` touchant `ChromeAI/` est automatiquement bloqué par le contrôle pré-commit tant que cette validation E2E n'a pas réussi après la dernière modification des fichiers de l'extension.


## Licence

Ce projet est distribué sous licence **GNU General Public License v3.0 (GPL-3.0-or-later)** — voir le fichier [`LICENSE`](LICENSE).

## L'histoire en images

😱🗣️ 💻 👶🧒🧑🧓 🔨 💔 🌊🌉 ⛵ ⛵ 🪄🦁 📄✈️ 🌫️🌧️⛈️☀️ 🛒🏪 ✈️ 3️⃣ 2️⃣ 1️⃣ 🚀 🎰 🐍 💂‍♂️🤪🌀 🥅🎣 🌈 🚫🍔↩️ 🐶🥣 🍏🍎 🪠🚶‍♂️ 🐍 🪟 🐧 👻 ⛵ ⚠️⚠️⚠️ 🕶️💻 🤗 🧳 🌊💦 🦅🪽 🎯 🪜 🧘‍♂️⛰️ 🧱 🚫💊 ♾️ ⚡ 👨👩 💻

[ci-badge]: https://github.com/xylo2/AIChromeExtension/actions/workflows/ci.yml/badge.svg?branch=master
[ci-url]: https://github.com/xylo2/AIChromeExtension/actions/workflows/ci.yml
[lic-badge]: https://img.shields.io/badge/License-GPLv3-blue.svg

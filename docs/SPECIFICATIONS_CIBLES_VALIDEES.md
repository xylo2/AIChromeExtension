# Spécifications Cibles Validées — Revue en cours (`tools`)

Ce document consigne uniquement les décisions **explicitement validées** lors de la revue critique, ainsi que la liste des micro-décisions restant à arbitrer avant fusion finale dans `docs/SPECIFICATIONS_FONCTIONNELLES.md`.

## 1. Décisions validées (Points 1 à 9)

1. **Sauvegarde avant écrasement (`.prev`) et restauration (`watch_clipboard` & `ChromeAI`)** :
   - Avant chaque écriture d'un fichier existant, sauvegarder automatiquement sa version précédente dans `.watch_clipboard/<chemin>.prev`.
   - Exposer un bouton **`↩️ Restaurer`** dans `Suivi d'assemblage` permettant de restaurer en un clic l'état précédent.
2. **Blocage préventif des troncatures IA (`[TRUNC]`) avant écriture (`watch_clipboard`)** :
   - Détecter les marqueurs de troncature IA (`// ... rest of code`, `# ... existing code`, `/* ... */`) avant écriture sur disque : bloquer l'écriture (`[TRUNC]`), purger le cache partiel et réclamer le fichier intégral lorsque `⚡ Fix ON` est actif.
3. **Plafonds de lignes et écriture non bloquante avec alerte (`watch_clipboard` & `TestsRunner`)** :
   - Plafond fixé à **250 lignes** pour le code applicatif (`.py`, `.js`, `.html`, hors tests) et **350 lignes** pour les feuilles de style (`.css`).
   - En cas de dépassement lors de l'assemblage, **écrire quand même le fichier** sur disque tout en émettant l'alerte `[TAILLE]` (le blocage strict reste réservé à l'audit qualité `TestsRunner`).
4. **Détection de changement de signatures non bloquante (`[DIFF SIGNATURES]`)** :
   - Pas de blocage AST avant écriture ; afficher un badge informatif non bloquant **`[DIFF SIGNATURES]`** dans `Suivi d'assemblage`.
5. **Verrouillage manuel 🔒 avec mise en attente `.staged` (`watch_clipboard` & `ChromeAI`)** :
   - Icône cadenas **🔒 / 🔓** sur chaque fichier dans `Suivi d'assemblage` (persistée dans `.watch_clipboard/locked.txt`).
   - Si un fichier verrouillé est reçu, bloquer l'écriture sur disque (`[VERROUILLÉ]`) tout en conservant le contenu assemblé dans `.watch_clipboard/<chemin>.staged` ; au clic sur **🔓**, appliquer immédiatement le `.staged` sur disque.
6. **Protection de la saisie utilisateur et file d'attente interactive (`ChromeAI`)** :
   - Bloquer strictement toute soumission ou modification automatique tant que la zone de saisie du chat contient un brouillon non vide ou vient de recevoir une frappe clavier, avec pastille cliquable **`📥 1 message en attente`**.
7. **Gestion multi-TODO par onglets, sauvegarde `.bak` et inclusion Git/Export** :
   - Découverte automatique de `TODO.md` et `docs/TODO_*.md` (exclus de Git dans `.gitignore`), onglets navigables dans `📝 TODO` avec sauvegarde `.bak`, inclusion dans Git (`Diff seul` / `Diff + Commit`) et case à cocher dans `Périmètre d'export`.
8. **Survie SPA et rechargement (`F5`) de l'état purgé (`TurnBlockGrouperHelper` / `CodeBlockManager`)** :
   - Indexation par **`(turnIndex, blockSig)`** persistée dans `chrome.storage.local` par **`conversationKey`** avec plafond glissant de **30 conversations** (sans effacement lors du clic sur `🆕 Nouveau chat` afin de préserver l'état si l'utilisateur revient sur une ancienne conversation).
9. **Option `--no-clipboard` verrouillée dans `Options de tests` & nettoyage technique (`watch_clipboard`)** :
   - Afficher `--no-clipboard` coché et verrouillé (`disabled`) dans `Options de tests` en précisant explicitement qu'il est obligatoire dans le contexte navigateur, avec son commentaire français clair.
   - Supprimer le module mort `watch_clipboard/clipboard_watcher/test_session.py`, découper les 3 fonctions > 35 lignes (`watcher.py::_poll_loop`, `exporter.py::__init__`, `bg_routes.js::buildRoutes`) à ≤ 35 lignes et éliminer le `ResourceWarning: unclosed <socket.socket>` dans les tests Python.

## 2. Micro-décisions restant à arbitrer (1 choix à la fois, options A/B/C)

- **Point 10 — Suppression du mode d'export `modified`** dans `ChromeAI` (`Option A` : retiré de `ChromeAI` et conservé dans le CLI Python vs `Option B` : supprimé partout vs `Option C` : conservé en bas de liste).
- **Point 11 — Redimensionnement haut-gauche des popins (`PanelDragHelper`)** : coin bas-droite fixe.
- **Point 12 — Prompts auto-envoyés configurables (`prompt_templates.js`)** : édition dans l'interface web (`chrome.storage.local`).
- **Point 13 — Popin `Sortie tests` (`TestOutputPanelManager`)** : bandeau de pictos/compteurs (`💥`, `❌`, `📐`, `⚠️`), onglets `Résumé` / `Log complet` et consultation/envoi des rapports personnalisés.
- **Point 14 — Harmonisation sombre des popins `Périmètre d'export` & `Options de tests`** : suppression des noms techniques Python bruts et descriptions françaises complètes.
- **Point 15 — Arbitrage final sur `TODO_AMELIORATIONS_IA.md`** : une micro-décision à la fois.

# TODO — Bugs fonctionnels & qualité code (Spécifications validées, prêt à implémenter)

*(Toutes les spécifications fonctionnelles ci-dessous ont été arbitrées et intégrées dans `docs/SPECIFICATIONS_FONCTIONNELLES.md` ; il reste à les implémenter et les valider par les tests.)*

## 1. Gestion multi-TODO (onglets UI), protection utilisateur et survie SPA
- [ ] **Implémenter la gestion multi-TODO par onglets (`TODO.md` + `docs/TODO_*.md`), `.gitignore` et inclusion Git/Export (`todo_api.py` / `todo_panel.js` / `export_api.py` / `.gitignore`)** :
  - Ajouter `docs/TODO_*.md` et `doc/TODO_*.md` dans `.gitignore`, afficher les fichiers TODO découverts en onglets navigables dans `TodoPanelManager` avec sauvegarde `.bak`, les joindre lors des actions Git `Diff seul` / `Diff + Commit` et ajouter la case d'inclusion dans `Périmètre d'export`.
- [ ] **Implémenter la protection stricte de la saisie utilisateur et la file d'attente `📥 1 message en attente` (`chat_injector.js` / `file_attacher.js` / `cycle_automation.js`)** :
  - Bloquer toute soumission ou modification automatique tant que le champ de chat contient un brouillon non vide ou vient de recevoir une frappe clavier, et exposer la pastille interactive d'envoi différé / fusion / annulation.
- [ ] **Implémenter la persistance `(turnIndex, blockSig)` de l'état purgé par `conversationKey` (`turn_grouper.js` / `block_manager.js`)** :
  - Remplacer la `WeakMap` DOM par une indexation `(turnIndex, blockSig)` persistée dans `chrome.storage.local` par `conversationKey` (plafond glissant de 30 conversations, sans effacement lors du clic sur `🆕 Nouveau chat`).
- [ ] **Corriger la détection de débordement `SpillDetector` et le masquage des balises `END_FILE` sur blocs fermés prématurément (`spill_detector.js` / `spill_heuristics.js` / `block_controls_ui.js`)** :
  - Symptôme observé : lorsqu'un bloc Markdown (notamment `.md` contenant des listes `- ` ou des blocs consécutifs dans un même tour) est fermé prématurément par Google AI avant `END_FILE`, les nœuds frères suivants (`<ul>`/`<li>`, `<p>` et les balises `END_FILE` visibles sous la carte) ne sont pas toujours rattachés ni masqués dans le DOM, et la carte correspondante n'est pas colorée en rouge (`gmc-row-spilled`).
  - Pistes techniques : dans `SpillDetector.findEdgeSibling` / `scanDirection`, vérifier la remontée vers le conteneur commun entre le wrapper du `<pre>` (`.aiModeUiCodeBlock__Container`, `.BpxUDf`) et les nœuds frères du tour lorsque `hasClosingEndFileAhead` est vrai ; masquer également les nœuds DOM contenant uniquement `END_FILE` après chaque bloc du tour (y compris dans un groupe multi-blocs) et appliquer la classe `gmc-row-spilled` sur la ligne concernée de `renderGroupMembersList`.
- [ ] **Corriger le bouton individuel de copie/purge (`📋`) sur les blocs secondaires d'un groupe multi-blocs (`block_controls_ui.js` / `turn_grouper.js` / `block_manager.js`)** :
  - Symptôme observé : dans un tour contenant plusieurs blocs regroupés (ex. 3 blocs), après copie des 2 premiers, le bouton `📋 Copier le reste & purger (1 bloc)` en en-tête fonctionne, mais le bouton individuel `📋` situé sur la ligne du 3e bloc (`.gmc-group-row-actions .gmc-purge-btn`) ne déclenche aucune copie ni purge au clic.
  - Pistes techniques : vérifier le câblage de `renderGroupMembersList` (`mgr.createPurgeBtn(m)`), l'état de `m.el` / `m.isSecondaryInGroup` lors de `copyAndPurge(m)` -> `purgeDomOnly(m)` -> `extractSingleItemCode(m)` (notamment si `m.el` a été déplacé ou si `isItemPurged(m)` / `findCodeBlockWrapper(m.el)` retourne une valeur inattendue) et ajouter un test unitaire dédié dans `extension_grouping.test.js` couvrant le clic sur le bouton individuel du dernier membre d'un groupe.

## 2. Verrouillage `--no-clipboard`, suppression de code mort & qualité de code
- [ ] **Verrouiller `--no-clipboard` dans `Options de tests` (`test_args_menu.js` / `test_runner_api.py`)** :
  - Afficher `--no-clipboard` coché et verrouillé (`disabled`) avec mention explicite qu'il est obligatoire dans le contexte navigateur et description française complète.
- [ ] **Supprimer le module mort `watch_clipboard/clipboard_watcher/test_session.py`** et vérifier l'absence de référence résiduelle.
- [ ] **Ramener les 3 fonctions > 35 lignes sous le plafond recommandé** : découper `watcher.py::_poll_loop` (37l), `exporter.py::__init__` (39l) et `bg_routes.js::buildRoutes` (46l) à ≤ 35 lignes.
- [ ] **Éliminer le `ResourceWarning: unclosed <socket.socket>` dans les tests Python** : fermer proprement le socket ou serveur HTTP de test responsable de l'avertissement.

# TODO — Outillage (`tools`)

Suivi centralisé des **31 spécifications validées** (consignées dans [`docs/SPECIFICATIONS_CIBLES_VALIDEES.md`](docs/SPECIFICATIONS_CIBLES_VALIDEES.md) et [`docs/SPECIFICATIONS_FONCTIONNELLES.md`](docs/SPECIFICATIONS_FONCTIONNELLES.md)).

## Ordre d'exécution des chantiers
1. **[`docs/TODO_1_BUGS_CRITIQUES.md`](docs/TODO_1_BUGS_CRITIQUES.md)** : correctifs prioritaires (`composer_ui.js`, `block_ack_helper.js`, `token_budget.js`, en-têtes cassés, compléments `.bak`/Git TODO, file d'attente saisie, persistance `(turnIndex, blockSig)`, `SpillDetector`, bouton individuel multi-blocs, verrouillage `--no-clipboard`, suppression `test_session.py`, fonctions ≤ 35l et `ResourceWarning`).
2. **[`docs/TODO_2_PROTECTION_ET_ETAT.md`](docs/TODO_2_PROTECTION_ET_ETAT.md)** : sauvegarde `.prev` / diff visuel / restauration, blocage préventif des troncatures `[TRUNC]` et verrouillage manuel 🔒 `.staged`.
3. **[`docs/TODO_3_POPINS_ET_WORKFLOW.md`](docs/TODO_3_POPINS_ET_WORKFLOW.md)** : suppression du mode `modified`, redimensionnement 4 bords/4 coins (`PanelDragHelper`), `prompt_templates.js` éditable dans la popup + `⚡ Consignes ▾`, popin `Sortie tests` (pictos, onglets `Résumé`/`Log complet`, rapports personnalisés, `🎯 Contexte minimal`), harmonisation sombre des popins, lignes compactées, alerte `*_INTERFACE.md` + workflow `📘 Diff + Specs + Commit`, seuil orange `35 %`, rehaussement dynamique de `N` (`.partK`), jauge fraîcheur `T6 ⚠️` et raccourcis `Alt+D`/`Alt+G` + compteur `📝 TODO (N)`.
4. **[`docs/TODO_4_DECOUPAGE_DEPOTS.md`](docs/TODO_4_DECOUPAGE_DEPOTS.md)** : découpage modulaire en 3 dépôts autonomes (`ChromeAI`, `WatchClipboard`, `ProjectExporter`) avec documentation complète (`README.md`, `*_INTERFACE.md`, URLs Git) et bilan final d'allègement.

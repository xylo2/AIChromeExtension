# TODO — Outillage (`tools`)

Suivi centralisé des spécifications validées (consignées dans [`docs/SPECIFICATIONS_CIBLES_VALIDEES.md`](docs/SPECIFICATIONS_CIBLES_VALIDEES.md) et [`docs/SPECIFICATIONS_FONCTIONNELLES.md`](docs/SPECIFICATIONS_FONCTIONNELLES.md)) et des correctifs prioritaires.

## Ordre d'exécution des chantiers
1. **[`docs/TODO_1_BUGS_CRITIQUES.md`](docs/TODO_1_BUGS_CRITIQUES.md)** : correctif critique de la relance partielle des tests KO (`1.11` — 0 test exécuté lors du ciblage après KO).
2. **[`docs/TODO_2_PROTECTION_ET_ETAT.md`](docs/TODO_2_PROTECTION_ET_ETAT.md)** : sauvegarde `.prev` / diff visuel / restauration (`2.1`), blocage préventif des troncatures `[TRUNC]` (`2.2`) et verrouillage manuel 🔒 `.staged` (`2.3`).
3. **[`docs/TODO_3_POPINS_ET_WORKFLOW.md`](docs/TODO_3_POPINS_ET_WORKFLOW.md)** : suppression du mode `modified`, redimensionnement 4 bords/4 coins (`PanelDragHelper`), `prompt_templates.js` éditable dans la popup + `⚡ Consignes ▾`, popin `Sortie tests` (pictos, onglets `Résumé`/`Log complet`, rapports personnalisés, `🎯 Contexte minimal`), harmonisation sombre des popins, lignes compactées, alerte `*_INTERFACE.md` + workflow `📘 Diff + Specs + Commit`, seuil orange `35 %`, jauge fraîcheur `T6 ⚠️` et raccourcis `Alt+D`/`Alt+G` + compteur `📝 TODO (N)` (`3.9` implémentée, en attente de validation tests).
4. **[`docs/TODO_4_DECOUPAGE_DEPOTS.md`](docs/TODO_4_DECOUPAGE_DEPOTS.md)** : découpage modulaire en 3 dépôts autonomes (`ChromeAI`, `WatchClipboard`, `ProjectExporter`) avec documentation complète (`README.md`, `*_INTERFACE.md`, URLs Git) et bilan final d'allègement.

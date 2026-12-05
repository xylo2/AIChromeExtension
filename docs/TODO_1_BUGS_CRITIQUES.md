# Lot 1 — Bugs fonctionnels & qualité code

## Sous-lot C — Nettoyage technique & Qualité code (`1.8` + `1.9` + `1.10`)
- [ ] **1.8 Suppression du module mort `watch_clipboard/clipboard_watcher/test_session.py`** : supprimer le fichier et vérifier l'absence de référence.
- [ ] **1.9 Découpage des fonctions > 35 lignes (`watcher.py`, `exporter.py`)** : ramener `watcher.py::_poll_loop` et `exporter.py::__init__` à ≤ 35 lignes (`bg_routes.js::buildRoutes` déjà traité).
- [ ] **1.10 Élimination du `ResourceWarning`** : fermer proprement les sockets/serveurs HTTP ouverts dans les tests Python (`test_deep_branches.py` et suites HTTP).

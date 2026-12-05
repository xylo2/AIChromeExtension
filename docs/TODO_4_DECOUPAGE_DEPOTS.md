# Lot 4 — Découpage modulaire en 3 dépôts autonomes & bilan final

- [ ] **4.1 Extraction en 3 dépôts Git autonomes (`ChromeAI`, `WatchClipboard`, `ProjectExporter`)** : séparer les 3 sous-ensembles en dépôts indépendants (à l'image de `TestsRunner`), adapter `pyproject.toml`, migrer les dépendances `pip`, mettre à jour `run_tests_clip.py` et la résolution des chemins entre dépôts frères.
- [ ] **4.2 Documentation complète & contrats d'interface (`README.md`, `docs/*_INTERFACE.md`)** : rédiger pour chaque dépôt son `README.md` et son contrat exhaustif `docs/<NOM>_INTERFACE.md` (schémas JSON HTTP, options CLI, invariants de sécurité et URLs explicites des dépôts frères).
- [ ] **4.3 Bilan final d'allègement & validation 100 %** : auditer la taille des fichiers (≤ 250l) et fonctions (≤ 35l), vérifier 0 warning et ≥ 85 % de couverture sur chacun des 3 dépôts.

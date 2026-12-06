# Lot 4 — Découpage modulaire en 3 dépôts autonomes & bilan final

- [x] **4.1a Extraction du dépôt autonome `ProjectExporter`** (`https://github.com/xylo2/ProjectExporter`) : extraction complète avec `README.md`, `docs/PROJECT_EXPORTER_INTERFACE.md`, CI GitHub Actions, tests au vert et purge du sous-dossier `export/` de `tools`.
- [ ] **4.1b Extraction des dépôts autonomes `ChromeAI` et `WatchClipboard`** : séparer les 2 sous-ensembles restants en dépôts indépendants (à l'image de `TestsRunner` et `ProjectExporter`), adapter `pyproject.toml`, migrer les dépendances `pip` et la résolution des chemins entre dépôts frères.
- [ ] **4.2 Documentation complète & contrats d'interface (`README.md`, `docs/*_INTERFACE.md`)** : rédiger pour chaque dépôt son `README.md` et son contrat exhaustif `docs/<NOM>_INTERFACE.md` (schémas JSON HTTP, options CLI, invariants de sécurité et URLs explicites des dépôts frères).
- [ ] **4.3 Bilan final d'allègement & validation 100 %** : auditer la taille des fichiers (≤ 250l) et fonctions (≤ 35l), vérifier 0 warning et ≥ 85 % de couverture sur chacun des 3 dépôts.

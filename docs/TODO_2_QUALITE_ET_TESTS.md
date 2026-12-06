# Lot 2 — Qualité statique, architecture des tests & couverture

- [ ] **2.2 [ARCHITECTURE TESTS QUALITÉ] Discussion sur le bon emplacement des tests et contrôles de qualité**
  - *Question ouverte à trancher ensemble* : déterminer où doivent vivre et s'exécuter les différents niveaux de contrôle qualité (SPDX, docstrings, plafonds de 250 lignes / 35-50 lignes par fonction, règles d'URLs/backticks, cohérence `pyproject.toml` / `*_INTERFACE.md`) :
    1. **Centralisés dans `TestsRunner`** (règles génériques exécutées à chaque campagne de tests sur tout projet consommateur).
    2. **Locaux à chaque dépôt** (`tests/test_*_quality.py` / `test_pyproject_config.py` propres aux conventions ou fichiers de configuration de chaque projet).
    3. **Au moment de l'assemblage (`watch_clipboard` / `SyntaxChecker`) ou du pré-commit (`git_precommit.py`)** pour bloquer/avertir au plus tôt sans alourdir la suite unitaire.

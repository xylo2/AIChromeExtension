# Lot 2 — Qualité statique, architecture des tests & couverture

- [ ] **2.2 [ARCHITECTURE TESTS QUALITÉ] Discussion sur le bon emplacement des tests et contrôles de qualité**
  - *Question ouverte à trancher ensemble* : déterminer où doivent vivre et s'exécuter les différents niveaux de contrôle qualité (SPDX, docstrings, plafonds de 250 lignes / 35-50 lignes par fonction, règles d'URLs/backticks, cohérence `pyproject.toml` / `*_INTERFACE.md`) :
    1. **Centralisés dans `TestsRunner`** (règles génériques exécutées à chaque campagne de tests sur tout projet consommateur).
    2. **Locaux à chaque dépôt** (`tests/test_*_quality.py` / `test_pyproject_config.py` propres aux conventions ou fichiers de configuration de chaque projet).
    3. **Au moment de l'assemblage (`watch_clipboard` / `SyntaxChecker`) ou du pré-commit (`git_precommit.py`)** pour bloquer/avertir au plus tôt sans alourdir la suite unitaire.
- [ ] **2.1 [QUALITY] Réduction des fonctions dépassant 35 lignes (warnings AST)**
  (`watch_clipboard/clipboard_watcher/http_routes.py`,
  `watch_clipboard/clipboard_watcher/prompt_templates_api.py`) :
  - Découper `http_routes.py::_handle_status_get` (49 lignes) et `prompt_templates_api.py::_scan_prompts_folder` (36 lignes) sous le seuil d'avertissement de 35 lignes.

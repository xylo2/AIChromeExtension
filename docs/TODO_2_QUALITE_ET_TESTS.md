# Lot 2 — Qualité statique, architecture des tests & couverture

- [x] **2.2 [ARCHITECTURE TESTS QUALITÉ — OPTION A VALIDÉE] Répartition des contrôles qualité et seuil préventif (`3.73`)** :
  - **Décision validée** :
    1. **Règles génériques centralisées dans `TestsRunner`** : SPDX GPL v3, docstrings françaises, absence de triples backticks littéraux, détection des lignes compactées (`3.6`), alerte douce à `210` lignes et blocage dur à `250` lignes.
    2. **Contrôles immédiats à l'assemblage (`watch_clipboard` / `SyntaxChecker`)** : syntaxe (`.py`, `.json`, `.js`), troncature, avertissement à `210` lignes et rejet au-delà de `250` lignes dès l'écriture disque.
    3. **Normalisation automatique en pré-commit (`git_precommit.py`)** : fins de ligne LF, espaces traînants et formatage d'URLs.
- [ ] **2.3 [COMPRÉHENSIONS PYTHON — OPTION A VALIDÉE]** (`TestsRunner/src/tests_runner/`) : bloquer par analyse AST toute compréhension (`ListComp`, `SetComp`, `DictComp`, `GeneratorExp`) dépassant `88` caractères sur une ligne ou ayant `len(node.generators) > 1` ou `sum(len(g.ifs) for g in node.generators) > 1`.

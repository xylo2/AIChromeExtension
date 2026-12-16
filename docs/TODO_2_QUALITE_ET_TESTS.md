# Lot 2 — Qualité statique, architecture des tests & couverture

- [ ] **2.3 [COMPRÉHENSIONS PYTHON — OPTION A VALIDÉE]** (`TestsRunner/src/tests_runner/`) : bloquer par analyse AST toute compréhension (`ListComp`, `SetComp`, `DictComp`, `GeneratorExp`) dépassant `88` caractères sur une ligne ou comportant plus d'un `for` ou plus d'un `if`.
- [ ] **2.4 [ALLÈGEMENT & CHARGEMENT DYNAMIQUE DES TESTS `ChromeAI`]** (`ChromeAI/tests/*.test.js`, `ChromeAI/tests/helpers/`) :
  - Remplacer les listes manuelles de scripts `.js` codées en dur dans les 9 fichiers de tests (`extension_logic.test.js`, `block_ack_helper.test.js`, `extension_panels.test.js`, etc.) par un chargeur partagé lisant dynamiquement `ChromeAI/manifest.json`.
  - Factoriser les doublures DOM (`createDomSandbox` de 147 lignes), scinder les 14 blocs `describe`/`test` dépassant `90` lignes et supprimer les tests redondants qui ne vérifient que des méthodes de repli isolées sans valeur métier.

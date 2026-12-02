# TODO — `tools` (`ChromeAI`, `watch_clipboard`, `export`)

- [x] **Remplacer le mot-clé d'enchaînement « Suite » par « Continue »** (`ChromeAI/content.js`, `ChromeAI/block_manager.js`, `ChromeAI/block_verifier.js`, `ChromeAI/content_events.js`, `watch_clipboard/watch_clipboard.py` et tests associés) :
  - Mettre à jour le bouton rapide du compositeur (`els.nextBtn`), l'envoi automatique (`maybeAutoSendSuite`), la bannière de compte à rebours, la détection de fin de tour (`hasSuitePromptAfterBlock`) et le raccourci clavier `Alt+S`.
  - **Conserver impérativement un commentaire explicite dans le code** précisant que le mot « Suite » seul en entrée provoque des plantages / erreurs internes côté serveur IA.

- [ ] **S'aligner sur les autres projets avec une couverture de code minimale de 85 %** (`watch_clipboard/tools/run_tests_clip.py`, `watch_clipboard/tools/coverage_report.py` et suites de tests `watch_clipboard` / `export` / `ChromeAI`) :
  - Appliquer le seuil de couverture minimale de **85 %** dans le lanceur et le rapport de couverture (à l'instar des projets frères) et compléter les tests unitaires pour maintenir l'ensemble des modules au-dessus de ce seuil.

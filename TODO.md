# TODO — `tools` (`ChromeAI`, `watch_clipboard`, `export`)

- [ ] **Remplacer le mot-clé d'enchaînement « Suite » par « Continue »** (`ChromeAI/content.js`, `ChromeAI/block_manager.js`, `ChromeAI/block_verifier.js`, `ChromeAI/content_events.js`, `watch_clipboard/watch_clipboard.py` et tests associés) :
  - Mettre à jour le bouton rapide du compositeur (`els.nextBtn`), l'envoi automatique (`maybeAutoSendSuite`), la bannière de compte à rebours, la détection de fin de tour (`hasSuitePromptAfterBlock`) et le raccourci clavier `Alt+S`.
  - **Conserver impérativement un commentaire explicite dans le code** précisant que le mot « Suite » seul en entrée provoque des plantages / erreurs internes côté serveur IA.

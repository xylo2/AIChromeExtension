# Lot 3 — Ergonomie des popins, tests, workflow Git & jauge T6 (Lot G restant)

> **Règle impérative** : avant toute implémentation sur ces évolutions ergonomiques, soumettre **une seule micro-décision à la fois** (options nommées A, B, C… + option recommandée) à validation utilisateur.

- [ ] **3.49 [BOUTON AFFICHER APRÈS PURGE DOM — OPTION A VALIDÉE : `📄 VOIR DISQUE` EN POPIN]**
  (`ChromeAI/block_controls_ui.js`, `ChromeAI/turn_grouper.js`,
  `ChromeAI/block_manager.js`, `ChromeAI/tests/extension_grouping.test.js`) :
  - *Décision validée (Option A)* :
    1. Remplacer l'action du bouton `Afficher` dès qu'un bloc (individuel ou ligne de groupe) est purgé du DOM par **`📄 Voir disque`**.
    2. Au clic sur `📄 Voir disque`, interroger `READ_SAVED_FILE` (`GET /read-file`) et afficher le contenu réel assemblé sur disque dans une popin mobile déplaçable (`PanelDragHelper`).
- [ ] **3.76 [PERTE DE LA SORTIE DES TESTS LORS DU PREMIER MESSAGE D'UNE CONVERSATION]**
  (`ChromeAI/test_actions.js`, `ChromeAI/test_panel.js`, `ChromeAI/chat_injector.js`) :
  - *Problème* : lorsque les tests échouent et que le résultat KO est envoyé automatiquement comme **premier message** d'une nouvelle conversation (Google AI Mode `/search` -> redirection SPA vers le fil), la redirection efface le rapport ou ferme le panneau `Sortie tests` avant que l'IA ne le reçoive, faisant perdre la trace complète des tests KO.
  - *Attendus* : persister le dernier rapport d'échec dans `chrome.storage.local` (ou réinjecter / rouvrir `📋 Sortie tests` après la redirection initiale) afin de ne jamais perdre la trace complète des tests KO.
- [ ] **3.77 [ERGONOMIE BARRE FLOTTANTE — DÉPLACEMENT / REPLI COMPACT]**
  (`ChromeAI/floating_bar_ui.js`, `ChromeAI/styles.css` — *soumettre une micro-décision avant implémentation*) :
  - *Problème* : en position fixe bas-droite (`bottom: 14px; right: 16px`), la barre flottante peut masquer le bouton natif Envoyer/Arrêter du compositeur sur écran réduit.
  - *Pistes* : mode repliable compact (`−` / `+`) et/ou poignée de déplacement avec mémorisation de position.
- [ ] **3.78 [ERGONOMIE POPINS — FERMETURE `ÉCHAP`, CASCADE & DENSITÉ DES LIGNES]**
  (`ChromeAI/panel_drag_helper.js`, `ChromeAI/event_history_panel.js`, `ChromeAI/styles.css` — *soumettre une micro-décision avant implémentation*) :
  - *Problème* : fermeture uniquement à la souris, superposition exacte au centre lors de l'ouverture de plusieurs popins simultanées, et surcharge horizontale des 5 boutons par ligne dans *Suivi d'assemblage*.
  - *Pistes* : raccourci clavier `Échap` sur la popin active, décalage en cascade (`+24px`) et regroupement/compaction des actions secondaires par fichier.
- [ ] **3.87 [OPTIONS CLI & AFFICHAGE STREAMING `run_tests_clip.py` / `TestsRunner`]**
  (`tools/run_tests_clip.py`, `TestsRunner/src/tests_runner/`, `ChromeAI/test_actions.js` — *soumettre une micro-décision avant implémentation*) :
  - *Attendus* :
    1. Ajouter une option CLI **`--python-only`** pour exécuter uniquement les tests Python depuis `run_tests_clip.py` (et la rendre cochable dans la fenêtre d'options de l'extension).
    2. Ajouter une option CLI **`--node-only`** pour exécuter uniquement les tests Node.js depuis `run_tests_clip.py` (et la rendre cochable dans la fenêtre d'options de l'extension).
    3. Afficher la numérotation des tests Python au format **`[index/total]`** (ex. `[87/90] TestStatusServer.test_...` au lieu de `[87] TestStatusServer.test_...`).
    4. Diffuser la sortie des tests Node.js en **streaming temps réel** au fur et à mesure de leur exécution (sans mise en mémoire tampon globale jusqu'à la fin).
    5. Marquer clairement le **début de chaque nouveau test Node.js** dans le flux d'affichage (`[i/N]` ou en-tête explicite) afin d'identifier immédiatement le test en cours.
- [ ] **3.99 [DEBOUNCE 300 MS & BOUTONS `TOUT / AUCUN` DANS EXPORT & GIT]**
  (`ChromeAI/export_menu.js`, `ChromeAI/git_scan_ui_helper.js` — *soumettre une micro-décision avant implémentation*) :
  - *Problème* : chaque case cochée dans le menu d'export lance immédiatement un sous-processus Python `EXPORT_PREVIEW`, et la sélection/désélection en lot nécessite des clics individuels.
  - *Attendus* : anti-rebond de `300 ms` sur le recalcul d'estimation et contrôles rapides `Tout / Aucun` dans les popins *Exporter* et *Modifications Git*.
- [ ] **3.100 [DEMANDE MANUELLE DES FRAGMENTS `[ATTENTE]` MANQUANTS]**
  (`ChromeAI/event_history_panel.js`, `ChromeAI/cycle_directives.js` — *soumettre une micro-décision avant implémentation*) :
  - *Problème* : lorsqu'un fichier multi-parties reste bloqué en `[ATTENTE]` hors mode `Cycle ON`, aucun bouton ne permet d'envoyer à l'IA la liste exacte des parties manquantes.
  - *Attendus* : bouton compact sur les lignes `[ATTENTE]` dans *Suivi d'assemblage* générant le prompt des fragments manquants.
- [ ] **3.39 / 3.13 / 3.4–3.12 [ISOLATION ONGLET & CALIBRATION TOKENS]**
  (`ChromeAI/content.js`, `ChromeAI/token_budget.js`) :
  - *Attendus* : finaliser l'isolation multi-onglets (`3.39`) et affiner la calibration de la jauge de tokens multi-langages (`3.13`).

# TODO — Ergonomie & harmonisation des popins (`ChromeAI`)

## 1. Harmonisation des popins `Périmètre d'export` & `Options de tests` (à arbitrer 1 choix à la fois)
- [ ] **Harmoniser complètement le design de la popin `Périmètre d'export` (`export_menu.js` / `styles.css`)** :
  - Aligner la palette sur le thème sombre unifié (`#0f172a` / `#1e293b`, bordures `#334155`, `accent-color: #38bdf8`), remplacer les fonds pleins criards par des cartes sombres sobres avec indicateur discret, badge `⭐ Recommandé` et colonne chiffrée alignée à droite.
- [ ] **Harmoniser la popin `Options de run_tests_clip.py` et garantir des descriptions pertinentes sur 100 % des paramètres (`script_args_inspector.py` / `test_args_menu.js` / `styles.css`)** :
  - Supprimer les noms techniques bruts (`no_clipboard`, `fix`, `failed_tests`, `min_coverage`), afficher `--no-clipboard` coché et verrouillé obligatoire dans le navigateur avec description française complète, et harmoniser le thème sombre des champs texte et cases à cocher.

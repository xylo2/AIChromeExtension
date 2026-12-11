# Lot 0 — Réparation des régressions post-commit `8ef06dd6` (`ChromeAI` & `watch_clipboard`)

Plan de remise en état fonctionnelle suite à l'audit du `git diff` entre `8ef06dd607bd2dce7522621143dbb8c64801da8a` et `HEAD`.
**Règle d'exécution** : traiter chaque étape dans l'ordre et valider 100 % des tests unitaires et E2E avant de passer à la suivante.

*(Les étapes 1 à 5 — `5.1`, `5.2`, `5.3`, `5.4`, `5.6`, `5.7` et `5.8` — ont été réalisées, testées au vert et supprimées.)*

---

## Étape 6 — Audit final & validation globale avant commit
- [ ] **5.5 [VALIDATION COMPLÈTE & PRÉ-COMMIT]** :
  1. Exécuter `python run_tests_clip.py --no-clipboard` (100 % pass, 0 warning, couverture ≥ 85 %, taille fichiers ≤ 250 lignes et fonctions ≤ 35 lignes).
  2. Tester manuellement dans Chrome : rechargement à chaud de `ChromeAI`, clic sur `🔴 Watcher OFF` / `Démarrer` depuis la popup, copie d'un bloc et exécution d'un tour `Cycle ON`.
  3. Valider le diff Git (`Diff -> Docs & Commit`) avant le commit final.

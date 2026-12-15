# TODO — Workspace `tools`

> **Règle impérative** : avant toute implémentation, soumettre **une seule micro-décision à la fois** (options nommées A, B, C… + option recommandée) à validation utilisateur.

## Priorité 1 — Ultra prioritaire (Tests E2E, robustesse & double sauvegarde `.prev`)
- [ ] **3.90 [E2E CHROMIUM — BANNIÈRE COMMIT & JOURNAL]** — Ajouter les scénarios E2E dans `ChromeAI/tests/e2e/` (et relayer `POST /journal-entry` dans `e2e_mock_server.py`) :
  - Échec `POST /git-commit` -> affichage de `.gmc-git-top-banner`, copie d'erreur, envoi à l'IA, puis disparition automatique au commit réussi (Micro-décision 1 : Option A).
  - Bloc `=== JOURNAL_ENTRY ===` -> clic sur `📊 Insérer dans le journal`, écriture sans tableau en tête de `JOURNAL_REORIENTATIONS_IA.md` et retour visuel `⏳` / `✅` / `❌` sur `🔄 Revalider la doc` & `💬 Message de commit` (Micro-décisions 2 & 3 : Option A).
- [ ] **3.91 [E2E CHROMIUM — DIFF & RESTAURATION `.prev`]** — Ajouter un scénario E2E vérifiant l'écrasement d'un fichier, l'ouverture de la popin de diff coloré (`GET /diff-file-prev`), et la restauration disque via `↩️ Restaurer` (`POST /restore-file-prev`) (Micro-décision 4 : Option A).
- [ ] **3.92 [SAUVEGARDE `.prev` + `.prev2` (N-1 & N-2)]** — Étendre la rotation de sauvegarde dans `watch_clipboard` (`file_lock_manager.py` / `protection_api.py`) et `ChromeAI` (`event_history_panel.js`, `event_history_diff_ui.js`) pour conserver deux niveaux d'historique (`.prev` pour `N-1` et `.prev2` pour `N-2`) avec diff et restauration de l'un ou l'autre.
- [ ] **3.93 [E2E CHROMIUM — APERÇU SVG & SÉCURITÉ XSS]** — Ajouter un scénario E2E injectant un bloc `image.svg` contenant `<script>` et `onclick`, vérifiant l'infobulle d'aperçu au survol dans le viewport, la suppression des éléments dangereux et le téléchargement `.svg` (Micro-décision 5 : Option A).
- [ ] **3.94 [E2E CHROMIUM — EXPORT MULTI-LOTS & BUILD STREAMING]** — Ajouter deux scénarios E2E dans `ChromeAI/tests/e2e/` :
  - Export volumineux découpé en `Lot 1/2` -> détection de `Lot 1/2 reçu` et enchaînement automatique du `Lot 2/2` (Micro-décision 6 : Option A).
  - Clic sur `🔨 Générer le package` (`build_package.py`) -> streaming en direct, arrêt manuel `⏹️ Arrêter` et envoi du rapport tronqué à l'IA en cas d'échec (Micro-décision 7 : Option A).
- [ ] **3.95 [TESTS ROBUSTESSE OS, HTTP SÉCURITÉ & AUDIT DÉPÔT]** — Ajouter trois suites de tests dédiées :
  - **Robustesse OS** : concurrence du verrou `InstanceLock`, chemins Windows avec espaces/caractères spéciaux et blocage `Path Traversal`.
  - **Intégration HTTP & sécurité** : contrôle réel de `X-Watcher-Token`, rejet `403` sur `Origin` non autorisé, rejet `413` au-delà de `15 Mo` et purge des fragments `.partK` orphelins.
  - **Audit structurel automatisé** : vérification globale des plafonds (`<= 250` lignes/fichier, `<= 35` lignes/fonction) et absence de faux positifs regex.

## Priorité 3 — Bugs fonctionnels
- [ ] **3.76 [PERTE RAPPORT TESTS AU 1ER MESSAGE]** — Persister et restaurer le rapport de tests KO lors d'une redirection SPA initiale (`/search`).

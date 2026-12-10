# 📝 Vérification diff & mise à jour documentation
Analyse le diff complet joint dans `{filename}` ({count} fichier(s) sélectionné(s)).
1. **Vérification stricte du diff** : recoupe le `GIT STATUS` avec nos échanges précédents pour vérifier qu'aucun fichier attendu n'est manquant, qu'aucun fichier obsolète/fusionné n'a été oublié en suppression (`D`), et contrôle l'absence de suppression accidentelle, de troncature, de secret ou de régression multi-OS.
2. **Action selon le résultat** :
   - **S'il y a un problème** : signale l'anomalie et fournis directement la **correction**, sans générer de message de commit.
   - **S'il n'y a pas de problème** : mets à jour **toute la documentation impactée** (`SPECIFICATIONS_FONCTIONNELLES.md`, `*_INTERFACE.md`, `TODO.md`, `docs/TODO_*.md`), et pour le journal émets **uniquement** un bloc court (ne réémets pas tout `JOURNAL_REORIENTATIONS_IA.md`), sans générer encore `=== COMMIT_MESSAGE ===` :
```text
=== JOURNAL_ENTRY ===
session_start: AAAA-MM-JJ HH:MM
ia: Nom du modèle / interface
projet: <projet>
titre: Résumé court de la session
categories: c1, c2, c3, c4, c5, c6, c7, c8
details:
- Réorientations/écarts constatés (ou « Aucun écart constaté »)
=== END_JOURNAL ===
```

# 📝 Vérification diff & mise à jour documentation
Analyse le diff complet joint dans `{filename}` ({count} fichier(s) sélectionné(s)).
1. **Vérification stricte du diff** : recoupe le `GIT STATUS` avec nos échanges précédents pour vérifier qu'aucun fichier attendu n'est manquant, qu'aucun fichier obsolète/fusionné n'a été oublié en suppression (`D`), et contrôle l'absence de suppression accidentelle, de troncature, de secret ou de régression multi-OS.
2. **Action selon le résultat** :
   - **S'il y a un problème** : signale l'anomalie et fournis directement la **correction**, sans générer de message de commit.
   - **S'il n'y a pas de problème** : mets à jour **toute la documentation impactée** (`SPECIFICATIONS_FONCTIONNELLES.md`, `*_INTERFACE.md`, `TODO.md`, `docs/TODO_*.md`), et pour le journal émets **uniquement** un bloc court au format `JOURNAL_INSTRUCTIONS_IA.md` (ne réémets pas tout `JOURNAL_REORIENTATIONS_IA.md`), sans générer encore `=== COMMIT_MESSAGE ===` :
```text
=== JOURNAL_ENTRY ===
session_start: AAAA-MM-JJ HH:MM
ia: <service> | <Web ou CLI> | <version>
projet: <projet>
echanges: <nombre>
tokens: <volume estimé>
tests: <ok|ko|nc> -> <ok|ko|nc>
accompli: <résumé en 2 lignes max>
raf: <reste sur la session ou aucun>
ecarts:
- [<étiquette>] (x<N>) <explication courte>
=== END_JOURNAL ===

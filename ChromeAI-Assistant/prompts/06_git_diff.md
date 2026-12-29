# 🔍 Audit strict du git diff
Contrôle strictement le `git diff` selon les 4 points suivants :
1. **Exhaustivité du `GIT STATUS`** : aucun fichier attendu manquant, aucun fichier obsolète oublié en suppression (`D`).
2. **Intégrité des suppressions (`-`)** : aucune fonction, méthode ou garde-fou existant supprimé par erreur.
3. **Compatibilité multi-OS (Windows & Linux/CI)** : casse des noms de fichiers, séparateurs (`\` vs `/`), répertoires temporaires.
4. **Propreté** : absence de secrets, de triples backticks littéraux.

# Lot 2 — Intégrité des fichiers, sauvegarde `.prev`, suppression & verrouillage 🔒

- [ ] **2.3 Verrouillage manuel 🔒 avec mise en attente `.staged` (`assembler.py`, `event_history_panel.js`)** : persister le cadenas 🔒/🔓 dans `.watch_clipboard/locked.txt`, stocker en `.staged` tant que verrouillé et appliquer sur disque au déverrouillage 🔓.
- [ ] **2.4 Suppression sécurisée `=== DELETE_FILE: chemin/relatif ===` (`assembler.py`, `file_protection.py`, `spill_detector.js`, `block_manager.js`)** : reconnaître la balise `=== DELETE_FILE: ... ===`, sauvegarder le fichier dans `.watch_clipboard/<chemin>.prev` avant suppression (restauration possible via `↩️ Restaurer`), respecter le verrouillage 🔒 `.staged` et émettre `[SUPPRIMÉ]`.

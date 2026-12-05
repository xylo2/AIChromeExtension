# Lot 2 — Intégrité des fichiers, sauvegarde `.prev` & verrouillage 🔒

- [ ] **2.2 Blocage préventif des troncatures `[TRUNC]` (`assembler.py`, `content_automation.js`)** : détecter avant écriture `// ... rest of code`, `# ... existing code`, `/* ... */`, purger le cache partiel et relancer l'IA si `⚡ Fix ON`.
- [ ] **2.3 Verrouillage manuel 🔒 avec mise en attente `.staged` (`assembler.py`, `event_history_panel.js`)** : persister le cadenas 🔒/🔓 dans `.watch_clipboard/locked.txt`, stocker en `.staged` tant que verrouillé et appliquer sur disque au déverrouillage 🔓.

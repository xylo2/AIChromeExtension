# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Tampon circulaire thread-safe des événements récents de watch_clipboard.

"""Module activity_log.py."""
from collections import deque
from datetime import datetime
import threading
from typing import Deque, Dict, List

class ActivityLogBuffer:
    """Conserve les dernières entrées horodatées de l'activité du watcher."""

    def __init__(self, max_entries: int = 100) -> None:
        """Initialise le tampon circulaire avec sa capacité maximale."""
        self._max_entries: int = max(10, int(max_entries))
        self._entries: Deque[Dict[str, str]] = deque(maxlen=self._max_entries)
        self._lock: threading.Lock = threading.Lock()

    def record(self, category: str, message: str) -> None:
        """Ajoute une entrée horodatée au journal d'activité."""
        clean_msg: str = str(message or "").strip()
        if not clean_msg:
            return
        entry: Dict[str, str] = {
            "ts": datetime.now().strftime("%H:%M:%S"),
            "category": str(category or "INFO").strip().upper(),
            "message": clean_msg,
        }
        with self._lock:
            self._entries.append(entry)

    def get_entries(self) -> List[Dict[str, str]]:
        """Retourne une copie chronologique des entrées enregistrées."""
        with self._lock:
            return list(self._entries)

    def clear(self) -> None:
        """Vide toutes les entrées du journal d'activité."""
        with self._lock:
            self._entries.clear()

GLOBAL_ACTIVITY_LOG: ActivityLogBuffer = ActivityLogBuffer(max_entries=100)

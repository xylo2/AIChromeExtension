# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Tampon circulaire thread-safe des événements récents et erreurs système.

"""Module activity_log.py."""

from collections import deque
from datetime import datetime
import os
import threading
from typing import Deque, Dict, List

SYSTEM_CATEGORIES: tuple[str, ...] = ("ERR", "EXIT", "CRASH")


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

    def get_entries(self, system_only: bool = False) -> List[Dict[str, str]]:
        """Retourne une copie chronologique des entrées (filtrée si demandé)."""
        with self._lock:
            items = list(self._entries)
        if not system_only:
            return items
        return [e for e in items if e.get("category") in SYSTEM_CATEGORIES]

    def clear(self) -> None:
        """Vide toutes les entrées du journal d'activité."""
        with self._lock:
            self._entries.clear()


def read_stderr_entries(
    stderr_log_path: str, limit: int = 20, min_offset: int = 0
) -> List[Dict[str, str]]:
    """Lit les dernières lignes techniques de watch_clipboard_stderr.log."""
    if not stderr_log_path or not os.path.isfile(stderr_log_path):
        return []
    try:
        with open(stderr_log_path, "rb") as f_log:
            if min_offset > 0:
                f_log.seek(min_offset)
            raw_text = f_log.read().decode("utf-8", errors="replace")
    except OSError:
        return []
    raw_lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
    entries: List[Dict[str, str]] = []
    for line in raw_lines[-limit:]:
        if line.startswith("[") and "] START " in line:
            continue
        is_dated: bool = len(line) >= 21 and line.startswith("[20")
        ts_val: str = line[12:20] if is_dated else "--:--:--"
        entries.append({"ts": ts_val, "category": "STDERR", "message": line})
    return entries


GLOBAL_ACTIVITY_LOG: ActivityLogBuffer = ActivityLogBuffer(max_entries=100)

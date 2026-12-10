# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Abstraction lecture/écriture du presse-papiers (Win32 natif ou Tkinter)."""

import ctypes
import os
import time
import tkinter as tk
from typing import Any, Optional


class ClipboardBackend:
    """Encapsule l'accès Win32 natif ou Tk au presse-papiers système."""

    MAX_READ_ERRORS_BEFORE_RESET: int = 3

    def __init__(self) -> None:
        """Initialise l'état interne des backends Win32 et Tkinter."""
        self.root: Optional[Any] = None
        self.use_win32: bool = False
        self.consecutive_read_errors: int = 0
        self.lock_warned: bool = False

    @staticmethod
    def should_use_tk() -> bool:
        """Indique si Tk doit être utilisé (Unix/macOS ou tk.Tk mocké)."""
        return os.name != "nt" or getattr(tk.Tk, "__module__", "") != "tkinter"

    def init_backend(self) -> None:
        """Active le backend Win32 natif ou initialise la fenêtre Tk cachée."""
        self.use_win32 = not self.should_use_tk()
        if not self.use_win32 and self.root is None:
            self.recreate_tk_root()

    def get_win32_sequence_number(self) -> Optional[int]:
        """Lit le compteur de séquence Win32 sans ouvrir le presse-papiers."""
        if os.name != "nt":
            return None
        try:
            return int(ctypes.windll.user32.GetClipboardSequenceNumber())
        except Exception:
            return None
    def pump_tk_events(self) -> None:
        """Pompe les événements de la fenêtre Tk cachée si active."""
        if self.root is None or not hasattr(self.root, "update_idletasks"):
            return
        try:
            self.root.update_idletasks()
        except Exception:
            self.recreate_tk_root()

    def recreate_tk_root(self) -> None:
        """Recrée la fenêtre Tk cachée (Unix/macOS ou tests)."""
        if self.root is not None:
            try:
                self.root.destroy()
            except Exception:
                pass
        if not self.should_use_tk():
            self.root = None
            self.consecutive_read_errors = 0
            return
        try:
            new_root = tk.Tk()
            new_root.withdraw()
            self.root = new_root
            self.consecutive_read_errors = 0
        except Exception:
            self.root = None

    def read_tk_text(self, retries: int = 3) -> Optional[str]:
        """Lit le texte via Tkinter avec gestion d'absence de sélection."""
        if self.root is None:
            return ""
        for attempt in range(retries):
            try:
                text: str = self.root.clipboard_get()
                self.consecutive_read_errors = 0
                return text
            except Exception as exc:
                low: str = str(exc).lower()
                if "doesn't exist" in low or "selection" in low:
                    self.consecutive_read_errors = 0
                    return ""
                if attempt < retries - 1:
                    time.sleep(0.015)
        self.consecutive_read_errors += 1
        if self.consecutive_read_errors >= self.MAX_READ_ERRORS_BEFORE_RESET:
            self.recreate_tk_root()
        return None

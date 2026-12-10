# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Surveillance continue du presse-papiers système sans verrouillage.

"""Module watcher.py."""
import ctypes
import os
import time
import tkinter as tk
from typing import Any, List, Optional
from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.browser_monitor import is_process_running
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.syntax_checker import SyntaxChecker
from clipboard_watcher.win32_clipboard import (
    read_win32_clipboard_text,
    write_win32_clipboard_text,
)


class ClipboardWatcher:
    """Surveille le presse-papiers, assemble et restaure l'ancien contenu."""

    STARTUP_GRACE_SECONDS: float = 8.0
    MAX_READ_ERRORS_BEFORE_RESET: int = 3
    BROWSER_MISSING_THRESHOLD: int = 1

    def __init__(self, base_dir: str, assembler: FileAssembler, config: WatcherConfig) -> None:
        """Initialise l'état de scrutation et la détection du navigateur parent."""
        self.base_dir: str = base_dir
        self.assembler: FileAssembler = assembler
        self.config: WatcherConfig = config
        self._root: Optional[Any] = None
        self._use_win32_clip: bool = False
        self._last_seq_num: Optional[int] = None
        self._consecutive_read_errors: int = 0
        self._lock_warned: bool = False
        self._browser_exe: str = os.environ.get("WATCH_CLIPBOARD_BROWSER_EXE", "").strip()
        self._started_at: float = time.monotonic()
        self._last_browser_check: float = self._started_at
        self._browser_missing_streak: int = 0
    def _is_process_running(self, process_name: str) -> bool:
        """Délègue la vérification d'activité du processus navigateur."""
        return is_process_running(process_name)

    def _should_exit_with_browser(self) -> bool:
        """Indique si le watcher doit s'arrêter suite à la fermeture du navigateur."""
        if not self.config.auto_exit_on_browser_close or not self._browser_exe:
            return False
        now: float = time.monotonic()
        if now - self._started_at < self.STARTUP_GRACE_SECONDS or now - self._last_browser_check < 2.0:
            return False
        self._last_browser_check = now
        if self._is_process_running(self._browser_exe):
            self._browser_missing_streak = 0
            return False
        self._browser_missing_streak += 1
        return self._browser_missing_streak >= self.BROWSER_MISSING_THRESHOLD

    def _get_win32_sequence_number(self) -> Optional[int]:
        """Lit le compteur de séquence du presse-papiers Windows sans l'ouvrir."""
        if os.name != "nt":
            return None
        try:
            return int(ctypes.windll.user32.GetClipboardSequenceNumber())
        except Exception:
            return None

    @staticmethod
    def _should_use_tk_backend() -> bool:
        """Indique si Tk doit être utilisé (Unix/macOS ou tk.Tk mocké en test)."""
        return os.name != "nt" or getattr(tk.Tk, "__module__", "") != "tkinter"

    def _pump_tk_events(self) -> None:
        """Pompe les événements de la fenêtre Tk cachée si elle est active."""
        if self._root is None or not hasattr(self._root, "update_idletasks"):
            return
        try:
            self._root.update_idletasks()
        except Exception:
            self._recreate_tk_root()
    def _recreate_tk_root(self) -> None:
        """Recrée la fenêtre Tk cachée (Unix/macOS ou environnement de test)."""
        if self._root is not None:
            try:
                self._root.destroy()
            except Exception:
                pass
        if not self._should_use_tk_backend():
            self._root = None
            self._consecutive_read_errors = 0
            return
        try:
            new_root = tk.Tk()
            new_root.withdraw()
            self._root = new_root
            self._consecutive_read_errors = 0
        except Exception:
            self._root = None

    def _get_clipboard_text(self, retries: int = 3) -> Optional[str]:
        """Lit le contenu texte du presse-papiers (Win32 natif ou Tk en repli)."""
        if self._root is None and self._use_win32_clip:
            res: Optional[str] = read_win32_clipboard_text(retries=retries)
            if res is None:
                if not self._lock_warned:
                    self._lock_warned = True
                    SyntaxChecker._safe_print("[CLIPBOARD] Presse-papiers verrouillé par une autre application (nouvelle tentative)...")
            elif self._lock_warned:
                self._lock_warned = False
            return res
        if self._root is None:
            return ""
        for attempt in range(retries):
            try:
                text: str = self._root.clipboard_get()
                self._consecutive_read_errors = 0
                return text
            except Exception as exc:
                err_msg: str = str(exc).lower()
                if "doesn't exist" in err_msg or "selection" in err_msg:
                    self._consecutive_read_errors = 0
                    return ""
                if attempt < retries - 1:
                    time.sleep(0.015)
        self._consecutive_read_errors += 1
        if self._consecutive_read_errors >= self.MAX_READ_ERRORS_BEFORE_RESET:
            self._recreate_tk_root()
        return None
    def _clear_clipboard_once(self) -> bool:
        """Vide le presse-papiers pour purger tout bloc de code déjà traité."""
        if self._use_win32_clip:
            ok: bool = write_win32_clipboard_text("")
            if not ok:
                SyntaxChecker._safe_print("[CLIPBOARD] Impossible de vider le presse-papiers (verrouillé).")
            return ok
        if self._root is not None:
            try:
                self._root.clipboard_clear()
                self._root.update()
                return True
            except Exception:
                self._recreate_tk_root()
        return False

    def _restore_clipboard_text(self, previous_text: str) -> None:
        """Restaure le contenu précédent dans le presse-papiers ou le vide s'il était vide."""
        if not previous_text or self.assembler.has_file_tags(previous_text):
            self._clear_clipboard_once()
            return
        if self._use_win32_clip and write_win32_clipboard_text(previous_text):
            return
        if self._root is not None:
            try:
                self._root.clipboard_clear()
                self._root.clipboard_append(previous_text)
                self._root.update()
            except Exception:
                self._recreate_tk_root()

    def _handle_clipboard_text(self, current: str, last_seen: str, saved_user_clip: str) -> tuple[str, str]:
        """Traite un nouveau texte lu dans le presse-papiers et met à jour l'état."""
        if not current:
            return last_seen, saved_user_clip
        has_tags: bool = self.assembler.has_file_tags(current)
        if not has_tags:
            return (last_seen, saved_user_clip) if current == last_seen else (current, current)
        prev_seq: int = int(getattr(self.assembler, "processed_seq", 0))
        updated: int = self.assembler.process_text(current)
        if updated > 0:
            safe_restore: str = "" if self.assembler.has_file_tags(saved_user_clip) else saved_user_clip
            self._restore_clipboard_text(safe_restore)
            time.sleep(0.01)
            self._last_seq_num = self._get_win32_sequence_number()
            delta: int = max(1, int(getattr(self.assembler, "processed_seq", 0)) - prev_seq)
            recent_hdrs: List[str] = list(getattr(self.assembler, "processed_headers", []))[-delta:]
            summary: str = ", ".join(recent_hdrs) if recent_hdrs else f"{updated} bloc(s)"
            SyntaxChecker._safe_print(f"--> Bloc(s) traité(s) : {summary}\n")
            return safe_restore, safe_restore
        if current != last_seen:
            detail: str = getattr(self.assembler, "last_event", None) or "aucun bloc valide ou entrée ignorée"
            SyntaxChecker._safe_print(f"[REJET] Bloc presse-papiers non écrit : {detail}")
        return current, saved_user_clip
    def _poll_once(self, last_seen: str, saved_user_clip: str, empty_seq_seen: Optional[int]) -> tuple[str, str, Optional[int], float]:
        """Exécute un cycle de scrutation et retourne le nouvel état et le délai de pause."""
        self._pump_tk_events()
        seq_num: Optional[int] = self._get_win32_sequence_number()
        if seq_num is not None and seq_num == self._last_seq_num and empty_seq_seen is None:
            return last_seen, saved_user_clip, empty_seq_seen, self.config.poll_interval
        current: Optional[str] = self._get_clipboard_text()
        if current is None:
            return last_seen, saved_user_clip, seq_num, 0.05
        if current == "":
            if seq_num is not None and empty_seq_seen != seq_num:
                return last_seen, saved_user_clip, seq_num, 0.05
            return last_seen, saved_user_clip, None, self.config.poll_interval
        empty_seq_seen = None
        if seq_num is not None:
            self._last_seq_num = seq_num
        last_seen, saved_user_clip = self._handle_clipboard_text(current, last_seen, saved_user_clip)
        return last_seen, saved_user_clip, empty_seq_seen, self.config.poll_interval

    def _run_poll_step(self, last_seen: str, saved_user_clip: str, empty_seq_seen: Optional[int]) -> tuple[str, str, Optional[int], float]:
        """Exécute une itération protégée de scrutation avec repli sur erreur presse-papiers."""
        try:
            return self._poll_once(last_seen, saved_user_clip, empty_seq_seen)
        except Exception as exc:
            SyntaxChecker._safe_print(f"[AVERTISSEMENT] Erreur transitoire presse-papiers : {exc}")
            self._recreate_tk_root()
            return last_seen, saved_user_clip, empty_seq_seen, self.config.poll_interval

    def _poll_loop(self, initial_last_seen: str) -> None:
        """Exécute la boucle infinie de scrutation du presse-papiers jusqu'à interruption."""
        last_seen: str = initial_last_seen
        saved_user_clip: str = initial_last_seen if (initial_last_seen and not self.assembler.has_file_tags(initial_last_seen)) else ""
        empty_seq_seen: Optional[int] = None
        while True:
            if self._should_exit_with_browser():
                SyntaxChecker._safe_print(f"\nNavigateur ({self._browser_exe}) fermé : arrêt automatique de watch_clipboard.")
                break
            last_seen, saved_user_clip, empty_seq_seen, delay = self._run_poll_step(last_seen, saved_user_clip, empty_seq_seen)
            time.sleep(delay)

    def start(self) -> None:
        """Initialise le presse-papiers, nettoie tout bloc initial et lance la boucle."""
        os.makedirs(self.base_dir, exist_ok=True)
        os.makedirs(self.assembler.temp_dir, exist_ok=True)
        self._use_win32_clip = not self._should_use_tk_backend()
        if not self._use_win32_clip and self._root is None:
            self._recreate_tk_root()
        initial_text: str = self._get_clipboard_text() or ""
        last_seen: str = initial_text
        if initial_text and self.assembler.has_file_tags(initial_text) and self.config.clear_on_startup:
            if self._clear_clipboard_once():
                last_seen = ""
        self._last_seq_num = self._get_win32_sequence_number()
        self._started_at = self._last_browser_check = time.monotonic()
        self._browser_missing_streak = 0
        SyntaxChecker._safe_print(f"Écoute activée (dossier parent : '{os.path.abspath(self.base_dir)}')...")
        SyntaxChecker._safe_print(f"Cache miroir : '{os.path.abspath(self.assembler.temp_dir)}'")
        try:
            self._poll_loop(last_seen)
        except KeyboardInterrupt:
            SyntaxChecker._safe_print("\nArrêt de l'écoute.")
        finally:
            if self._root is not None:
                self._root.destroy()

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Surveillance continue du presse-papiers sans pic CPU.

"""Module watcher.py."""
import os
import time
from typing import Any, Optional
from clipboard_watcher.activity_log import GLOBAL_ACTIVITY_LOG
from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.browser_monitor import is_process_running
from clipboard_watcher.clipboard_backend import ClipboardBackend
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.syntax_checker import SyntaxChecker
from clipboard_watcher.watcher_browser_guard import (
    is_any_browser_running,
    resolve_browser_close_timeout,
    should_exit_with_browser,
)


class ClipboardWatcher:
    """Surveille le presse-papiers et restaure l'ancien texte."""

    STARTUP_GRACE_SECONDS: float = 15.0
    MAX_READ_ERRORS_BEFORE_RESET: int = 3
    IDLE_BACKOFF_AFTER_SEC: float = 4.0
    IDLE_MAX_INTERVAL_SEC: float = 1.0

    def __init__(
        self, base_dir: str, assembler: FileAssembler, config: WatcherConfig
    ) -> None:
        """Initialise la scrutation et la détection navigateur."""
        self.base_dir: str = base_dir
        self.assembler: FileAssembler = assembler
        self.config: WatcherConfig = config
        self._backend: ClipboardBackend = ClipboardBackend()
        self._last_seq_num: Optional[int] = None
        launched = os.environ.get("WATCH_CLIPBOARD_LAUNCHED_BY", "")
        self._launched_by: str = launched.strip().lower()
        exe_env = os.environ.get("WATCH_CLIPBOARD_BROWSER_EXE", "")
        self._browser_exe: str = exe_env.strip()
        self._started_at: float = time.monotonic()
        self._last_activity_at: float = self._started_at
        self._last_browser_check: float = self._started_at
        self._browser_missing_since: Optional[float] = None
        self._saw_browser_at_start: bool = False
    def _is_any_browser_running(self) -> bool:
        """Vérifie en un instantané si un navigateur tourne."""
        bound = ClipboardWatcher._is_process_running.__get__(
            self, ClipboardWatcher
        )
        return is_any_browser_running(self, bound)

    def _should_exit_with_browser(self) -> bool:
        """Arrête le démon si lancé par l'extension et fermé."""
        return should_exit_with_browser(self)

    @property
    def _root(self) -> Optional[Any]:
        """Expose la racine Tk active."""
        return self._backend.root

    @_root.setter
    def _root(self, value: Optional[Any]) -> None:
        """Met à jour la racine Tk active."""
        self._backend.root = value

    def _is_process_running(self, process_name: str) -> bool:
        """Délègue la vérification d'activité du navigateur."""
        return is_process_running(process_name)

    def _resolve_browser_close_timeout(self) -> float:
        """Retourne le délai d'arrêt après fermeture navigateur."""
        return resolve_browser_close_timeout(self.config)

    def _compute_poll_delay(self) -> float:
        """Calcule le délai de pause selon l'inactivité."""
        base_delay: float = max(0.001, float(self.config.poll_interval))
        idle_sec = time.monotonic() - self._last_activity_at
        if idle_sec >= self.IDLE_BACKOFF_AFTER_SEC:
            return max(base_delay, self.IDLE_MAX_INTERVAL_SEC)
        return base_delay

    def _get_win32_sequence_number(self) -> Optional[int]:
        """Délègue la lecture du compteur Win32 au backend."""
        return self._backend.get_win32_sequence_number()

    def _pump_tk_events(self) -> None:
        """Pompe Tk et appelle _recreate_tk_root sur erreur."""
        root = self._backend.root
        if root is None or not hasattr(root, "update_idletasks"):
            return
        try:
            root.update_idletasks()
        except Exception:
            self._recreate_tk_root()

    def _recreate_tk_root(self) -> None:
        """Délègue la recréation de la racine Tk au backend."""
        self._backend.recreate_tk_root()

    def _get_clipboard_text(self, retries: int = 3) -> Optional[str]:
        """Délègue la lecture du presse-papiers au backend."""
        return self._backend.read_text(retries=retries)

    def _clear_clipboard_once(self) -> bool:
        """Délègue le vidage du presse-papiers au backend."""
        return self._backend.clear_once()
    def _restore_clipboard_text(self, previous_text: str) -> None:
        """Restaure le contenu précédent dans le presse-papiers."""
        if not previous_text or self.assembler.has_file_tags(previous_text):
            self._clear_clipboard_once()
            return
        self._backend.write_text(previous_text)

    def _handle_clipboard_text(
        self, current: str, last_seen: str, saved_user_clip: str
    ) -> tuple[str, str]:
        """Traite un texte lu et met à jour l'état courant."""
        if not current:
            return last_seen, saved_user_clip
        if not self.assembler.has_file_tags(current):
            if current != last_seen:
                return current, current
            return last_seen, saved_user_clip
        self._last_activity_at = time.monotonic()
        prev_seq = int(getattr(self.assembler, "processed_seq", 0))
        try:
            updated = self.assembler.process_text(current)
        except (OSError, UnicodeDecodeError) as exc:
            err_msg = f"Erreur disque assemblage : {exc}"
            GLOBAL_ACTIVITY_LOG.record("ERR", err_msg)
            SyntaxChecker._safe_print(f"[ERREUR DISQUE] {err_msg}")
            return current, saved_user_clip
        if updated > 0:
            has_tags = self.assembler.has_file_tags(saved_user_clip)
            safe_clip = "" if has_tags else saved_user_clip
            self._restore_clipboard_text(safe_clip)
            time.sleep(0.01)
            self._last_seq_num = self._get_win32_sequence_number()
            cur_seq = int(getattr(self.assembler, "processed_seq", 0))
            delta = max(1, cur_seq - prev_seq)
            hdrs = list(getattr(self.assembler, "processed_headers", []))
            summary = ", ".join(hdrs[-delta:]) or "bloc(s)"
            SyntaxChecker._safe_print(f"--> Bloc(s) : {summary}\n")
            return safe_clip, safe_clip
        return current, saved_user_clip

    def _poll_once(
        self, last_seen: str, saved_user_clip: str, empty_seq_seen: Optional[int]
    ) -> tuple[str, str, Optional[int], float]:
        """Exécute un cycle de scrutation du presse-papiers."""
        self._pump_tk_events()
        seq_num = self._get_win32_sequence_number()
        if (
            seq_num is not None
            and seq_num == self._last_seq_num
            and empty_seq_seen is None
        ):
            return last_seen, saved_user_clip, None, self._compute_poll_delay()
        current = self._get_clipboard_text(retries=4)
        if current is None:
            if seq_num is not None and empty_seq_seen == seq_num:
                self._last_seq_num = seq_num
                return (
                    last_seen,
                    saved_user_clip,
                    None,
                    self._compute_poll_delay(),
                )
            return last_seen, saved_user_clip, seq_num, 0.08
        if current == "":
            if seq_num is not None and empty_seq_seen != seq_num:
                return last_seen, saved_user_clip, seq_num, 0.05
            if seq_num is not None:
                self._last_seq_num = seq_num
            return last_seen, saved_user_clip, None, self._compute_poll_delay()
        last_seen, saved_user_clip = self._handle_clipboard_text(
            current, last_seen, saved_user_clip
        )
        if seq_num is not None:
            self._last_seq_num = self._get_win32_sequence_number() or seq_num
        return last_seen, saved_user_clip, None, self._compute_poll_delay()

    def _run_poll_step(
        self, last_seen: str, saved_user_clip: str, empty_seq_seen: Optional[int]
    ) -> tuple[str, str, Optional[int], float]:
        """Exécute une itération protégée de scrutation."""
        try:
            return self._poll_once(last_seen, saved_user_clip, empty_seq_seen)
        except Exception as exc:
            SyntaxChecker._safe_print(f"[AVERTISSEMENT] Presse-papiers : {exc}")
            self._recreate_tk_root()
            return (
                last_seen,
                saved_user_clip,
                empty_seq_seen,
                self._compute_poll_delay(),
            )

    def _poll_loop(self, initial_last_seen: str) -> None:
        """Exécute la boucle infinie de scrutation jusqu'à arrêt."""
        last_seen = initial_last_seen
        has_initial_tags = bool(
            initial_last_seen and self.assembler.has_file_tags(initial_last_seen)
        )
        saved_user_clip = "" if has_initial_tags else initial_last_seen
        empty_seq_seen: Optional[int] = None
        while not self._should_exit_with_browser():
            last_seen, saved_user_clip, empty_seq_seen, delay = (
                self._run_poll_step(last_seen, saved_user_clip, empty_seq_seen)
            )
            time.sleep(delay)

    def start(self) -> None:
        """Initialise le presse-papiers et lance la boucle."""
        try:
            os.makedirs(self.base_dir, exist_ok=True)
            os.makedirs(self.assembler.temp_dir, exist_ok=True)
        except OSError as exc:
            err_msg = f"Répertoire cible inaccessible ({self.base_dir}) : {exc}"
            GLOBAL_ACTIVITY_LOG.record("ERR", err_msg)
            SyntaxChecker._safe_print(f"[ERREUR] {err_msg}")
            return
        self._backend.init_backend()
        initial_text = self._get_clipboard_text() or ""
        last_seen = initial_text
        if (
            initial_text
            and self.assembler.has_file_tags(initial_text)
            and self.config.clear_on_startup
            and self._clear_clipboard_once()
        ):
            last_seen = ""
        self._last_seq_num = self._get_win32_sequence_number()
        now = time.monotonic()
        self._started_at = now
        self._last_activity_at = now
        self._last_browser_check = now
        self._browser_missing_since = None
        self._saw_browser_at_start = self._is_any_browser_running()
        target_abs = os.path.abspath(self.base_dir)
        SyntaxChecker._safe_print(f"Écoute activée ('{target_abs}')...")
        try:
            self._poll_loop(last_seen)
        except KeyboardInterrupt:
            SyntaxChecker._safe_print("\nArrêt de l'écoute.")
        finally:
            if self._backend.root is not None:
                self._backend.root.destroy()

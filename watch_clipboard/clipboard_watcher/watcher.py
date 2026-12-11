# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Surveillance continue du presse-papiers système sans verrouillage ni pic CPU.

"""Module watcher.py."""
import os
import time
from typing import Any, List, Optional
from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.browser_monitor import is_process_running
from clipboard_watcher.clipboard_backend import ClipboardBackend
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.syntax_checker import SyntaxChecker
from clipboard_watcher.win32_clipboard import (
    read_win32_clipboard_text,
    write_win32_clipboard_text,
)
from clipboard_watcher.win32_process_helper import KNOWN_BROWSERS


class ClipboardWatcher:
    """Surveille le presse-papiers, assemble et restaure l'ancien contenu."""

    STARTUP_GRACE_SECONDS: float = 15.0
    MAX_READ_ERRORS_BEFORE_RESET: int = 3
    IDLE_BACKOFF_AFTER_SEC: float = 5.0
    IDLE_MAX_INTERVAL_SEC: float = 0.5

    def __init__(
        self, base_dir: str, assembler: FileAssembler, config: WatcherConfig
    ) -> None:
        """Initialise l'état de scrutation et la détection du navigateur."""
        self.base_dir: str = base_dir
        self.assembler: FileAssembler = assembler
        self.config: WatcherConfig = config
        self._backend: ClipboardBackend = ClipboardBackend()
        self._last_seq_num: Optional[int] = None
        self._launched_by: str = os.environ.get("WATCH_CLIPBOARD_LAUNCHED_BY", "").strip().lower()
        self._browser_exe: str = os.environ.get("WATCH_CLIPBOARD_BROWSER_EXE", "").strip()
        self._started_at: float = time.monotonic()
        self._last_activity_at: float = self._started_at
        self._last_browser_check: float = self._started_at
        self._browser_missing_since: Optional[float] = None
        self._saw_browser_at_start: bool = False

    def _is_any_browser_running(self) -> bool:
        """Indique si le navigateur parent ou un navigateur connu est actif."""
        if self._browser_exe and self._is_process_running(self._browser_exe):
            return True
        if os.name == "nt":
            return any(self._is_process_running(exe) for exe in KNOWN_BROWSERS)
        return False

    def _should_exit_with_browser(self) -> bool:
        """Arrête le démon uniquement s'il a été lancé par l'extension et qu'un navigateur suivi ferme."""
        if os.environ.get("WATCH_CLIPBOARD_AUTO_EXIT") == "0":
            return False
        if not self.config.auto_exit_on_browser_close or self._launched_by != "extension":
            return False
        if not self._browser_exe and not self._saw_browser_at_start:
            return False
        timeout_sec: float = self._resolve_browser_close_timeout()
        if timeout_sec <= 0.0:
            return False
        now: float = time.monotonic()
        if now - self._started_at < self.STARTUP_GRACE_SECONDS or now - self._last_browser_check < 3.0:
            return False
        self._last_browser_check = now
        if self._is_any_browser_running():
            self._saw_browser_at_start = True
            self._browser_missing_since = None
            return False
        if self._browser_missing_since is None:
            self._browser_missing_since = now
            return False
        return (now - self._browser_missing_since) >= timeout_sec
    @property
    def _root(self) -> Optional[Any]:
        """Expose la racine Tk active pour compatibilité des tests."""
        return self._backend.root

    @_root.setter
    def _root(self, value: Optional[Any]) -> None:
        """Met à jour la racine Tk active pour compatibilité des tests."""
        self._backend.root = value

    def _is_process_running(self, process_name: str) -> bool:
        """Délègue la vérification d'activité du processus navigateur."""
        return is_process_running(process_name)

    def _resolve_browser_close_timeout(self) -> float:
        """Retourne le délai d'arrêt (en secondes) après fermeture du navigateur."""
        raw_env: str = os.environ.get("WATCH_CLIPBOARD_BROWSER_CLOSE_TIMEOUT", "").strip()
        if raw_env:
            try:
                return max(0.0, float(raw_env))
            except ValueError:
                pass
        return max(0.0, float(getattr(self.config, "browser_close_timeout_sec", 60.0)))

    def _compute_poll_delay(self) -> float:
        """Calcule le délai de pause adaptatif selon l'inactivité récente."""
        base_delay: float = max(0.001, float(self.config.poll_interval))
        if time.monotonic() - self._last_activity_at >= self.IDLE_BACKOFF_AFTER_SEC:
            return max(base_delay, self.IDLE_MAX_INTERVAL_SEC)
        return base_delay

    def _get_win32_sequence_number(self) -> Optional[int]:
        """Délègue la lecture du compteur de séquence Win32 au backend."""
        return self._backend.get_win32_sequence_number()

    def _pump_tk_events(self) -> None:
        """Délègue le pompage d'événements Tk au backend."""
        self._backend.pump_tk_events()

    def _recreate_tk_root(self) -> None:
        """Délègue la recréation de la racine Tk au backend."""
        self._backend.recreate_tk_root()

    def _get_clipboard_text(self, retries: int = 3) -> Optional[str]:
        """Lit le texte du presse-papiers (Win32 natif ou Tk en repli)."""
        if self._backend.root is None and self._backend.use_win32:
            res: Optional[str] = read_win32_clipboard_text(retries=retries)
            if res is None and not self._backend.lock_warned:
                self._backend.lock_warned = True
                SyntaxChecker._safe_print("[CLIPBOARD] Presse-papiers verrouillé (nouvelle tentative)...")
            elif res is not None and self._backend.lock_warned:
                self._backend.lock_warned = False
            return res
        return self._backend.read_tk_text(retries=retries)

    def _clear_clipboard_once(self) -> bool:
        """Vide le presse-papiers pour purger tout bloc déjà traité."""
        if self._backend.use_win32:
            ok: bool = write_win32_clipboard_text("")
            if not ok:
                SyntaxChecker._safe_print("[CLIPBOARD] Impossible de vider le presse-papiers (verrouillé).")
            return ok
        if self._backend.root is not None:
            try:
                self._backend.root.clipboard_clear()
                self._backend.root.update()
                return True
            except Exception:
                self._recreate_tk_root()
        return False

    def _restore_clipboard_text(self, previous_text: str) -> None:
        """Restaure le contenu précédent dans le presse-papiers."""
        if not previous_text or self.assembler.has_file_tags(previous_text):
            self._clear_clipboard_once()
            return
        if self._backend.use_win32 and write_win32_clipboard_text(previous_text):
            return
        if self._backend.root is not None:
            try:
                self._backend.root.clipboard_clear()
                self._backend.root.clipboard_append(previous_text)
                self._backend.root.update()
            except Exception:
                self._recreate_tk_root()

    def _handle_clipboard_text(self, current: str, last_seen: str, saved_user_clip: str) -> tuple[str, str]:
        """Traite un nouveau texte lu dans le presse-papiers et met à jour l'état."""
        if not current:
            return last_seen, saved_user_clip
        if not self.assembler.has_file_tags(current):
            return (last_seen, saved_user_clip) if current == last_seen else (current, current)
        prev_seq: int = int(getattr(self.assembler, "processed_seq", 0))
        if self.assembler.process_text(current) > 0:
            safe_restore: str = "" if self.assembler.has_file_tags(saved_user_clip) else saved_user_clip
            self._restore_clipboard_text(safe_restore)
            time.sleep(0.01)
            self._last_seq_num = self._get_win32_sequence_number()
            delta: int = max(1, int(getattr(self.assembler, "processed_seq", 0)) - prev_seq)
            recent_hdrs: List[str] = list(getattr(self.assembler, "processed_headers", []))[-delta:]
            SyntaxChecker._safe_print(f"--> Bloc(s) traité(s) : {', '.join(recent_hdrs) or 'bloc(s)'}\n")
            return safe_restore, safe_restore
        if current != last_seen:
            detail: str = getattr(self.assembler, "last_event", None) or "aucun bloc valide ou entrée ignorée"
            SyntaxChecker._safe_print(f"[REJET] Bloc presse-papiers non écrit : {detail}")
        return current, saved_user_clip

    def _poll_once(self, last_seen: str, saved_user_clip: str, empty_seq_seen: Optional[int]) -> tuple[str, str, Optional[int], float]:
        """Exécute un cycle de scrutation avec backoff anti-boucle sur verrou presse-papiers."""
        self._pump_tk_events()
        seq_num: Optional[int] = self._get_win32_sequence_number()
        if seq_num is not None and seq_num == self._last_seq_num and empty_seq_seen is None:
            return last_seen, saved_user_clip, None, self._compute_poll_delay()
        current: Optional[str] = self._get_clipboard_text(retries=4)
        if current is None:
            if seq_num is not None and empty_seq_seen == seq_num:
                self._last_seq_num = seq_num
                return last_seen, saved_user_clip, None, self._compute_poll_delay()
            return last_seen, saved_user_clip, seq_num, 0.08
        if current == "":
            if seq_num is not None and empty_seq_seen != seq_num:
                return last_seen, saved_user_clip, seq_num, 0.05
            if seq_num is not None:
                self._last_seq_num = seq_num
            return last_seen, saved_user_clip, None, self._compute_poll_delay()
        self._last_activity_at = time.monotonic()
        last_seen, saved_user_clip = self._handle_clipboard_text(current, last_seen, saved_user_clip)
        if seq_num is not None:
            self._last_seq_num = self._get_win32_sequence_number() or seq_num
        return last_seen, saved_user_clip, None, self._compute_poll_delay()

    def _run_poll_step(self, last_seen: str, saved_user_clip: str, empty_seq_seen: Optional[int]) -> tuple[str, str, Optional[int], float]:
        """Exécute une itération protégée avec repli sur erreur presse-papiers."""
        try:
            return self._poll_once(last_seen, saved_user_clip, empty_seq_seen)
        except Exception as exc:
            SyntaxChecker._safe_print(f"[AVERTISSEMENT] Erreur transitoire presse-papiers : {exc}")
            self._recreate_tk_root()
            return last_seen, saved_user_clip, empty_seq_seen, self._compute_poll_delay()

    def _poll_loop(self, initial_last_seen: str) -> None:
        """Exécute la boucle infinie de scrutation du presse-papiers jusqu'à arrêt."""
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
        self._backend.init_backend()
        initial_text: str = self._get_clipboard_text() or ""
        last_seen: str = initial_text
        if initial_text and self.assembler.has_file_tags(initial_text) and self.config.clear_on_startup:
            if self._clear_clipboard_once():
                last_seen = ""
        self._last_seq_num = self._get_win32_sequence_number()
        self._started_at = self._last_activity_at = self._last_browser_check = time.monotonic()
        self._browser_missing_since = None
        self._saw_browser_at_start = self._is_any_browser_running()
        SyntaxChecker._safe_print(f"Écoute activée (dossier parent : '{os.path.abspath(self.base_dir)}')...")
        SyntaxChecker._safe_print(f"Cache miroir : '{os.path.abspath(self.assembler.temp_dir)}'")
        try:
            self._poll_loop(last_seen)
        except KeyboardInterrupt:
            SyntaxChecker._safe_print("\nArrêt de l'écoute.")
        finally:
            if self._backend.root is not None:
                self._backend.root.destroy()

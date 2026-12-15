# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Surveillance navigateur et traitement du texte presse-papiers.

"""Module watcher_browser_guard.py."""
import os
import time
from typing import Any
from clipboard_watcher.activity_log import GLOBAL_ACTIVITY_LOG
from clipboard_watcher.browser_monitor import any_process_running
from clipboard_watcher.syntax_checker import SyntaxChecker
from clipboard_watcher.win32_process_helper import KNOWN_BROWSERS

MAX_CLIPBOARD_CHARS: int = 10 * 1024 * 1024


def is_any_browser_running(watcher: Any, bound_default: Any) -> bool:
    """Vérifie en un instantané si un navigateur tourne."""
    if getattr(watcher, "_is_process_running", None) is not bound_default:
        if watcher._browser_exe and watcher._is_process_running(
            watcher._browser_exe
        ):
            return True
        return os.name == "nt" and any(
            watcher._is_process_running(e) for e in KNOWN_BROWSERS
        )
    if watcher._browser_exe:
        if any_process_running((watcher._browser_exe,)):
            return True
    if os.name == "nt":
        return any_process_running(KNOWN_BROWSERS)
    return False


def resolve_browser_close_timeout(config: Any) -> float:
    """Retourne le délai d'arrêt après fermeture navigateur."""
    env_raw = os.environ.get("WATCH_CLIPBOARD_BROWSER_CLOSE_TIMEOUT")
    if env_raw is not None and env_raw.strip() != "":
        try:
            return max(0.0, float(env_raw.strip()))
        except ValueError:
            pass
    return max(0.0, float(getattr(config, "browser_close_timeout_sec", 60.0)))


def should_exit_with_browser(watcher: Any) -> bool:
    """Arrête le démon si lancé par l'extension et fermé."""
    if os.environ.get("WATCH_CLIPBOARD_AUTO_EXIT") == "0":
        return False
    if watcher._launched_by != "extension":
        return False
    if not getattr(watcher.config, "auto_exit_on_browser_close", True):
        return False
    timeout_sec = watcher._resolve_browser_close_timeout()
    if timeout_sec <= 0.0:
        return False
    now = time.monotonic()
    if (now - watcher._started_at) < watcher.STARTUP_GRACE_SECONDS:
        return False
    if (now - watcher._last_browser_check) < 2.0:
        return False
    watcher._last_browser_check = now
    if watcher._is_any_browser_running():
        watcher._saw_browser_at_start = True
        watcher._browser_missing_since = None
        return False
    if not watcher._saw_browser_at_start and not watcher._browser_exe:
        return False
    if watcher._browser_missing_since is None:
        watcher._browser_missing_since = now
        return False
    return (now - watcher._browser_missing_since) >= timeout_sec


def process_clipboard_snapshot(
    watcher: Any, current: str, last_seen: str, saved_user_clip: str
) -> tuple[str, str]:
    """Traite un texte presse-papiers et met à jour l'état courant."""
    if not current:
        return last_seen, saved_user_clip
    if len(current) > MAX_CLIPBOARD_CHARS:
        if current != last_seen:
            size_mb: float = len(current) / (1024 * 1024)
            err_msg = (
                f"Presse-papiers ignoré : taille excessive "
                f"({size_mb:.1f} Mo > 10 Mo)"
            )
            GLOBAL_ACTIVITY_LOG.record("ERR", err_msg)
            SyntaxChecker._safe_print(f"[ERREUR] {err_msg}")
        return current, saved_user_clip
    if not watcher.assembler.has_file_tags(current):
        if current != last_seen:
            return current, current
        return last_seen, saved_user_clip
    watcher._last_activity_at = time.monotonic()
    prev_seq = int(getattr(watcher.assembler, "processed_seq", 0))
    try:
        updated = watcher.assembler.process_text(current)
    except Exception as exc:
        err_msg = f"Erreur assemblage presse-papiers : {exc}"
        GLOBAL_ACTIVITY_LOG.record("ERR", err_msg)
        SyntaxChecker._safe_print(f"[ERREUR DISQUE] {err_msg}")
        return current, saved_user_clip
    if updated > 0:
        has_tags = watcher.assembler.has_file_tags(saved_user_clip)
        safe_clip = "" if has_tags else saved_user_clip
        watcher._restore_clipboard_text(safe_clip)
        time.sleep(0.01)
        watcher._last_seq_num = watcher._get_win32_sequence_number()
        cur_seq = int(getattr(watcher.assembler, "processed_seq", 0))
        delta = max(1, cur_seq - prev_seq)
        hdrs = list(getattr(watcher.assembler, "processed_headers", []))
        summary = ", ".join(hdrs[-delta:]) or "bloc(s)"
        SyntaxChecker._safe_print(f"--> Bloc(s) : {summary}\n")
        return safe_clip, safe_clip
    if current != last_seen:
        last_ev = str(getattr(watcher.assembler, "last_event", "") or "")
        detail = last_ev or "aucun bloc valide extrait"
        GLOBAL_ACTIVITY_LOG.record("ERR", f"Presse-papiers ignoré : {detail}")
    return current, saved_user_clip

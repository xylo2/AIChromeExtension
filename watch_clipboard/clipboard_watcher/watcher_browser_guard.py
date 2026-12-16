# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Extinction sur inactivité et traitement du texte presse-papiers.

"""Module watcher_browser_guard.py."""
import os
import time
from typing import Any
from clipboard_watcher.activity_log import GLOBAL_ACTIVITY_LOG
from clipboard_watcher.syntax_checker import SyntaxChecker

MAX_CLIPBOARD_CHARS: int = 10 * 1024 * 1024


def resolve_idle_shutdown_timeout(config: Any) -> float:
    """Retourne le délai d'extinction sur inactivité en secondes."""
    env_raw = os.environ.get("WATCH_CLIPBOARD_IDLE_SHUTDOWN_SEC")
    if env_raw is not None and env_raw.strip() != "":
        try:
            return max(0.0, float(env_raw.strip()))
        except ValueError:
            pass
    return max(0.0, float(getattr(config, "idle_shutdown_sec", 1800.0)))


def should_exit_on_inactivity(watcher: Any) -> bool:
    """Arrête le démon après idle_shutdown_sec sans activité."""
    if os.environ.get("WATCH_CLIPBOARD_AUTO_EXIT") == "0":
        return False
    timeout_sec = resolve_idle_shutdown_timeout(watcher.config)
    if timeout_sec <= 0.0:
        return False
    now = time.monotonic()
    last_clip = float(getattr(watcher, "_last_activity_at", watcher._started_at))
    srv = getattr(watcher, "_status_server", None)
    last_http = float(getattr(srv, "last_activity_at", 0.0)) if srv else 0.0
    last_any = max(last_clip, last_http, float(watcher._started_at))
    return (now - last_any) >= timeout_sec


def should_exit_with_browser(watcher: Any) -> bool:
    """Délègue à should_exit_on_inactivity (compatibilité ascendante)."""
    return should_exit_on_inactivity(watcher)
def process_clipboard_snapshot(
    watcher: Any, current: str, last_seen: str, saved_user_clip: str
) -> tuple[str, str]:
    """Traite un texte presse-papiers et met à jour l'état courant."""
    if not current:
        return last_seen, saved_user_clip
    if current != last_seen:
        watcher._last_activity_at = time.monotonic()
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

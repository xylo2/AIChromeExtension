# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Détection de l'activité navigateur et délai d'arrêt automatique."""

import os
import time
from typing import Any
from clipboard_watcher.browser_monitor import any_process_running
from clipboard_watcher.win32_process_helper import KNOWN_BROWSERS


def is_any_browser_running(watcher: Any, bound_default: Any) -> bool:
    """Vérifie en un instantané si un navigateur tourne."""
    if getattr(watcher, "_is_process_running", None) != bound_default:
        if watcher._browser_exe and watcher._is_process_running(
            watcher._browser_exe
        ):
            return True
        if os.name == "nt":
            for exe_name in KNOWN_BROWSERS:
                if watcher._is_process_running(exe_name):
                    return True
        return False
    targets = [watcher._browser_exe] if watcher._browser_exe else []
    if os.name == "nt":
        targets.extend(KNOWN_BROWSERS)
    return any_process_running(targets) if targets else False


def resolve_browser_close_timeout(config: Any) -> float:
    """Retourne le délai d'arrêt après fermeture navigateur."""
    raw_env = os.environ.get(
        "WATCH_CLIPBOARD_BROWSER_CLOSE_TIMEOUT", ""
    ).strip()
    if raw_env:
        try:
            return max(0.0, float(raw_env))
        except ValueError:
            pass
    fallback = getattr(config, "browser_close_timeout_sec", 60.0)
    return max(0.0, float(fallback))


def should_exit_with_browser(watcher: Any) -> bool:
    """Arrête le démon si lancé par l'extension et fermé."""
    if os.environ.get("WATCH_CLIPBOARD_AUTO_EXIT") == "0":
        return False
    if (
        not watcher.config.auto_exit_on_browser_close
        or watcher._launched_by != "extension"
    ):
        return False
    if not watcher._browser_exe and not watcher._saw_browser_at_start:
        return False
    timeout_sec: float = resolve_browser_close_timeout(watcher.config)
    now: float = time.monotonic()
    if (
        timeout_sec <= 0.0
        or now - watcher._started_at < watcher.STARTUP_GRACE_SECONDS
        or now - watcher._last_browser_check < 5.0
    ):
        return False
    watcher._last_browser_check = now
    if watcher._is_any_browser_running():
        watcher._saw_browser_at_start = True
        watcher._browser_missing_since = None
        return False
    if watcher._browser_missing_since is None:
        watcher._browser_missing_since = now
        return False
    return (now - watcher._browser_missing_since) >= timeout_sec

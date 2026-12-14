# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Verrou d'instance unique OS et journalisation des erreurs critiques du démon."""

from datetime import datetime
import os
import sys
import threading
import traceback
from typing import Any, Optional

MAX_STDERR_LOG_BYTES: int = 512 * 1024


def rotate_log_if_oversized(
    log_path: str, max_bytes: int = MAX_STDERR_LOG_BYTES
) -> None:
    """Pivote le fichier de log vers .1.log s'il dépasse max_bytes."""
    try:
        if os.path.isfile(log_path) and os.path.getsize(log_path) > max_bytes:
            backup_path: str = f"{log_path}.1"
            if os.path.isfile(backup_path):
                os.remove(backup_path)
            os.replace(log_path, backup_path)
    except OSError:
        pass


def append_daemon_error(log_path: str, category: str, detail: str) -> None:
    """Écrit une entrée horodatée d'erreur technique dans watch_clipboard_stderr.log."""
    clean_detail: str = str(detail or "").strip()
    if not clean_detail:
        return
    try:
        os.makedirs(os.path.dirname(log_path), exist_ok=True)
        rotate_log_if_oversized(log_path)
        ts: str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        with open(log_path, "a", encoding="utf-8") as f_log:
            f_log.write(f"\n[{ts}] [{category}] PID={os.getpid()} : {clean_detail}\n")
    except OSError:
        pass


def install_exception_hooks(log_path: str) -> None:
    """Installe sys.excepthook et threading.excepthook pour tracer tout crash."""
    orig_sys_hook = sys.excepthook

    def _on_sys_exc(exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        """Journalise les exceptions non capturées du thread principal."""
        if exc_type is not KeyboardInterrupt:
            tb_txt: str = "".join(
                traceback.format_exception(exc_type, exc_val, exc_tb)
            )
            append_daemon_error(log_path, "UNCAUGHT_EXCEPTION", tb_txt)
        orig_sys_hook(exc_type, exc_val, exc_tb)

    sys.excepthook = _on_sys_exc
    if hasattr(threading, "excepthook"):
        orig_th_hook = threading.excepthook

        def _on_thread_exc(args: Any) -> None:
            """Journalise les exceptions non capturées des threads secondaires."""
            tb_txt: str = "".join(
                traceback.format_exception(
                    args.exc_type, args.exc_value, args.exc_traceback
                )
            )
            append_daemon_error(log_path, "THREAD_EXCEPTION", tb_txt)
            orig_th_hook(args)

        threading.excepthook = _on_thread_exc
class InstanceLock:
    """Verrou exclusif OS empêchant deux instances du démon sur le même port."""

    def __init__(self, lock_path: str) -> None:
        """Initialise le chemin du fichier de verrouillage exclusif."""
        self.lock_path: str = lock_path
        self._handle: Optional[Any] = None

    def acquire(self) -> bool:
        """Tente d'acquérir le verrou exclusif non bloquant ; False si occupé."""
        if self._handle is not None:
            return True
        try:
            os.makedirs(os.path.dirname(self.lock_path), exist_ok=True)
            fh = open(self.lock_path, "a+", encoding="utf-8")
            fh.seek(0)
            if os.name == "nt":
                import msvcrt  # type: ignore[import-not-found]

                msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl  # type: ignore[import-not-found]

                fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            fh.seek(0)
            fh.truncate()
            fh.write(f"{os.getpid()}\n")
            fh.flush()
            self._handle = fh
            return True
        except OSError:
            try:
                fh.close()  # type: ignore[possibly-undefined]
            except Exception:
                pass
            return False

    def release(self) -> None:
        """Libère proprement le verrou exclusif OS."""
        fh = self._handle
        self._handle = None
        if fh is None:
            return
        try:
            fh.seek(0)
            if os.name == "nt":
                import msvcrt  # type: ignore[import-not-found]

                msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl  # type: ignore[import-not-found]

                fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
        except OSError:
            pass
        finally:
            try:
                fh.close()
            except OSError:
                pass


def is_instance_locked(lock_path: str) -> bool:
    """Vérifie sans bloquer si un démon détient déjà le verrou sur lock_path."""
    if not os.path.isfile(lock_path):
        return False
    probe = InstanceLock(lock_path)
    if probe.acquire():
        probe.release()
        return False
    return True

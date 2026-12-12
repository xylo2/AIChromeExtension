# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Lancement détaché, jeton de session et logs stderr pour native_host.

"""Module native_host_process.py."""
from datetime import datetime
import os
import shlex
import subprocess
import time
from typing import Any, Dict, List, Optional
from clipboard_watcher.daemon_guard import rotate_log_if_oversized
from clipboard_watcher.win32_process_helper import (
    is_bare_windowsapps_alias,
    resolve_python_executable,
)


def resolve_native_work_dir(script_path: str) -> str:
    """Déduit la racine de travail (workspace parent)."""
    script_dir: str = os.path.dirname(script_path)
    repo_dir: str = os.path.dirname(script_dir)
    if os.path.basename(repo_dir).lower() == "tools":
        return os.path.dirname(repo_dir)
    return repo_dir


def save_session_token(token_cache_path: str, api_token: str) -> None:
    """Enregistre le jeton HTTP dans session_token.txt."""
    clean: str = api_token.strip()
    os.makedirs(os.path.dirname(token_cache_path), exist_ok=True)
    if clean:
        with open(
            token_cache_path, "w", encoding="utf-8", newline="\n"
        ) as f_tok:
            f_tok.write(clean + "\n")
    elif os.path.isfile(token_cache_path):
        os.remove(token_cache_path)


def load_session_token(token_cache_path: str) -> str:
    """Relit le jeton de session HTTP enregistré sur disque."""
    try:
        if os.path.isfile(token_cache_path):
            with open(token_cache_path, "r", encoding="utf-8") as f_tok:
                return f_tok.read().strip()
    except OSError:
        pass
    return ""
def open_stderr_log(
    stderr_log_path: str,
    work_dir: str,
    cmd: Optional[List[str]] = None,
) -> Any:
    """Ouvre le journal stderr avec rotation auto (>512 Ko)."""
    try:
        os.makedirs(os.path.dirname(stderr_log_path), exist_ok=True)
        rotate_log_if_oversized(stderr_log_path)
        stream = open(stderr_log_path, "a", encoding="utf-8")
        if cmd:
            ts: str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            stream.write(
                f"\n[{ts}] START cwd={work_dir} cmd={' '.join(cmd)}\n"
            )
            stream.flush()
        return stream
    except OSError:
        return subprocess.DEVNULL


def read_recent_stderr(
    stderr_log_path: str, max_chars: int = 900
) -> str:
    """Lit les dernières lignes de watch_clipboard_stderr.log."""
    try:
        if not os.path.isfile(stderr_log_path):
            return ""
        with open(
            stderr_log_path, "r", encoding="utf-8", errors="replace"
        ) as f_err:
            lines: List[str] = [
                ln.strip() for ln in f_err.read().splitlines() if ln.strip()
            ]
        relevant: List[str] = [
            ln
            for ln in lines[-8:]
            if not ln.startswith("[") or "EXIT" in ln or "ERROR" in ln
        ]
        return " | ".join(relevant)[-max_chars:]
    except OSError:
        return ""
def build_watcher_command(
    script_path: str,
    py_exe: Optional[str] = None,
    target_dir: str = ".",
    extra_args: str = "",
) -> List[str]:
    """Construit la ligne de commande de watch_clipboard.py."""
    resolved_py: str = py_exe or resolve_python_executable(
        project_dir=os.path.dirname(script_path)
    )
    raw_target: str = target_dir.strip().rstrip("\\/") or "."
    if is_bare_windowsapps_alias(resolved_py):
        cmd: List[str] = ["python", "-u", script_path, raw_target]
    else:
        cmd = [resolved_py, "-u", script_path, raw_target]
    if extra_args:
        cmd.extend(shlex.split(extra_args, posix=(os.name != "nt")))
    return cmd


def spawn_detached_watcher(
    cmd: List[str],
    work_dir: str,
    env: Dict[str, str],
    stderr_log_path: str,
) -> Dict[str, Any]:
    """Lance le processus détaché et contrôle son démarrage."""
    kw: Dict[str, Any] = {
        "cwd": work_dir,
        "env": env,
        "stdin": subprocess.DEVNULL,
        "stdout": subprocess.DEVNULL,
    }
    if os.name == "nt":
        no_win = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
        new_grp = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200)
        kw["creationflags"] = no_win | new_grp
    else:
        kw["start_new_session"] = True
    err_stream = open_stderr_log(stderr_log_path, work_dir, cmd)
    try:
        proc = subprocess.Popen(cmd, stderr=err_stream, **kw)
        exit_code = None
        poll_fn = getattr(proc, "poll", None)
        if callable(poll_fn):
            time.sleep(0.25)
            exit_code = poll_fn()
    finally:
        if err_stream is not subprocess.DEVNULL:
            err_stream.close()
    if exit_code is not None and exit_code != 0:
        stderr_txt: str = read_recent_stderr(stderr_log_path)
        fallback: str = (
            f"watch_clipboard arrêté immédiatement (code {exit_code})"
        )
        err_msg: str = stderr_txt or fallback
        return {
            "ok": False,
            "error": err_msg,
            "stderr": stderr_txt,
            "work_dir": work_dir,
        }
    return {"ok": True, "pid": proc.pid, "work_dir": work_dir}

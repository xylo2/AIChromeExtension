# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Lecture/écriture stdio et démarrage détaché pour NativeMessagingHost."""

import json
import os
import struct
import sys
from typing import Any, Dict, List, Optional
from clipboard_watcher.native_host_process import spawn_detached_watcher

def _ensure_binary_stdio() -> None:
    """Force le mode binaire sur stdin/stdout sous Windows (Native Messaging)."""
    if sys.platform != "win32":
        return
    try:
        import msvcrt

        for stream in (sys.stdin, sys.stdout):
            if hasattr(stream, "fileno"):
                msvcrt.setmode(stream.fileno(), os.O_BINARY)
    except Exception:
        pass

def read_native_message() -> Optional[Dict[str, Any]]:
    """Lit un message JSON préfixé par uint32 sur sys.stdin.buffer."""
    _ensure_binary_stdio()
    try:
        raw_len: bytes = sys.stdin.buffer.read(4)
    except OSError:
        return None
    if len(raw_len) < 4:
        return None
    msg_len: int = struct.unpack("@I", raw_len)[0]
    if msg_len == 0 or msg_len > 10 * 1024 * 1024:
        return None
    try:
        raw_body: bytes = sys.stdin.buffer.read(msg_len)
    except OSError:
        return None
    if len(raw_body) < msg_len:
        return None
    parsed = json.loads(raw_body.decode("utf-8"))
    return parsed if isinstance(parsed, dict) else None

def send_native_message(payload: Dict[str, Any]) -> None:
    """Écrit une réponse JSON préfixée par uint32 sur sys.stdout.buffer."""
    _ensure_binary_stdio()
    encoded: bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("@I", len(encoded)))
    sys.stdout.buffer.write(encoded)
    sys.stdout.buffer.flush()

def start_watcher_from_message(
    host: Any, message: Dict[str, Any]
) -> Dict[str, Any]:
    """Démarre watch_clipboard.py en processus détaché depuis un message."""
    if not os.path.isfile(host.script_path):
        return {"ok": False, "error": f"Script introuvable : {host.script_path}"}
    if host._is_healthy_instance_running() and not message.get("force_restart"):
        return {
            "ok": True,
            "already_running": True,
            "api_token": host._load_session_token(),
            "work_dir": host.work_dir,
        }
    if os.environ.get("WATCH_CLIPBOARD_SKIP_STOP") != "1":
        host._stop_existing_instance()
    target_dir: str = str(message.get("target_dir", ".")).strip() or "."
    api_token: str = str(message.get("api_token", "")).strip()
    allowed_origin: str = str(message.get("allowed_origin", "")).strip()
    host._save_session_token(api_token)
    cmd: List[str] = host._build_command(
        target_dir=target_dir,
        extra_args=str(message.get("extra_args", "")).strip(),
    )
    env: Dict[str, str] = {
        **os.environ,
        "PYTHONUTF8": "1",
        "PYTHONIOENCODING": "utf-8",
        "WATCH_CLIPBOARD_LAUNCHED_BY": "extension",
    }
    if api_token:
        env["WATCH_CLIPBOARD_TOKEN"] = api_token
    if allowed_origin:
        env["WATCH_CLIPBOARD_ORIGIN"] = allowed_origin
    raw_timeout: Any = message.get("browser_close_timeout_sec")
    if raw_timeout is not None and str(raw_timeout).strip() != "":
        env["WATCH_CLIPBOARD_BROWSER_CLOSE_TIMEOUT"] = str(raw_timeout).strip()
    browser_exe: str = host._detect_browser_executable()
    if browser_exe:
        env["WATCH_CLIPBOARD_BROWSER_EXE"] = browser_exe
    nh_mod = sys.modules.get("clipboard_watcher.native_host")
    spawn_fn = getattr(nh_mod, "spawn_detached_watcher", spawn_detached_watcher)
    res: Dict[str, Any] = spawn_fn(
        cmd, host.work_dir, env, host.stderr_log_path
    )
    if res.get("ok"):
        res["api_token"] = api_token
    return res

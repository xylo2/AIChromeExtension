# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Hôte Native Messaging stdio pilotant watch_clipboard depuis l'extension.

"""Module native_host.py."""
import json
import os
import struct
import sys
from typing import Any, Dict, List, Optional

_PKG_PARENT: str = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _PKG_PARENT not in sys.path:
    sys.path.insert(0, _PKG_PARENT)

from clipboard_watcher.daemon_guard import (  # noqa: E402
    append_daemon_error,
    is_instance_locked,
)
from clipboard_watcher.native_host_process import (  # noqa: E402
    build_watcher_command,
    load_session_token,
    resolve_native_work_dir,
    save_session_token,
    spawn_detached_watcher,
)
from clipboard_watcher.win32_process_helper import (  # noqa: E402
    detect_parent_browser_executable,
    is_local_port_open,
    probe_healthy_watcher,
    resolve_python_executable,
    stop_local_watcher_http,
)


class NativeMessagingHost:
    """Hôte Native Messaging stdio : démarrage, dossiers et jeton API."""

    BROWSER_EXECUTABLES: tuple[str, ...] = (
        "chrome.exe",
        "msedge.exe",
        "brave.exe",
        "opera.exe",
        "vivaldi.exe",
        "chromium.exe",
    )
    IGNORED_FOLDERS: set[str] = {
        ".git",
        ".venv",
        "venv",
        "env",
        "__pycache__",
        "node_modules",
        ".watch_clipboard",
        ".native_host",
        ".idea",
        ".vscode",
        "build",
        "dist",
    }
    def __init__(self, script_path: Optional[str] = None) -> None:
        """Initialise les chemins du script watch_clipboard et du cache."""
        if script_path is None:
            watcher_dir: str = os.path.dirname(
                os.path.dirname(os.path.abspath(__file__))
            )
            script_path = os.path.join(watcher_dir, "watch_clipboard.py")
        self.script_path: str = os.path.abspath(script_path)
        self.work_dir: str = resolve_native_work_dir(self.script_path)
        native_dir: str = os.path.join(
            os.path.dirname(self.script_path), ".native_host"
        )
        self.token_cache_path: str = os.path.join(
            native_dir, "session_token.txt"
        )
        self.stderr_log_path: str = os.path.join(
            native_dir, "watch_clipboard_stderr.log"
        )
        self.lock_file_path: str = os.path.join(
            native_dir, "watcher_18765.lock"
        )

    def _resolve_python_executable(self) -> str:
        """Résout l'exécutable Python console adapté à l'environnement."""
        return resolve_python_executable(
            project_dir=os.path.dirname(self.script_path)
        )

    def _detect_browser_executable(self) -> str:
        """Identifie l'exécutable du navigateur parent sous Windows."""
        return detect_parent_browser_executable(self.BROWSER_EXECUTABLES)

    def _save_session_token(self, api_token: str) -> None:
        """Enregistre le jeton HTTP dans .native_host/session_token.txt."""
        save_session_token(self.token_cache_path, api_token)

    def _load_session_token(self) -> str:
        """Relit le jeton de session HTTP enregistré sur disque."""
        return load_session_token(self.token_cache_path)

    def _is_healthy_instance_running(self, port: int = 18765) -> bool:
        """Vérifie si un démon actif détient le verrou ou répond."""
        if is_instance_locked(self.lock_file_path):
            return True
        tok: str = self._load_session_token()
        return probe_healthy_watcher(port, [tok] if tok else [])

    def _stop_existing_instance(self, port: int = 18765) -> None:
        """Arrête proprement toute instance précédente sur le port local."""
        tok: str = self._load_session_token()
        stop_local_watcher_http(port, [tok] if tok else [])
    def _build_command(
        self, target_dir: str = ".", extra_args: str = ""
    ) -> List[str]:
        """Construit la ligne de commande pour watch_clipboard.py."""
        return build_watcher_command(
            self.script_path,
            py_exe=self._resolve_python_executable(),
            target_dir=target_dir,
            extra_args=extra_args,
        )

    def list_workspace_folders(self, root_dir: str) -> Dict[str, Any]:
        """Liste les sous-dossiers projets présents sous root_dir."""
        base: str = os.path.abspath(root_dir.strip() or self.work_dir)
        if not os.path.isdir(base):
            return {
                "ok": False,
                "folders": [],
                "root_dir": base,
                "error": f"Dossier introuvable : {base}",
            }
        try:
            folders: List[str] = sorted(
                (
                    name
                    for name in os.listdir(base)
                    if name not in self.IGNORED_FOLDERS
                    and not name.startswith(".")
                    and os.path.isdir(os.path.join(base, name))
                ),
                key=str.lower,
            )
            return {"ok": True, "folders": folders, "root_dir": base}
        except OSError as exc:
            return {
                "ok": False,
                "folders": [],
                "root_dir": base,
                "error": str(exc),
            }

    def _start_watcher_process(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """Démarre watch_clipboard.py en processus détaché."""
        if not os.path.isfile(self.script_path):
            return {
                "ok": False,
                "error": f"Script introuvable : {self.script_path}",
            }
        if self._is_healthy_instance_running() and not message.get(
            "force_restart"
        ):
            return {
                "ok": True,
                "already_running": True,
                "api_token": self._load_session_token(),
                "work_dir": self.work_dir,
            }
        if os.environ.get("WATCH_CLIPBOARD_SKIP_STOP") != "1":
            self._stop_existing_instance()
        target_dir: str = str(message.get("target_dir", ".")).strip() or "."
        api_token: str = str(message.get("api_token", "")).strip()
        allowed_origin: str = str(message.get("allowed_origin", "")).strip()
        self._save_session_token(api_token)
        cmd: List[str] = self._build_command(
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
            env["WATCH_CLIPBOARD_BROWSER_CLOSE_TIMEOUT"] = str(
                raw_timeout
            ).strip()
        browser_exe: str = self._detect_browser_executable()
        if browser_exe:
            env["WATCH_CLIPBOARD_BROWSER_EXE"] = browser_exe
        res: Dict[str, Any] = spawn_detached_watcher(
            cmd, self.work_dir, env, self.stderr_log_path
        )
        if res.get("ok"):
            res["api_token"] = api_token
        return res
    def read_message(self) -> Optional[Dict[str, Any]]:
        """Lit un message JSON préfixé par uint32 sur sys.stdin.buffer."""
        raw_len: bytes = sys.stdin.buffer.read(4)
        if len(raw_len) < 4:
            return None
        msg_len: int = struct.unpack("@I", raw_len)[0]
        if msg_len == 0 or msg_len > 10 * 1024 * 1024:
            return None
        raw_body: bytes = sys.stdin.buffer.read(msg_len)
        if len(raw_body) < msg_len:
            return None
        parsed = json.loads(raw_body.decode("utf-8"))
        return parsed if isinstance(parsed, dict) else None

    def send_message(self, payload: Dict[str, Any]) -> None:
        """Écrit une réponse JSON préfixée par uint32 sur sys.stdout.buffer."""
        encoded: bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        sys.stdout.buffer.write(struct.pack("@I", len(encoded)))
        sys.stdout.buffer.write(encoded)
        sys.stdout.buffer.flush()

    def _handle_action(self, msg: Dict[str, Any]) -> Dict[str, Any]:
        """Exécute l'action Native Messaging reçue et retourne la réponse."""
        action: str = str(msg.get("action", "")).strip()
        if action == "ping":
            return {"ok": True, "service": "watch_clipboard_host"}
        if action == "get_token":
            return {"ok": True, "api_token": self._load_session_token()}
        if action == "status":
            port_val: int = int(msg.get("port", 18765))
            return {"ok": True, "running": is_local_port_open(port_val)}
        if action == "list_folders":
            return self.list_workspace_folders(str(msg.get("root_dir", "")))
        if action == "start":
            return self._start_watcher_process(msg)
        if action == "watch_lifecycle":
            browser_exe: str = self._detect_browser_executable()
            self.send_message(
                {"ok": True, "watching": True, "browser": browser_exe}
            )
            while sys.stdin.buffer.read(4):
                pass
            return {}
        return {
            "ok": False,
            "error": f"Action Native Messaging inconnue : '{action}'",
        }

    def run_once(self) -> None:
        """Lit une requête sur stdin, la traite et répond sur stdout."""
        try:
            msg: Optional[Dict[str, Any]] = self.read_message()
            if msg is None:
                return
            reply: Dict[str, Any] = self._handle_action(msg)
            if reply:
                self.send_message(reply)
        except Exception as exc:
            append_daemon_error(
                self.stderr_log_path, "NATIVE_HOST_ERROR", str(exc)
            )
            try:
                self.send_message({"ok": False, "error": str(exc)})
            except Exception:
                pass


def main() -> None:
    """Point d'entrée exécuté par Chrome Native Messaging."""
    NativeMessagingHost().run_once()


if __name__ == "__main__":
    main()

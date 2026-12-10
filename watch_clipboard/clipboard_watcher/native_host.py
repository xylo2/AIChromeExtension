# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Hôte Native Messaging stdio pilotant watch_clipboard depuis l'extension navigateur.

"""Module native_host.py."""
import json
import os
import shlex
import struct
import subprocess
import sys
from typing import Any, Dict, List, Optional

_PKG_PARENT: str = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _PKG_PARENT not in sys.path:
    sys.path.insert(0, _PKG_PARENT)

from clipboard_watcher.browser_monitor import is_process_running  # noqa: E402
from clipboard_watcher.win32_process_helper import (  # noqa: E402
    detect_parent_browser_executable,
    is_bare_windowsapps_alias,
    is_local_port_open,
    probe_healthy_watcher,
    resolve_python_executable,
    stop_local_watcher_http,
    stop_watcher_after_pipe_eof,
)


class NativeMessagingHost:
    """Hôte Native Messaging stdio : démarrage du watcher, dossiers et jeton API."""

    BROWSER_EXECUTABLES: tuple[str, ...] = (
        "chrome.exe", "msedge.exe", "brave.exe", "opera.exe", "vivaldi.exe", "chromium.exe",
    )
    IGNORED_FOLDERS: set[str] = {
        ".git", ".venv", "venv", "env", "__pycache__", "node_modules",
        ".watch_clipboard", ".native_host", ".idea", ".vscode", "build", "dist",
    }

    def __init__(self, script_path: Optional[str] = None) -> None:
        """Initialise les chemins du script watch_clipboard et du cache de jeton."""
        if script_path is None:
            watcher_dir: str = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            script_path = os.path.join(watcher_dir, "watch_clipboard.py")
        self.script_path: str = os.path.abspath(script_path)
        self.work_dir: str = self._resolve_work_dir()
        native_dir: str = os.path.join(os.path.dirname(self.script_path), ".native_host")
        self.token_cache_path: str = os.path.join(native_dir, "session_token.txt")
        self.stderr_log_path: str = os.path.join(native_dir, "watch_clipboard_stderr.log")
    def _resolve_work_dir(self) -> str:
        """Déduit la racine de travail (workspace parent de tools/watch_clipboard)."""
        script_dir: str = os.path.dirname(self.script_path)
        repo_dir: str = os.path.dirname(script_dir)
        if os.path.basename(repo_dir).lower() == "tools":
            return os.path.dirname(repo_dir)
        return repo_dir

    def _resolve_python_executable(self) -> str:
        """Résout l'exécutable Python console adapté à l'environnement."""
        return resolve_python_executable(project_dir=os.path.dirname(self.script_path))

    def _detect_browser_executable(self) -> str:
        """Identifie l'exécutable du navigateur parent sous Windows."""
        return detect_parent_browser_executable(self.BROWSER_EXECUTABLES)

    def _save_session_token(self, api_token: str) -> None:
        """Enregistre le jeton de session HTTP dans .native_host/session_token.txt."""
        clean: str = api_token.strip()
        os.makedirs(os.path.dirname(self.token_cache_path), exist_ok=True)
        if clean:
            with open(self.token_cache_path, "w", encoding="utf-8", newline="\n") as f_tok:
                f_tok.write(clean + "\n")
        elif os.path.isfile(self.token_cache_path):
            os.remove(self.token_cache_path)

    def _load_session_token(self) -> str:
        """Relit le jeton de session HTTP enregistré sur disque."""
        try:
            if os.path.isfile(self.token_cache_path):
                with open(self.token_cache_path, "r", encoding="utf-8") as f_tok:
                    return f_tok.read().strip()
        except OSError:
            pass
        return ""

    def _is_healthy_instance_running(self, port: int = 18765) -> bool:
        """Vérifie si un serveur watch_clipboard actif répond déjà sur le port local."""
        tok: str = self._load_session_token()
        return probe_healthy_watcher(port, [tok] if tok else [])

    def _stop_existing_instance(self, port: int = 18765) -> None:
        """Arrête proprement toute instance précédente sur le port local."""
        tok: str = self._load_session_token()
        stop_local_watcher_http(port, [tok] if tok else [])

    def _open_stderr_log(self) -> Any:
        """Ouvre le journal stderr de démarrage du démon en mode ajout."""
        try:
            os.makedirs(os.path.dirname(self.stderr_log_path), exist_ok=True)
            return open(self.stderr_log_path, "a", encoding="utf-8")
        except OSError:
            return subprocess.DEVNULL
    def _build_command(self, target_dir: str = ".", extra_args: str = "") -> List[str]:
        """Construit la ligne de commande complète pour démarrer watch_clipboard.py."""
        py_exe: str = self._resolve_python_executable()
        raw_target: str = target_dir.strip().rstrip("\\/") or "."
        cmd: List[str] = ["python", "-u", self.script_path, raw_target] if is_bare_windowsapps_alias(py_exe) else [py_exe, "-u", self.script_path, raw_target]
        if extra_args:
            cmd.extend(shlex.split(extra_args, posix=(os.name != "nt")))
        return cmd

    def _build_spawn_kwargs(self, env: Dict[str, str], err_stream: Any) -> Dict[str, Any]:
        """Prépare les options subprocess.Popen détachées selon l'OS."""
        kwargs: Dict[str, Any] = {
            "cwd": self.work_dir,
            "env": env,
            "stdin": subprocess.DEVNULL,
            "stdout": subprocess.DEVNULL,
            "stderr": err_stream,
        }
        if os.name == "nt":
            no_win = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
            new_grp = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200)
            kwargs["creationflags"] = no_win | new_grp
        else:
            kwargs["start_new_session"] = True
        return kwargs

    def list_workspace_folders(self, root_dir: str) -> Dict[str, Any]:
        """Liste les sous-dossiers projets présents sous root_dir."""
        base: str = os.path.abspath(root_dir.strip() or self.work_dir)
        if not os.path.isdir(base):
            return {"ok": False, "folders": [], "root_dir": base, "error": f"Dossier introuvable : {base}"}
        try:
            folders: List[str] = sorted(
                (name for name in os.listdir(base) if name not in self.IGNORED_FOLDERS and not name.startswith(".") and os.path.isdir(os.path.join(base, name))),
                key=str.lower,
            )
            return {"ok": True, "folders": folders, "root_dir": base}
        except OSError as exc:
            return {"ok": False, "folders": [], "root_dir": base, "error": str(exc)}

    def _start_watcher_process(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """Démarre watch_clipboard.py en processus détaché sans fenêtre console."""
        if not os.path.isfile(self.script_path):
            return {"ok": False, "error": f"Script introuvable : {self.script_path}"}
        if self._is_healthy_instance_running() and not message.get("force_restart"):
            return {"ok": True, "already_running": True, "api_token": self._load_session_token(), "work_dir": self.work_dir}
        if os.environ.get("WATCH_CLIPBOARD_SKIP_STOP") != "1":
            self._stop_existing_instance()
        target_dir: str = str(message.get("target_dir", ".")).strip() or "."
        api_token: str = str(message.get("api_token", "")).strip()
        allowed_origin: str = str(message.get("allowed_origin", "")).strip()
        self._save_session_token(api_token)
        cmd: List[str] = self._build_command(target_dir=target_dir, extra_args=str(message.get("extra_args", "")).strip())
        env: Dict[str, str] = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"}
        if api_token:
            env["WATCH_CLIPBOARD_TOKEN"] = api_token
        if allowed_origin:
            env["WATCH_CLIPBOARD_ORIGIN"] = allowed_origin
        browser_exe: str = self._detect_browser_executable()
        if browser_exe:
            env["WATCH_CLIPBOARD_BROWSER_EXE"] = browser_exe
        err_stream = self._open_stderr_log()
        try:
            proc = subprocess.Popen(cmd, **self._build_spawn_kwargs(env, err_stream))
        finally:
            if err_stream is not subprocess.DEVNULL:
                err_stream.close()
        return {"ok": True, "pid": proc.pid, "api_token": api_token, "work_dir": self.work_dir}
    def read_message(self) -> Optional[Dict[str, Any]]:
        """Lit un message JSON préfixé par sa longueur uint32 sur sys.stdin.buffer."""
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
        """Exécute l'action Native Messaging reçue et retourne le dictionnaire réponse."""
        action: str = str(msg.get("action", "")).strip()
        if action == "ping":
            return {"ok": True, "service": "watch_clipboard_host"}
        if action == "get_token":
            return {"ok": True, "api_token": self._load_session_token()}
        if action == "status":
            port: int = int(msg.get("port", 18765))
            return {"ok": True, "running": is_local_port_open(port)}
        if action == "list_folders":
            return self.list_workspace_folders(str(msg.get("root_dir", "")))
        if action == "start":
            return self._start_watcher_process(msg)
        if action == "watch_lifecycle":
            browser_exe: str = self._detect_browser_executable()
            self.send_message({"ok": True, "watching": True, "browser": browser_exe})
            port = int(msg.get("port", 18765))
            grace: float = float(msg.get("grace_sec", 5.0))
            while sys.stdin.buffer.read(4):
                pass
            tok: str = self._load_session_token()
            stop_watcher_after_pipe_eof(port, [tok] if tok else [], browser_exe, is_process_running, grace_sec=grace)
            return {}
        return {"ok": False, "error": f"Action Native Messaging inconnue : '{action}'"}

    def run_once(self) -> None:
        """Lit une requête Native Messaging sur stdin, la traite et répond sur stdout."""
        try:
            msg: Optional[Dict[str, Any]] = self.read_message()
            if msg is None:
                return
            reply: Dict[str, Any] = self._handle_action(msg)
            if reply:
                self.send_message(reply)
        except Exception as exc:
            try:
                self.send_message({"ok": False, "error": str(exc)})
            except Exception:
                pass


def main() -> None:
    """Point d'entrée exécuté par Chrome Native Messaging."""
    NativeMessagingHost().run_once()


if __name__ == "__main__":
    main()

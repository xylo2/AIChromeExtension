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
        """Détermine la racine du workspace (parent du dépôt contenant watch_clipboard)."""
        watch_clip_dir: str = os.path.dirname(self.script_path)
        parent_dir: str = os.path.dirname(watch_clip_dir)
        if os.path.basename(watch_clip_dir).lower() == "watch_clipboard":
            grandparent: str = os.path.dirname(parent_dir)
            if grandparent and grandparent != parent_dir:
                return grandparent
        return parent_dir

    @staticmethod
    def _is_bare_windowsapps_alias(exe_path: str) -> bool:
        """Délègue la détection des alias Python WindowsApps."""
        return is_bare_windowsapps_alias(exe_path)

    def _resolve_python_executable(self) -> str:
        """Résout l'exécutable Python console utilisé pour lancer watch_clipboard."""
        return resolve_python_executable(project_dir=os.path.dirname(self.script_path))

    def _detect_browser_executable(self) -> str:
        """Identifie le nom de l'exécutable du navigateur parent."""
        return detect_parent_browser_executable(self.BROWSER_EXECUTABLES)

    def _build_command(self, target_dir: str = ".", extra_args: str = "") -> List[str]:
        """Construit la ligne de commande complète pour démarrer watch_clipboard.py."""
        clean_target: str = (target_dir or ".").strip().rstrip("\\/") or "."
        cmd: List[str] = [self._resolve_python_executable(), "-u", "-B", self.script_path, clean_target]
        clean_extra: str = (extra_args or "").strip()
        if clean_extra:
            cmd.extend(shlex.split(clean_extra, posix=(os.name != "nt")))
        return cmd

    def list_workspace_folders(self, root_dir: str = "") -> Dict[str, Any]:
        """Retourne les sous-dossiers non ignorés présents sous root_dir."""
        resolved_root: str = os.path.realpath((root_dir or "").strip() or self.work_dir)
        if not os.path.isdir(resolved_root):
            return {"ok": False, "folders": [], "error": f"Dossier introuvable : {resolved_root}"}
        try:
            folders: List[str] = sorted(
                (
                    n for n in os.listdir(resolved_root)
                    if n not in self.IGNORED_FOLDERS and not n.startswith(".")
                    and not n.endswith(".egg-info") and os.path.isdir(os.path.join(resolved_root, n))
                ),
                key=str.lower,
            )
            return {"ok": True, "root_dir": resolved_root, "folders": folders}
        except OSError as exc:
            return {"ok": False, "folders": [], "error": str(exc)}
    def _save_session_token(self, token: str) -> None:
        """Persiste le jeton d'authentification HTTP dans .native_host/session_token.txt."""
        try:
            os.makedirs(os.path.dirname(self.token_cache_path), exist_ok=True)
            with open(self.token_cache_path, "w", encoding="utf-8") as f_tok:
                f_tok.write(token.strip())
        except OSError:
            pass

    def _load_session_token(self) -> str:
        """Charge le jeton API depuis l'environnement ou le fichier de cache local."""
        env_tok: str = os.environ.get("WATCH_CLIPBOARD_TOKEN", "").strip()
        if env_tok:
            return env_tok
        try:
            if os.path.isfile(self.token_cache_path):
                with open(self.token_cache_path, "r", encoding="utf-8") as f_tok:
                    return f_tok.read().strip()
        except OSError:
            pass
        return ""

    @staticmethod
    def _is_port_open(port: int = 18765) -> bool:
        """Délègue la vérification de port TCP local."""
        return is_local_port_open(port)

    def _is_healthy_instance_running(self, port: int = 18765) -> bool:
        """Délègue la sonde HTTP /status de l'instance locale."""
        return probe_healthy_watcher(port, [self._load_session_token()])

    def _stop_existing_instance(self, port: int = 18765) -> None:
        """Délègue l'arrêt HTTP d'une éventuelle instance locale existante."""
        stop_local_watcher_http(port, [self._load_session_token()])

    def read_message(self) -> Optional[Dict[str, Any]]:
        """Lit un message JSON préfixé par sa longueur sur 4 octets depuis stdin."""
        raw_len: bytes = sys.stdin.buffer.read(4)
        msg_len: int = next(iter(struct.unpack("@I", raw_len)), 0) if len(raw_len) == 4 else 0
        if msg_len <= 0 or msg_len > 10 * 1024 * 1024:
            return None
        raw_body: bytes = sys.stdin.buffer.read(msg_len)
        if len(raw_body) < msg_len:
            return None
        parsed = json.loads(raw_body.decode("utf-8"))
        return parsed if isinstance(parsed, dict) else None

    def send_message(self, payload: Dict[str, Any]) -> None:
        """Sérialise et écrit une réponse JSON encadrée par sa taille sur stdout."""
        encoded: bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        sys.stdout.buffer.write(struct.pack("@I", len(encoded)) + encoded)
        sys.stdout.buffer.flush()
    def _open_stderr_log(self) -> Any:
        """Ouvre le fichier journal d'erreurs du démon ou retourne DEVNULL en repli."""
        try:
            os.makedirs(os.path.dirname(self.stderr_log_path), exist_ok=True)
            return open(self.stderr_log_path, "a", encoding="utf-8")
        except OSError:
            return subprocess.DEVNULL

    def _build_spawn_kwargs(self, env: Dict[str, str], err_stream: Any) -> Dict[str, Any]:
        """Prépare les arguments subprocess.Popen adaptés à Windows ou Unix."""
        kwargs: Dict[str, Any] = {
            "cwd": self.work_dir, "env": env, "stdin": subprocess.DEVNULL,
            "stdout": subprocess.DEVNULL, "stderr": err_stream, "close_fds": (os.name != "nt"),
        }
        if os.name == "nt":
            no_win = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
            new_grp = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200)
            brk_job = getattr(subprocess, "CREATE_BREAKAWAY_FROM_JOB", 0x01000000)
            kwargs["creationflags"] = no_win | new_grp | brk_job
        else:
            kwargs["start_new_session"] = True
        return kwargs

    def _start_watcher_process(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """Démarre watch_clipboard.py en processus détaché sans fenêtre console."""
        if not os.path.isfile(self.script_path):
            return {"ok": False, "error": f"Script introuvable : {self.script_path}"}
        if self._is_healthy_instance_running() and not message.get("force_restart"):
            return {"ok": True, "already_running": True, "work_dir": self.work_dir}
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
        return {"ok": True, "pid": proc.pid, "work_dir": self.work_dir}

    def _watch_lifecycle(self, message: Dict[str, Any]) -> None:
        """Maintient le port Native Messaging ouvert et arrête le watcher à la fermeture."""
        port: int = int(message.get("port", 18765) or 18765)
        grace_sec: float = float(message.get("grace_sec", 2.0))
        browser_exe: str = self._detect_browser_executable()
        self.send_message({"ok": True, "watching": True, "browser": browser_exe})
        self.read_message()
        stop_watcher_after_pipe_eof(port, [self._load_session_token()], browser_exe, is_process_running, grace_sec)

    def run_once(self) -> None:
        """Traite une requête Native Messaging unique puis rend la main."""
        try:
            msg: Optional[Dict[str, Any]] = self.read_message()
            if not msg:
                return
            action: str = str(msg.get("action", "")).strip()
            if action == "ping":
                self.send_message({"ok": True, "service": "watch_clipboard_host"})
            elif action == "get_token":
                self.send_message({"ok": True, "api_token": self._load_session_token()})
            elif action == "list_folders":
                self.send_message(self.list_workspace_folders(str(msg.get("root_dir", ""))))
            elif action == "start":
                self.send_message(self._start_watcher_process(msg))
            elif action == "watch_lifecycle":
                self._watch_lifecycle(msg)
            else:
                self.send_message({"ok": False, "error": f"Action inconnue : {action}"})
        except Exception as exc:
            try:
                self.send_message({"ok": False, "error": str(exc)})
            except Exception:
                pass


def main() -> None:
    """Point d'entrée exécutant un cycle d'échange Native Messaging."""
    NativeMessagingHost().run_once()


if __name__ == "__main__":
    main()

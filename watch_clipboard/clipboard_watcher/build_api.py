# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Exécution synchrone ou en streaming et arrêt de tools/build_package.py par projet.

"""Module build_api.py."""
import os
import subprocess
import sys
import threading
from typing import Any, Callable, Dict, List, Optional, Tuple
from clipboard_watcher.test_process_utils import terminate_process_tree


class PackageBuildRunner:
    """Résout, exécute (synchrone ou streaming) et arrête tools/build_package.py par projet."""

    RELATIVE_SCRIPT: str = "tools/build_package.py"
    MAX_CACHED_PROJECTS: int = 8
    _lock: threading.Lock = threading.Lock()
    _states: Dict[str, Dict[str, Any]] = {}

    def __init__(
        self,
        target_dir: str,
        is_within_roots_fn: Callable[[str, list[str]], bool],
        run_fn: Callable[..., Any] = subprocess.run,
        project: str = "",
    ) -> None:
        """Initialise l'exécuteur de build avec le répertoire cible et la clé projet."""
        self.target_dir, self._is_within_allowed_roots, self._run = target_dir, is_within_roots_fn, run_fn
        self.project_key: str = self._normalize_project_key(project)

    @staticmethod
    def _normalize_project_key(project: str = "") -> str:
        """Normalise la clé de projet pour l'indexation de l'état de build."""
        clean: str = (project or "").strip().replace("\\", "/").strip("/")
        return "" if clean in ("", ".") else clean

    @classmethod
    def _prune_idle_states(cls) -> None:
        """Purge les caches de projets inactifs au-delà de MAX_CACHED_PROJECTS."""
        while len(cls._states) > cls.MAX_CACHED_PROJECTS:
            idle_key = next((k for k, st in cls._states.items() if not st.get("running")), None)
            if idle_key is None:
                break
            del cls._states[idle_key]

    @classmethod
    def _state_for(cls, project: str = "") -> Dict[str, Any]:
        """Retourne l'état de build indexé par projet avec purge LRU."""
        key: str = cls._normalize_project_key(project)
        existing = cls._states.pop(key, None)
        cls._states[key] = existing if existing is not None else {
            "running": False, "lines": [], "passed": None, "output": "", "error": "", "proc": None, "stopped": False,
        }
        cls._prune_idle_states()
        return cls._states[key]
    def resolve_build_script(self) -> Optional[str]:
        """Localise le script tools/build_package.py dans le projet ou son parent."""
        base_real: str = os.path.realpath(self.target_dir)
        parent_real: str = os.path.dirname(base_real)
        allowed_roots: list[str] = [base_real] + ([parent_real] if parent_real and parent_real != base_real else [])
        for search_dir in allowed_roots:
            candidate: str = os.path.realpath(os.path.join(search_dir, self.RELATIVE_SCRIPT))
            if self._is_within_allowed_roots(candidate, allowed_roots) and os.path.isfile(candidate):
                return candidate
        return None

    @classmethod
    def get_stream_snapshot(cls, offset: int, project: str = "") -> Dict[str, Any]:
        """Retourne l'état courant du build et les nouvelles lignes depuis offset pour le projet."""
        with cls._lock:
            st: Dict[str, Any] = cls._state_for(project)
            lines: List[str] = list(st["lines"])
            return {"ok": True, "running": st["running"], "stopped": bool(st.get("stopped")), "offset": len(lines), "chunk": "".join(lines[offset:]), "passed": st["passed"], "output": st["output"], "error": st["error"]}

    @classmethod
    def stop_build(cls, project: str = "") -> Tuple[bool, str]:
        """Interrompt l'arbre de processus de build_package.py en cours pour le projet."""
        with cls._lock:
            st: Dict[str, Any] = cls._state_for(project)
            if not st["running"]:
                return False, "Aucune génération de package en cours."
            st["stopped"] = True
            proc = st.get("proc")
        if proc is not None:
            terminate_process_tree(proc)
        return True, "Arrêt de build_package.py demandé."

    def start_streaming(self) -> Tuple[bool, str, int]:
        """Démarre build_package.py en arrière-plan pour un suivi en direct sur le projet."""
        script_path: Optional[str] = self.resolve_build_script()
        if not script_path:
            return False, "Script tools/build_package.py introuvable.", 404
        with self._lock:
            st: Dict[str, Any] = self._state_for(self.project_key)
            if st["running"]:
                return False, "Une génération de package est déjà en cours.", 409
            st.update({"running": True, "lines": [], "passed": None, "output": "", "error": "", "proc": None, "stopped": False})
        threading.Thread(target=self._run_worker, args=(script_path, self.project_key), daemon=True).start()
        return True, "", 200
    def _run_worker(self, script_path: str, project_key: str) -> None:
        """Exécute le sous-processus de build et alimente le tampon de sortie ligne par ligne."""
        env = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8", "PYTHONUNBUFFERED": "1"}
        kwargs: Dict[str, Any] = {"cwd": os.path.realpath(self.target_dir), "env": env, "stdout": subprocess.PIPE, "stderr": subprocess.STDOUT, "text": True, "encoding": "utf-8", "errors": "replace"}
        kwargs["creationflags" if os.name == "nt" else "start_new_session"] = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0) if os.name == "nt" else True
        try:
            proc = subprocess.Popen([sys.executable, "-u", script_path], **kwargs)
            with self._lock:
                self._state_for(project_key)["proc"] = proc
            live_lines: List[str] = []
            assert proc.stdout is not None
            for line in proc.stdout:
                live_lines.append(line)
                with self._lock:
                    self._state_for(project_key)["lines"].append(line)
            rc: int = proc.wait(timeout=180)
            proc.stdout.close()
            out: str = "".join(live_lines).strip()
            with self._lock:
                st = self._state_for(project_key)
                stopped = bool(st.get("stopped"))
                st.update({"running": False, "proc": None, "passed": (rc == 0 and not stopped), "output": out or ("Package généré avec succès." if rc == 0 else ""), "error": "" if (rc == 0 or stopped) else (out or f"Échec de build_package.py (code {rc}).")})
        except Exception as exc:
            with self._lock:
                st = self._state_for(project_key)
                stopped = bool(st.get("stopped"))
                st.update({"running": False, "proc": None, "passed": False, "error": "" if stopped else str(exc)})

    def run_build(self) -> Tuple[bool, str, int]:
        """Exécute build_package.py de façon synchrone et retourne son code HTTP."""
        script_path: Optional[str] = self.resolve_build_script()
        if not script_path:
            return False, "Script tools/build_package.py introuvable.", 404
        env = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8", "PYTHONUNBUFFERED": "1"}
        try:
            proc = self._run([sys.executable, "-u", script_path], cwd=os.path.realpath(self.target_dir), env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=180, check=False)
        except subprocess.TimeoutExpired:
            return False, "Délai dépassé (180s) pendant la génération du package.", 504
        except Exception as exc:
            return False, str(exc), 500
        out: str = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
        return (True, out or "Package généré avec succès.", 200) if proc.returncode == 0 else (False, out or f"Échec de build_package.py (code {proc.returncode}).", 400)

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Exécution en arrière-plan et streaming temps réel des tests unitaires."""

import os
import shlex
import subprocess
import sys
import tempfile
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

from clipboard_watcher.process_utils import kill_process_tree


class TestRunSessionManager:
    """Gère le cycle de vie d'une exécution de tests avec journal en direct."""

    def __init__(self, target_dir: str, is_within_roots_fn: Callable[[str, List[str]], bool]) -> None:
        """Initialise l'état de session pour un répertoire cible."""
        self.target_dir: str = target_dir
        self._is_within_roots = is_within_roots_fn
        self._lock: threading.Lock = threading.Lock()
        self._proc: Optional[subprocess.Popen] = None
        self._run_id: int = 0
        self._running: bool = False
        self._exit_code: Optional[int] = None
        self._output: str = ""
        self._report_text: str = ""
        self._coverage_text: str = ""
        self._script_label: str = ""
        self._started_at: float = 0.0

    def resolve_runner_script(self, script_rel: str = "") -> Optional[str]:
        """Localise le script run_tests_clip.py cible ou son repli workspace."""
        base_real: str = os.path.realpath(self.target_dir)
        clean_rel: str = (script_rel or "").strip().replace("\\", "/").lstrip("/")
        if clean_rel:
            cand: str = os.path.realpath(os.path.join(base_real, clean_rel))
            return cand if self._is_within_roots(cand, [base_real]) and os.path.isfile(cand) else None
        local_runner: str = os.path.join(base_real, "tools", "run_tests_clip.py")
        if os.path.isfile(local_runner):
            return local_runner
        root_runner: str = os.path.join(base_real, "run_tests_clip.py")
        if os.path.isfile(root_runner):
            return root_runner
        parent_runner: str = os.path.join(os.path.dirname(base_real), "tools", "run_tests_clip.py")
        return parent_runner if os.path.isfile(parent_runner) else None
    def _build_command(
        self, runner_path: str, rep_path: str, cov_path: str, failed_tests: Optional[List[str]], extra_args: str
    ) -> Tuple[List[str], Dict[str, str]]:
        """Construit la ligne de commande et l'environnement non tamponné."""
        cmd: List[str] = [sys.executable, "-u", runner_path, "--no-clipboard", "--report-file", rep_path, "--coverage-file", cov_path]
        env: Dict[str, str] = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8", "PYTHONUNBUFFERED": "1"}
        if failed_tests:
            clean_failed: List[str] = [str(t).strip() for t in failed_tests if str(t).strip()]
            if clean_failed:
                cmd.extend(["--failed-tests", "|".join(clean_failed)])
                env["WATCH_CLIPBOARD_FAILED_TESTS"] = "|".join(clean_failed)
        if extra_args.strip():
            cmd.extend(shlex.split(extra_args.strip(), posix=(os.name != "nt")))
        return cmd, env

    def start_session(self, script_rel: str = "", failed_tests: Optional[List[str]] = None, extra_args: str = "") -> Tuple[bool, Dict[str, Any], int]:
        """Démarre une exécution asynchrone de tests et retourne son identifiant."""
        with self._lock:
            if self._running:
                return False, {"error": "Une exécution de tests est déjà en cours."}, 409
            runner_path: Optional[str] = self.resolve_runner_script(script_rel)
            if not runner_path:
                return False, {"error": "Script run_tests_clip.py introuvable."}, 404
            self._run_id += 1
            run_id: int = self._run_id
            self._running, self._exit_code, self._output, self._report_text, self._coverage_text = True, None, "", "", ""
            self._script_label = os.path.relpath(runner_path, os.path.realpath(self.target_dir)).replace("\\", "/")
            self._started_at = time.time()
        threading.Thread(target=self._run_worker, args=(run_id, runner_path, failed_tests, extra_args), daemon=True).start()
        return True, {"ok": True, "runId": run_id, "script": self._script_label}, 202

    def _run_worker(self, run_id: int, runner_path: str, failed_tests: Optional[List[str]], extra_args: str) -> None:
        """Exécute le sous-processus et alimente le journal en temps réel."""
        base_real: str = os.path.realpath(self.target_dir)
        with tempfile.TemporaryDirectory(prefix="watch_clip_tests_") as tmp_dir:
            rep_path, cov_path = os.path.join(tmp_dir, "report.txt"), os.path.join(tmp_dir, "cov.txt")
            cmd, env = self._build_command(runner_path, rep_path, cov_path, failed_tests, extra_args)
            try:
                proc = subprocess.Popen(cmd, cwd=base_real, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", bufsize=1)
                with self._lock:
                    self._proc = proc
                if proc.stdout is not None:
                    for line in proc.stdout:
                        with self._lock:
                            if self._run_id == run_id:
                                self._output += line
                rc: int = proc.wait()
            except Exception as exc:
                with self._lock:
                    self._output += f"\n[ERREUR] {exc}\n"
                rc = 1
            rep_txt: str = open(rep_path, encoding="utf-8", errors="replace").read().strip() if os.path.isfile(rep_path) else ""
            cov_txt: str = open(cov_path, encoding="utf-8", errors="replace").read().strip() if os.path.isfile(cov_path) else ""
            with self._lock:
                if self._run_id == run_id:
                    self._report_text, self._coverage_text, self._exit_code, self._running, self._proc = rep_txt, cov_txt, rc, False, None

    def get_status(self, offset: int = 0) -> Dict[str, Any]:
        """Retourne l'état courant et les nouveaux caractères depuis offset."""
        with self._lock:
            safe_off: int = max(0, min(offset, len(self._output)))
            return {
                "ok": True, "runId": self._run_id, "running": self._running, "exitCode": self._exit_code,
                "script": self._script_label, "chunk": self._output[safe_off:], "nextOffset": len(self._output),
                "totalLength": len(self._output), "report": self._report_text if not self._running else "",
                "coverage": self._coverage_text if not self._running else "",
                "elapsedSec": round(max(0.0, time.time() - self._started_at), 1) if self._started_at else 0.0,
            }

    def stop_session(self) -> Dict[str, Any]:
        """Interrompt immédiatement le processus de tests en cours."""
        with self._lock:
            proc = self._proc
        if proc is not None and proc.poll() is None:
            kill_process_tree(proc)
            return {"ok": True, "stopped": True}
        return {"ok": True, "stopped": False}

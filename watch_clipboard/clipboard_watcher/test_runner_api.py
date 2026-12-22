# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Gestionnaire d'exécution en streaming et d'arrêt des suites de tests par projet.

import json
import os
import re
import subprocess
import sys
import tempfile
import threading
from typing import Any, Dict, List, Optional, Tuple
from clipboard_watcher.test_process_utils import (
    read_runner_reports,
    terminate_process_tree,
)


class LiveTestManager:
    """Gère l'exécution asynchrone, le streaming et l'arrêt des tests par projet."""

    CLIP_RUNNERS: Tuple[str, ...] = ("run_tests_clip.py", "run_all_tests.py")
    MAX_CACHED_PROJECTS: int = 8
    START_SUITE_RE = re.compile(r"^\[([^\]]+)\]\s+Démarrage\s+\((\d+)\s+test\(s\)\)")
    UNITTEST_DONE_RE = re.compile(
        r"^(\S+\s+\([^)]+\))\s+\.\.\.\s+(ok|FAIL|ERROR|skipped)"
    )
    NODE_TEST_DONE_RE = re.compile(r"^[✔✖✗]\s+(.+?)\s*\([0-9.]+m?s\)$")

    def __init__(self) -> None:
        """Initialise le verrou et les états indexés par projet."""
        self._lock: threading.Lock = threading.Lock()
        self._states: Dict[str, Dict[str, Any]] = {"": self._new_state()}

    @staticmethod
    def _new_state() -> Dict[str, Any]:
        """Construit un dictionnaire d'état vierge pour un projet."""
        return {
            "running": False,
            "lines": [],
            "passed": None,
            "output": "",
            "raw_output": "",
            "uncovered": "",
            "artifacts": [],
            "error": "",
            "proc": None,
            "stopped": False,
        }

    @staticmethod
    def _project_key(project: str = "") -> str:
        """Normalise la clé de projet utilisée pour indexer l'état."""
        clean: str = (project or "").strip().replace("\\", "/").strip("/")
        return "" if clean in ("", ".") else clean

    def _prune_idle_states(self) -> None:
        """Purge les caches de projets inactifs au-delà de MAX_CACHED_PROJECTS."""
        while len(self._states) > self.MAX_CACHED_PROJECTS:
            idle_key = next(
                (k for k, st in self._states.items() if not st.get("running")), None
            )
            if idle_key is None:
                break
            del self._states[idle_key]

    def _state_for(self, project: str = "") -> Dict[str, Any]:
        """Retourne (et crée si besoin) l'état de streaming du projet avec purge LRU."""
        key: str = self._project_key(project)
        existing = self._states.pop(key, None)
        self._states[key] = existing if existing is not None else self._new_state()
        self._prune_idle_states()
        return self._states[key]

    @property
    def _state(self) -> Dict[str, Any]:
        """Expose l'état par défaut ('') pour compatibilité des tests existants."""
        return self._state_for("")

    @classmethod
    def compute_progress(cls, lines: List[str]) -> Dict[str, Any]:
        """Calcule l'avancement en temps réel (tests terminés, total et test courant)."""
        completed: int = 0
        total: int = 0
        current: str = ""
        for raw_ln in lines:
            clean: str = raw_ln.strip()
            m_start = cls.START_SUITE_RE.match(clean)
            if m_start:
                total += int(m_start.group(2))
                current = m_start.group(1)
                continue
            m_py = cls.UNITTEST_DONE_RE.match(clean)
            if m_py:
                completed += 1
                current = next(iter(m_py.group(1).split(" ", 1)), "")
                continue
            m_js = cls.NODE_TEST_DONE_RE.match(clean)
            if m_js:
                completed += 1
                current = m_js.group(1)
        return {"completed": completed, "total": total, "current": current}

    def get_stream_snapshot(self, offset: int, project: str = "") -> Dict[str, Any]:
        """Retourne l'état courant des tests, la progression et les nouvelles lignes du projet."""
        with self._lock:
            st: Dict[str, Any] = self._state_for(project)
            lines: List[str] = list(st["lines"])
            return {
                "ok": True,
                "running": st["running"],
                "stopped": bool(st.get("stopped")),
                "offset": len(lines),
                "chunk": "".join(lines[offset:]),
                "progress": self.compute_progress(lines),
                "passed": st["passed"],
                "output": st["output"],
                "raw_output": st.get("raw_output", ""),
                "uncovered": st["uncovered"],
                "artifacts": list(st.get("artifacts", [])),
                "error": st["error"],
            }

    @staticmethod
    def _terminate_process_tree(proc: subprocess.Popen[str]) -> None:
        """Délègue l'arrêt complet du processus de test et de ses enfants."""
        terminate_process_tree(proc)

    def stop(self, project: str = "") -> Tuple[bool, str]:
        """Demande l'interruption immédiate des tests en cours pour le projet donné."""
        with self._lock:
            st: Dict[str, Any] = self._state_for(project)
            if not st["running"]:
                return False, "Aucune exécution de tests en cours."
            st["stopped"] = True
            proc = st.get("proc")
        if proc is not None:
            self._terminate_process_tree(proc)
        return True, "Arrêt complet de l'arbre de processus demandé."

    def try_begin(self, project: str = "") -> bool:
        """Verrouille et réinitialise l'état pour démarrer une campagne sur le projet."""
        with self._lock:
            st: Dict[str, Any] = self._state_for(project)
            if st["running"]:
                return False
            st.update(self._new_state())
            st["running"] = True
            return True

    @staticmethod
    def _extract_user_artifact_args(clean_extra: List[str]) -> List[Tuple[str, str]]:
        """Extrait les couples (option, chemin) renseignés pour --report-file / --coverage-file."""
        found: List[Tuple[str, str]] = []
        idx: int = 0
        while idx < len(clean_extra):
            tok: str = clean_extra[idx]
            for flag in ("--report-file", "--coverage-file"):
                if tok == flag and idx + 1 < len(clean_extra):
                    val: str = clean_extra[idx + 1].strip()
                    if val and val != "<auto>":
                        found.append((flag, val))
                    idx += 1
                    break
                if tok.startswith(f"{flag}="):
                    val = tok.split("=", 1)[1].strip()
                    if val and val != "<auto>":
                        found.append((flag, val))
                    break
            idx += 1
        return found

    @classmethod
    def collect_user_artifacts(
        cls, target_dir: str, clean_extra: List[str]
    ) -> List[Dict[str, str]]:
        """Lit le contenu des fichiers --report-file / --coverage-file explicitement demandés."""
        base_real: str = os.path.realpath(target_dir)
        artifacts: List[Dict[str, str]] = []
        seen_paths: set[str] = set()
        for flag, raw_path in cls._extract_user_artifact_args(clean_extra):
            resolved: str = os.path.realpath(
                raw_path
                if os.path.isabs(raw_path)
                else os.path.join(base_real, raw_path)
            )
            try:
                if (
                    os.path.commonpath([base_real, resolved]) != base_real
                    or resolved == base_real
                ):
                    continue
            except ValueError:
                continue
            if resolved in seen_paths or not os.path.isfile(resolved):
                continue
            seen_paths.add(resolved)
            try:
                with open(resolved, "r", encoding="utf-8", errors="replace") as f_art:
                    content: str = f_art.read()
            except OSError:
                continue
            rel_disp: str = os.path.relpath(resolved, base_real).replace("\\", "/")
            artifacts.append(
                {
                    "flag": flag,
                    "path": rel_disp,
                    "filename": os.path.basename(resolved),
                    "content": content,
                }
            )
        return artifacts

    @staticmethod
    def _build_runner_cmd(
        test_script: str,
        is_clip_runner: bool,
        report_path: str,
        coverage_path: str,
        clean_failed: List[str],
        clean_extra: List[str],
    ) -> List[str]:
        """Construit la ligne de commande en imposant --no-clipboard depuis le navigateur."""
        cmd: List[str] = [sys.executable, "-u", test_script]
        skip_flags = ("--clipboard", "--with-clipboard")
        filtered_extra: List[str] = [t for t in clean_extra if t not in skip_flags]
        if is_clip_runner:
            provided: set[str] = {
                t.split("=", 1)[0] for t in filtered_extra if t.startswith("-")
            }
            if "--no-clipboard" not in provided:
                cmd.append("--no-clipboard")
            if "--report-file" not in provided:
                cmd.extend(["--report-file", report_path])
            if "--coverage-file" not in provided:
                cmd.extend(["--coverage-file", coverage_path])
            if clean_failed and "--failed-tests" not in provided:
                cmd.extend(
                    ["--failed-tests", json.dumps(clean_failed, ensure_ascii=False)]
                )
        cmd.extend(filtered_extra)
        return cmd

    def _drain_stdout(
        self, proc: subprocess.Popen[str], live_lines: List[str], project: str = ""
    ) -> None:
        """Lit stdout ligne par ligne via readline() sans tampon de bloc."""
        if proc.stdout is None:
            return
        try:
            while True:
                line: str = proc.stdout.readline()
                if not line:
                    break
                sys.stdout.write(line)
                sys.stdout.flush()
                live_lines.append(line)
                with self._lock:
                    self._state_for(project)["lines"].append(line)
        except (ValueError, OSError):
            pass

    def _run_in_temp_dir(
        self,
        test_script: str,
        target_dir: str,
        clean_failed: List[str],
        clean_extra: List[str],
        project: str = "",
    ) -> Tuple[int, str, str]:
        """Exécute le script de tests dans un répertoire temporaire dédié."""
        env = {
            **os.environ,
            "PYTHONUTF8": "1",
            "PYTHONIOENCODING": "utf-8",
            "PYTHONUNBUFFERED": "1",
            "WATCH_CLIPBOARD_SKIP_STOP": "1",
        }
        if clean_failed:
            env["WATCH_CLIPBOARD_FAILED_TESTS"] = json.dumps(
                clean_failed, ensure_ascii=False
            )
        is_clip: bool = os.path.basename(test_script) in self.CLIP_RUNNERS
        with tempfile.TemporaryDirectory(prefix="watch_clip_tests_") as tmp_dir:
            rep_p = os.path.join(tmp_dir, "compact_report.txt")
            cov_p = os.path.join(tmp_dir, "coverage_report.txt")
            cmd = self._build_runner_cmd(
                test_script, is_clip, rep_p, cov_p, clean_failed, clean_extra
            )
            kw: Dict[str, Any] = {
                "cwd": os.path.realpath(target_dir),
                "env": env,
                "stdin": subprocess.DEVNULL,
                "stdout": subprocess.PIPE,
                "stderr": subprocess.STDOUT,
                "text": True,
                "encoding": "utf-8",
                "errors": "replace",
            }
            if os.name == "nt":
                kw["creationflags"] = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
            else:
                kw["start_new_session"] = True
            proc: subprocess.Popen[str] = subprocess.Popen(cmd, **kw)
            with self._lock:
                self._state_for(project)["proc"] = proc
            timed_out: List[bool] = []
            timer = threading.Timer(
                180.0,
                lambda: (timed_out.append(True), self._terminate_process_tree(proc)),
            )
            timer.daemon = True
            timer.start()
            live_lines: List[str] = []
            try:
                self._drain_stdout(proc, live_lines, project=project)
                rc: int = proc.wait(timeout=10)
            finally:
                timer.cancel()
                with self._lock:
                    st_fin = self._state_for(project)
                    if st_fin.get("proc") is proc:
                        st_fin["proc"] = None
                if proc.stdout is not None:
                    try:
                        proc.stdout.close()
                    except (ValueError, OSError):
                        pass
            if timed_out:
                raise subprocess.TimeoutExpired(cmd=cmd, timeout=180)
            clean_out, uncov_out = read_runner_reports(
                is_clip, live_lines, rep_p, cov_p
            )
            raw_detail: str = "".join(live_lines).strip()
            artifacts = self.collect_user_artifacts(target_dir, clean_extra)
            with self._lock:
                st_res = self._state_for(project)
                st_res["artifacts"] = artifacts
                st_res["raw_output"] = raw_detail
            return rc, clean_out, uncov_out

    def execute_streaming(
        self,
        test_script: str,
        target_dir: str,
        failed_tests: Optional[List[str]] = None,
        extra_args: Optional[List[str]] = None,
        project: str = "",
    ) -> Tuple[int, str, str]:
        """Lance le script de tests, collecte la sortie en direct et lit la couverture."""
        clean_failed = [str(x).strip() for x in (failed_tests or []) if str(x).strip()]
        clean_extra = [str(x).strip() for x in (extra_args or []) if str(x).strip()]
        return self._run_in_temp_dir(
            test_script, target_dir, clean_failed, clean_extra, project=project
        )

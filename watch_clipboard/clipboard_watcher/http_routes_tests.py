# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Gestion des routes HTTP POST déclenchant l'exécution synchrone ou asynchrone des tests.

"""Module http_routes_tests.py."""
import os
import re
import subprocess
import threading
from typing import Any, List, Optional


def is_managed_clip_runner(test_script: str) -> bool:
    """Indique si le script utilise ClipboardTestRunner (--report-file / --coverage-file)."""
    return os.path.basename(test_script) in ("run_tests_clip.py", "run_all_tests.py")


def compute_tests_passed(rc: int, clean_out: str, test_script: str) -> bool:
    """Détermine si la campagne de tests est réussie sans faux positif sur les logs."""
    if rc != 0:
        return False
    if "WARNINGS DÉTECTÉS" in clean_out:
        return False
    if is_managed_clip_runner(test_script):
        return True
    return not bool(re.search(r"(?:ResourceWarning|DeprecationWarning|UserWarning|RuntimeWarning)", clean_out))


def _run_tests_sync(handler: Any, test_script: str, failed_tests: List[str], extra_args: List[str], project: str) -> None:
    """Exécute la suite de tests en mode synchrone et renvoie la réponse HTTP."""
    try:
        rc, clean_out, uncovered_out = handler._execute_tests_streaming(test_script, failed_tests=failed_tests, extra_args=extra_args, project=project)
        passed: bool = compute_tests_passed(rc, clean_out, test_script)
        with handler._test_lock:
            artifacts = list(handler._live_test_state.get("artifacts", []))
            handler._live_test_state.update({"running": False, "passed": passed, "output": clean_out, "uncovered": uncovered_out if passed else "", "error": ""})
        handler._send_json(200, {"ok": True, "passed": passed, "returncode": rc, "output": clean_out, "uncovered": uncovered_out if passed else "", "artifacts": artifacts})
    except subprocess.TimeoutExpired:
        with handler._test_lock:
            handler._live_test_state.update({"running": False, "passed": False, "error": "Délai dépassé (180s) pendant les tests."})
        handler._send_json(504, {"ok": False, "error": "Délai dépassé (180s) pendant les tests."})
    except Exception as exc:
        with handler._test_lock:
            handler._live_test_state.update({"running": False, "passed": False, "error": str(exc)})
        handler._send_json(500, {"ok": False, "error": str(exc)})


def handle_run_tests_route(handler: Any, async_mode: bool) -> None:
    """Valide le lanceur de tests du projet actif et démarre la campagne."""
    body_t = handler._read_json_body()
    project: str = str(body_t.get("project", "")).strip()
    test_script: Optional[str] = handler._resolve_test_runner_path(str(body_t.get("test_runner", "")).strip(), project=project)
    raw_failed = body_t.get("failed_tests")
    failed_tests: List[str] = [str(x).strip() for x in raw_failed if str(x).strip()] if isinstance(raw_failed, list) else []
    raw_extra = body_t.get("extra_args")
    extra_args: List[str] = [str(x).strip() for x in raw_extra if str(x).strip()] if isinstance(raw_extra, list) else []
    if test_script is None:
        handler._send_json(403, {"ok": False, "error": "Chemin du lanceur de tests non autorisé."})
        return
    if not os.path.isfile(test_script):
        handler._send_json(404, {"ok": False, "error": f"Lanceur introuvable : {test_script}"})
        return
    if not handler._test_mgr.try_begin():
        handler._send_json(409, {"ok": False, "error": "Une exécution de tests est déjà en cours."})
        return
    if async_mode:
        threading.Thread(target=handler._run_tests_background, args=(test_script, failed_tests, extra_args, project), daemon=True).start()
        handler._send_json(200, {"ok": True, "started": True})
        return
    _run_tests_sync(handler, test_script, failed_tests, extra_args, project)

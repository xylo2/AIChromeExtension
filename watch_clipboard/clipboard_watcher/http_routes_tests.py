# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Routes HTTP POST déclenchant l'exécution des tests.

"""Module http_routes_tests.py."""

import os
import re
import subprocess
import threading
from typing import Any, List, Optional


def _clean_arg_list(raw_val: Any) -> List[str]:
    """Convertit une liste JSON brute en chaînes non vides."""
    if not isinstance(raw_val, list):
        return []
    cleaned: List[str] = []
    for item in raw_val:
        val: str = str(item).strip()
        if val:
            cleaned.append(val)
    return cleaned


def is_managed_clip_runner(test_script: str) -> bool:
    """Indique si le script utilise ClipboardTestRunner."""
    name: str = os.path.basename(test_script)
    return name in ("run_tests_clip.py", "run_all_tests.py")


def compute_tests_passed(rc: int, clean_out: str, test_script: str) -> bool:
    """Détermine si la campagne de tests est réussie."""
    if rc != 0:
        return False
    if "WARNINGS DÉTECTÉS" in clean_out:
        return False
    if is_managed_clip_runner(test_script):
        return True
    warn_pat = r"(?:ResourceWarning|DeprecationWarning|UserWarning|RuntimeWarning)"
    return not bool(re.search(warn_pat, clean_out))


def _run_tests_sync(
    handler: Any,
    test_script: str,
    failed_tests: List[str],
    extra_args: List[str],
    project: str,
) -> None:
    """Exécute les tests en mode synchrone et répond en HTTP."""
    st = handler._test_mgr._state_for(project)
    try:
        rc, clean_out, uncovered_out = handler._execute_tests_streaming(
            test_script,
            failed_tests=failed_tests,
            extra_args=extra_args,
            project=project,
        )
        passed: bool = compute_tests_passed(rc, clean_out, test_script)
        with handler._test_lock:
            artifacts = list(st.get("artifacts", []))
            st.update(
                {
                    "running": False,
                    "passed": passed,
                    "output": clean_out,
                    "uncovered": uncovered_out if passed else "",
                    "error": "",
                }
            )
        handler._send_json(
            200,
            {
                "ok": True,
                "passed": passed,
                "returncode": rc,
                "output": clean_out,
                "uncovered": uncovered_out if passed else "",
                "artifacts": artifacts,
            },
        )
    except subprocess.TimeoutExpired:
        msg = "Délai dépassé (180s) pendant les tests."
        with handler._test_lock:
            st.update({"running": False, "passed": False, "error": msg})
        handler._send_json(504, {"ok": False, "error": msg})
    except Exception as exc:
        with handler._test_lock:
            st.update({"running": False, "passed": False, "error": str(exc)})
        handler._send_json(500, {"ok": False, "error": str(exc)})


def handle_run_tests_route(handler: Any, async_mode: bool) -> None:
    """Valide le lanceur de tests du projet et démarre la suite."""
    body_t = handler._read_json_body()
    project: str = str(body_t.get("project", "")).strip()
    runner_arg: str = str(body_t.get("test_runner", "")).strip()
    test_script: Optional[str] = handler._resolve_test_runner_path(
        runner_arg, project=project
    )
    failed_tests: List[str] = _clean_arg_list(body_t.get("failed_tests"))
    extra_args: List[str] = _clean_arg_list(body_t.get("extra_args"))
    if test_script is None:
        handler._send_json(
            403,
            {"ok": False, "error": "Chemin du lanceur de tests non autorisé."},
        )
        return
    if not os.path.isfile(test_script):
        handler._send_json(
            404,
            {"ok": False, "error": f"Lanceur introuvable : {test_script}"},
        )
        return
    if not handler._test_mgr.try_begin(project=project):
        handler._send_json(
            409,
            {
                "ok": False,
                "error": "Une exécution de tests est déjà en cours.",
            },
        )
        return
    if async_mode:
        thread = threading.Thread(
            target=handler._run_tests_background,
            args=(test_script, failed_tests, extra_args, project),
            daemon=True,
        )
        thread.start()
        handler._send_json(200, {"ok": True, "started": True})
        return
    _run_tests_sync(handler, test_script, failed_tests, extra_args, project)

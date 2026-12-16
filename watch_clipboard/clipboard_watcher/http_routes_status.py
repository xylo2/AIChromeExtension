# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Construction de la charge JSON /status, /wakeup et inspection CLI."""

import os
import shlex
import sys
from typing import Any, Dict, List, Optional
from clipboard_watcher.build_api import PackageBuildRunner
from clipboard_watcher.script_args_inspector import inspect_python_script_args
from clipboard_watcher.todo_api import find_project_todo_path


def handle_wakeup_get(handler: Any) -> None:
    """Confirme l'identité du service et réinitialise l'inactivité."""
    handler._send_json(
        200,
        {
            "ok": True,
            "status": "ok",
            "service": "watch_clipboard",
            "pid": os.getpid(),
            "port": int(getattr(handler, "server_port", 18765)),
        },
    )


def handle_test_runner_args(handler: Any, params: dict) -> None:
    """Retourne les options CLI découvertes dans le script de tests."""
    custom_runner: str = next(iter(params.get("test_runner", [])), "").strip()
    project: str = next(iter(params.get("project", [])), "").strip()
    test_script: Optional[str] = handler._resolve_test_runner_path(
        custom_runner, project=project
    )
    if not test_script or not os.path.isfile(test_script):
        handler._send_json(
            200, {"ok": True, "script": custom_runner, "args": []}
        )
        return
    args_list = inspect_python_script_args(test_script)
    payload = {
        "ok": True,
        "script": os.path.basename(test_script),
        "args": args_list,
    }
    handler._send_json(200, payload)
def build_assembler_status_fields(asm: Any) -> Dict[str, Any]:
    """Construit la section d'état liée à l'historique et aux verrous."""
    has_prev = asm and hasattr(asm, "list_recent_prev_files")
    has_lock = asm and hasattr(asm, "list_locked_files")
    has_staged = asm and hasattr(asm, "list_recent_staged_files")
    return {
        "last_event": getattr(asm, "last_event", None),
        "recent_events": list(getattr(asm, "recent_events", [])),
        "event_timestamps": dict(getattr(asm, "event_timestamps", {})),
        "prev_files": asm.list_recent_prev_files() if has_prev else [],
        "locked_files": asm.list_locked_files() if has_lock else [],
        "staged_files": asm.list_recent_staged_files() if has_staged else [],
        "processed_headers": list(getattr(asm, "processed_headers", [])),
        "processed_header_counts": dict(
            getattr(asm, "processed_header_counts", {})
        ),
        "processed_seq": int(getattr(asm, "processed_seq", 0)),
        "has_syntax_error": bool(getattr(asm, "last_syntax_error", None)),
        "has_path_error": bool(getattr(asm, "last_path_error", None)),
        "has_header_error": bool(getattr(asm, "last_header_error", None)),
    }


def handle_status_get(handler: Any, params: dict) -> None:
    """Retourne l'état courant du service et des outils du projet."""
    custom_runner: str = next(iter(params.get("test_runner", [])), "")
    project: str = next(iter(params.get("project", [])), "").strip()
    asm = handler.assembler_ref
    if asm is not None and hasattr(asm, "set_active_project"):
        asm.set_active_project(project)
    base_real: str = os.path.realpath(handler.target_dir)
    proj_dir: str = handler._resolve_project_dir(project)
    test_script: Optional[str] = handler._resolve_test_runner_path(
        custom_runner, project=project
    )
    has_tests: bool = bool(test_script and os.path.isfile(test_script))
    rel_proj: str = (
        os.path.relpath(proj_dir, base_real).replace("\\", "/")
        if proj_dir != base_real
        else ""
    )
    build_runner = PackageBuildRunner(
        proj_dir, handler._is_within_allowed_roots, project=project
    )
    build_ok: bool = build_runner.resolve_build_script() is not None
    todo_ok: bool = (
        find_project_todo_path(proj_dir, handler._is_within_allowed_roots)
        is not None
    )
    cmd_parts: List[str] = []
    for arg in [sys.executable, *sys.argv]:
        cmd_parts.append(shlex.quote(arg))
    has_exp = handler._resolve_exporter_package_dir(project=project) is not None
    payload: Dict[str, Any] = {
        "status": "running",
        "service": "watch_clipboard",
        "pid": os.getpid(),
        "port": int(getattr(handler, "server_port", 18765)),
        "target_dir": base_real,
        "active_project": rel_proj,
        "active_project_dir": proj_dir,
        "command": " ".join(cmd_parts),
        "has_run_tests_clip": has_tests,
        "has_exporter": has_exp,
        "has_build_package": build_ok,
        "has_git": handler._find_git_root(project=project) is not None,
        "has_todo": todo_ok,
        "configured_test_runner": custom_runner or handler.default_test_runner,
        "test_runner_path": test_script if has_tests else None,
        **build_assembler_status_fields(asm),
    }
    handler._send_json(200, payload)

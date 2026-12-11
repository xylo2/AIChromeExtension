# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Routage des requêtes HTTP GET et délégation POST du serveur local watch_clipboard.

"""Module http_routes.py."""
import os
import shlex
import sys
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qs, urlparse
from clipboard_watcher.activity_log import GLOBAL_ACTIVITY_LOG, read_stderr_entries
from clipboard_watcher.build_api import PackageBuildRunner
from clipboard_watcher.http_routes_post import handle_post_request  # noqa: F401
from clipboard_watcher.project_resolver import list_workspace_projects
from clipboard_watcher.prompt_templates_api import load_prompt_templates
from clipboard_watcher.script_args_inspector import inspect_python_script_args
from clipboard_watcher.todo_api import (
    discover_project_todo_files,
    find_project_todo_path,
    read_project_todo,
)


def _handle_test_runner_args(handler: Any, params: dict) -> None:
    """Retourne les options CLI découvertes dans le script de tests du projet."""
    custom_runner: str = next(iter(params.get("test_runner", [])), "").strip()
    project: str = next(iter(params.get("project", [])), "").strip()
    test_script: Optional[str] = handler._resolve_test_runner_path(custom_runner, project=project)
    if not test_script or not os.path.isfile(test_script):
        handler._send_json(200, {"ok": True, "script": custom_runner, "args": []})
        return
    args_list = inspect_python_script_args(test_script)
    handler._send_json(200, {"ok": True, "script": os.path.basename(test_script), "args": args_list})


def _build_assembler_status_fields(asm: Any) -> Dict[str, Any]:
    """Construit la section d'état liée à l'historique, aux verrous et aux erreurs."""
    return {
        "last_event": getattr(asm, "last_event", None),
        "recent_events": list(getattr(asm, "recent_events", [])),
        "event_timestamps": dict(getattr(asm, "event_timestamps", {})),
        "prev_files": asm.list_recent_prev_files() if asm and hasattr(asm, "list_recent_prev_files") else [],
        "locked_files": asm.list_locked_files() if asm and hasattr(asm, "list_locked_files") else [],
        "staged_files": asm.list_recent_staged_files() if asm and hasattr(asm, "list_recent_staged_files") else [],
        "processed_headers": list(getattr(asm, "processed_headers", [])),
        "processed_header_counts": dict(getattr(asm, "processed_header_counts", {})),
        "processed_seq": int(getattr(asm, "processed_seq", 0)),
        "has_syntax_error": bool(getattr(asm, "last_syntax_error", None)),
        "has_path_error": bool(getattr(asm, "last_path_error", None)),
        "has_header_error": bool(getattr(asm, "last_header_error", None)),
    }
def _handle_status_get(handler: Any, params: dict) -> None:
    """Retourne l'état courant du service et des outils du projet sélectionné."""
    custom_runner: str = next(iter(params.get("test_runner", [])), "")
    project: str = next(iter(params.get("project", [])), "").strip()
    asm = handler.assembler_ref
    if asm is not None and hasattr(asm, "set_active_project"):
        asm.set_active_project(project)
    base_real: str = os.path.realpath(handler.target_dir)
    proj_dir: str = handler._resolve_project_dir(project)
    test_script: Optional[str] = handler._resolve_test_runner_path(custom_runner, project=project)
    has_tests: bool = bool(test_script and os.path.isfile(test_script))
    rel_proj: str = os.path.relpath(proj_dir, base_real).replace("\\", "/") if proj_dir != base_real else ""
    build_ok: bool = PackageBuildRunner(proj_dir, handler._is_within_allowed_roots, project=project).resolve_build_script() is not None
    todo_ok: bool = find_project_todo_path(proj_dir, handler._is_within_allowed_roots) is not None
    payload: Dict[str, Any] = {
        "status": "running", "service": "watch_clipboard", "pid": os.getpid(),
        "target_dir": base_real, "active_project": rel_proj, "active_project_dir": proj_dir,
        "command": " ".join(shlex.quote(a) for a in [sys.executable, *sys.argv]),
        "has_run_tests_clip": has_tests, "has_exporter": handler._resolve_exporter_package_dir(project=project) is not None,
        "has_build_package": build_ok, "has_git": handler._find_git_root(project=project) is not None,
        "has_todo": todo_ok, "configured_test_runner": custom_runner or handler.default_test_runner,
        "test_runner_path": test_script if has_tests else None,
        **_build_assembler_status_fields(asm),
    }
    handler._send_json(200, payload)


def _parse_offset_param(params: dict) -> int:
    """Extrait l'indice offset entier positif depuis les paramètres d'URL."""
    raw_off: str = next(iter(params.get("offset", ["0"])), "0").strip()
    return max(0, int(raw_off)) if raw_off.isdigit() else 0


def _dispatch_export_or_git_get(handler: Any, path: str, params: dict, project: str) -> bool:
    """Exécute les routes GET d'export, Git et flux de sortie."""
    if path == "/export-folders":
        exp_runner = handler._exporter(project=project)
        handler._send_json(200, {"ok": True, "folders": exp_runner.list_top_folders(), "extras": exp_runner.list_export_extras()})
        return True
    if path == "/export-preview":
        raw_sub: str = next(iter(params.get("subpaths", [])), "").strip()
        subpaths: List[str] = [s.strip() for s in raw_sub.split(",") if s.strip()] if raw_sub else []
        extras: Optional[List[str]] = [s.strip() for s in next(iter(params.get("extras", [])), "").split(",") if s.strip()] if "extras" in params else None
        ok_p, modes_map, err_p = handler._exporter(project=project).preview_all_modes(subpaths=subpaths, extras=extras)
        handler._send_json(200 if ok_p else 500, {"ok": True, "modes": modes_map} if ok_p else {"ok": False, "error": err_p})
        return True
    if path == "/git-status":
        ok_g, entries, err_g = handler._git_status_entries(project=project)
        handler._send_json(200 if ok_g else 400, {"ok": ok_g, "entries": entries, "error": err_g})
        return True
    if path in ("/test-stream", "/build-stream"):
        snap = handler._test_mgr.get_stream_snapshot(_parse_offset_param(params), project=project) if path == "/test-stream" else PackageBuildRunner.get_stream_snapshot(_parse_offset_param(params), project=project)
        handler._send_json(200, snap)
        return True
    return False
def _dispatch_file_or_error_get(handler: Any, path: str, params: dict) -> bool:
    """Exécute les routes GET de lecture de fichiers, diff .prev et erreurs récentes."""
    if path == "/diff-file-prev":
        subj: str = next(iter(params.get("file", [])), "").strip()
        asm = handler.assembler_ref
        if asm is None or not hasattr(asm, "protection"):
            handler._send_json(404, {"ok": False, "error": "Assembleur indisponible."})
            return True
        ok_d, diff_txt, err_d = asm.protection.build_unified_diff(subj, context_lines=2)
        handler._send_json(200 if ok_d else 404, {"ok": True, "file": subj, "diff": diff_txt} if ok_d else {"ok": False, "error": err_d})
        return True
    if path == "/read-file":
        ok, filename, content_or_err = handler._read_saved_file_from_header(next(iter(params.get("header", [])), ""))
        handler._send_json(200 if ok else 404, {"ok": True, "filename": filename, "content": content_or_err} if ok else {"ok": False, "error": content_or_err})
        return True
    err_routes = {"/last-syntax-error": ("syntax_error", "last_syntax_error"), "/last-path-error": ("path_error", "last_path_error"), "/last-header-error": ("header_error", "last_header_error")}
    if path in err_routes:
        key, attr = err_routes[path]
        val = getattr(handler.assembler_ref, attr, None)
        handler._send_json(200, {"ok": bool(val), key: val})
        return True
    return False


def _handle_activity_log_get(handler: Any, params: dict) -> None:
    """Retourne les entrées du journal d'activité (filtrées système + stderr si demandé)."""
    if next(iter(params.get("clear", [])), "").strip() == "1":
        GLOBAL_ACTIVITY_LOG.clear()
    sys_only: bool = next(iter(params.get("system_only", [])), "").strip() == "1"
    entries: List[Dict[str, str]] = GLOBAL_ACTIVITY_LOG.get_entries(system_only=sys_only)
    if sys_only:
        watch_root: str = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        stderr_p: str = os.path.join(watch_root, ".native_host", "watch_clipboard_stderr.log")
        entries = sorted([*entries, *read_stderr_entries(stderr_p)], key=lambda e: e.get("ts", ""))[-100:]
    handler._send_json(200, {"ok": True, "entries": entries})


def _dispatch_get_endpoint(handler: Any, path: str, params: dict, project: str) -> bool:
    """Exécute les routes GET spécialisées et retourne True si la route est traitée."""
    if path == "/activity-log":
        _handle_activity_log_get(handler, params)
        return True
    if path == "/workspace-projects":
        handler._send_json(200, {"ok": True, "root_dir": os.path.realpath(handler.target_dir), "projects": list_workspace_projects(handler.target_dir)})
        return True
    if path == "/prompt-templates":
        proj_dir: str = handler._resolve_project_dir(project)
        items = load_prompt_templates(handler.target_dir, proj_dir, handler._is_within_allowed_roots)
        handler._send_json(200, {"ok": True, "templates": items})
        return True
    if path == "/todo-file":
        proj_dir = handler._resolve_project_dir(project)
        req_file: str = next(iter(params.get("file", [])), "").strip()
        files_list = discover_project_todo_files(proj_dir, handler._is_within_allowed_roots)
        ok_td, td_name, td_content = read_project_todo(proj_dir, handler._is_within_allowed_roots, rel_file=req_file)
        handler._send_json(200 if ok_td else 404, {"ok": True, "filename": td_name, "content": td_content, "files": files_list} if ok_td else {"ok": False, "error": td_content, "files": files_list})
        return True
    if path == "/test-runner-args":
        _handle_test_runner_args(handler, params)
        return True
    return _dispatch_file_or_error_get(handler, path, params) or _dispatch_export_or_git_get(handler, path, params, project)


def handle_get_request(handler: Any) -> None:
    """Traite les routes HTTP GET (statut, projets, relecture, export, git, todo, flux)."""
    if not handler._is_authorized():
        handler._send_json(401, {"error": "unauthorized"})
        return
    parsed = urlparse(handler.path)
    params = parse_qs(parsed.query)
    project: str = next(iter(params.get("project", [])), "").strip()
    if _dispatch_get_endpoint(handler, parsed.path, params, project):
        return
    if parsed.path not in ("/status", "/health", "/"):
        handler._send_json(404, {"error": "not_found"})
        return
    _handle_status_get(handler, params)

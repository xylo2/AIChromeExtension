# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Routage des requêtes HTTP GET et POST du serveur local watch_clipboard.

"""Module http_routes.py."""
import os
import shlex
import signal
import sys
import threading
from typing import Any, List, Optional
from urllib.parse import parse_qs, urlparse
from clipboard_watcher.build_api import PackageBuildRunner
from clipboard_watcher.export_api import ProjectExportRunner
from clipboard_watcher.http_routes_tests import handle_run_tests_route
from clipboard_watcher.project_resolver import list_workspace_projects
from clipboard_watcher.script_args_inspector import inspect_python_script_args
from clipboard_watcher.todo_api import find_project_todo_path, read_project_todo


def _build_runner(handler: Any, project: str = "") -> PackageBuildRunner:
    """Instancie le gestionnaire de build pour le projet actif."""
    proj_dir: str = handler._resolve_project_dir(project)
    return PackageBuildRunner(proj_dir, handler._is_within_allowed_roots)


def _handle_test_runner_args(handler: Any, params: dict) -> None:
    """Retourne les options CLI découvertes dans le script de tests du projet."""
    custom_runner: str = next(iter(params.get("test_runner", [])), "").strip()
    project: str = next(iter(params.get("project", [])), "").strip()
    test_script: Optional[str] = handler._resolve_test_runner_path(custom_runner, project=project)
    if not test_script or not os.path.isfile(test_script):
        handler._send_json(200, {"ok": True, "script": custom_runner, "args": []})
        return
    handler._send_json(200, {"ok": True, "script": os.path.basename(test_script), "args": inspect_python_script_args(test_script)})
def _handle_status_get(handler: Any, params: dict) -> None:
    """Retourne l'état courant du service et des outils du projet sélectionné."""
    custom_runner: str = next(iter(params.get("test_runner", [])), "")
    project: str = next(iter(params.get("project", [])), "").strip()
    if handler.assembler_ref is not None and hasattr(handler.assembler_ref, "set_active_project"):
        handler.assembler_ref.set_active_project(project)
    proj_dir: str = handler._resolve_project_dir(project)
    test_script: Optional[str] = handler._resolve_test_runner_path(custom_runner, project=project)
    has_tests: bool = bool(test_script and os.path.isfile(test_script))
    syn_err = getattr(handler.assembler_ref, "last_syntax_error", None)
    path_err = getattr(handler.assembler_ref, "last_path_error", None)
    has_todo: bool = find_project_todo_path(proj_dir, handler._is_within_allowed_roots) is not None
    handler._send_json(200, {
        "status": "running", "service": "watch_clipboard", "pid": os.getpid(),
        "target_dir": os.path.realpath(handler.target_dir),
        "active_project": os.path.relpath(proj_dir, os.path.realpath(handler.target_dir)).replace("\\", "/") if proj_dir != os.path.realpath(handler.target_dir) else "",
        "active_project_dir": proj_dir,
        "command": " ".join(shlex.quote(a) for a in [sys.executable, *sys.argv]),
        "has_run_tests_clip": has_tests,
        "has_exporter": handler._resolve_exporter_package_dir(project=project) is not None,
        "has_build_package": _build_runner(handler, project=project).resolve_build_script() is not None,
        "has_git": handler._find_git_root(project=project) is not None,
        "has_todo": has_todo,
        "configured_test_runner": custom_runner or handler.default_test_runner,
        "test_runner_path": test_script if has_tests else None,
        "last_event": getattr(handler.assembler_ref, "last_event", None),
        "recent_events": list(getattr(handler.assembler_ref, "recent_events", [])),
        "has_syntax_error": bool(syn_err),
        "has_path_error": bool(path_err),
    })


def _parse_offset_param(params: dict) -> int:
    """Extrait l'indice offset entier positif depuis les paramètres d'URL."""
    raw_off: str = next(iter(params.get("offset", ["0"])), "0").strip()
    return max(0, int(raw_off)) if raw_off.isdigit() else 0


def _dispatch_export_or_git_get(handler: Any, path: str, params: dict, project: str) -> bool:
    """Exécute les routes GET d'export, Git et flux de sortie."""
    if path == "/export-folders":
        handler._send_json(200, {"ok": True, "folders": handler._exporter(project=project).list_top_folders()})
        return True
    if path == "/export-preview":
        raw_sub: str = next(iter(params.get("subpaths", [])), "").strip()
        subpaths: List[str] = [s.strip() for s in raw_sub.split(",") if s.strip()] if raw_sub else []
        ok_p, modes_map, err_p = handler._exporter(project=project).preview_all_modes(subpaths=subpaths)
        handler._send_json(200 if ok_p else 500, {"ok": True, "modes": modes_map} if ok_p else {"ok": False, "error": err_p})
        return True
    if path == "/git-status":
        ok_g, entries, err_g = handler._git_status_entries(project=project)
        handler._send_json(200 if ok_g else 400, {"ok": ok_g, "entries": entries, "error": err_g})
        return True
    if path in ("/test-stream", "/build-stream"):
        snap = handler._test_mgr.get_stream_snapshot(_parse_offset_param(params)) if path == "/test-stream" else PackageBuildRunner.get_stream_snapshot(_parse_offset_param(params))
        handler._send_json(200, snap)
        return True
    return False


def _dispatch_get_endpoint(handler: Any, path: str, params: dict, project: str) -> bool:
    """Exécute les routes GET spécialisées et retourne True si la route est traitée."""
    if path == "/workspace-projects":
        handler._send_json(200, {"ok": True, "root_dir": os.path.realpath(handler.target_dir), "projects": list_workspace_projects(handler.target_dir)})
        return True
    if path == "/todo-file":
        ok_td, td_name, td_content = read_project_todo(handler._resolve_project_dir(project), handler._is_within_allowed_roots)
        handler._send_json(200 if ok_td else 404, {"ok": True, "filename": td_name, "content": td_content} if ok_td else {"ok": False, "error": td_content})
        return True
    if path == "/test-runner-args":
        _handle_test_runner_args(handler, params)
        return True
    if path == "/read-file":
        ok, filename, content_or_err = handler._read_saved_file_from_header(next(iter(params.get("header", [])), ""))
        handler._send_json(200 if ok else 404, {"ok": True, "filename": filename, "content": content_or_err} if ok else {"ok": False, "error": content_or_err})
        return True
    if path == "/last-syntax-error":
        syn_err = getattr(handler.assembler_ref, "last_syntax_error", None)
        handler._send_json(200, {"ok": bool(syn_err), "syntax_error": syn_err})
        return True
    if path == "/last-path-error":
        path_err = getattr(handler.assembler_ref, "last_path_error", None)
        handler._send_json(200, {"ok": bool(path_err), "path_error": path_err})
        return True
    return _dispatch_export_or_git_get(handler, path, params, project)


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
def _handle_post_build_or_export(handler: Any, path: str) -> bool:
    """Traite les routes POST liées au build de package et à l'export projet."""
    if path == "/build-package":
        body_b = handler._read_json_body()
        ok_b, out_or_err, code_b = _build_runner(handler, project=str(body_b.get("project", "")).strip()).run_build()
        handler._send_json(code_b, {"ok": True, "output": out_or_err} if ok_b else {"ok": False, "error": out_or_err})
        return True
    if path == "/build-package-start":
        body_bs = handler._read_json_body()
        ok_bs, err_bs, code_bs = _build_runner(handler, project=str(body_bs.get("project", "")).strip()).start_streaming()
        handler._send_json(code_bs, {"ok": True, "started": True} if ok_bs else {"ok": False, "error": err_bs})
        return True
    if path == "/build-package-stop":
        handler._drain_unread_body()
        ok_st, msg_st = PackageBuildRunner.stop_build()
        handler._send_json(200 if ok_st else 409, {"ok": ok_st, "stopped": ok_st, "message": msg_st} if ok_st else {"ok": False, "error": msg_st})
        return True
    if path == "/export-project":
        body_e = handler._read_json_body()
        proj_e: str = str(body_e.get("project", "")).strip()
        export_mode: str = ProjectExportRunner.normalize_mode(str(body_e.get("mode", "full")))
        subpaths: List[str] = [str(x) for x in body_e.get("subpaths")] if isinstance(body_e.get("subpaths"), list) else []
        ok, filename, payload_or_err, count = handler._run_project_export(mode=export_mode, subpaths=subpaths, project=proj_e)
        est_tokens: int = ProjectExportRunner.estimate_tokens(payload_or_err) if ok else 0
        handler._send_json(200 if ok else 500, {"ok": ok, "filename": filename, "content": payload_or_err, "file_count": count, "estimated_tokens": est_tokens, "mode": export_mode} if ok else {"ok": False, "error": payload_or_err})
        return True
    return False


def _handle_post_git(handler: Any, path: str) -> bool:
    """Traite les routes POST liées aux opérations Git (diff, commit, push)."""
    if path == "/git-diff":
        body_g = handler._read_json_body()
        proj_g: str = str(body_g.get("project", "")).strip()
        selected_files: List[str] = [str(x) for x in body_g.get("files")] if isinstance(body_g.get("files"), list) else []
        ok_d, diff_txt, err_d = handler._git_diff_selected(selected_files, project=proj_g)
        handler._send_json(200 if ok_d else 400, {"ok": True, "filename": "git_changes.diff.txt", "content": diff_txt, "diff": diff_txt, "file_count": len(selected_files), "estimated_tokens": ProjectExportRunner.estimate_tokens(diff_txt)} if ok_d else {"ok": False, "error": err_d})
        return True
    if path == "/git-commit":
        body_c = handler._read_json_body()
        proj_c: str = str(body_c.get("project", "")).strip()
        files_c: List[str] = [str(x) for x in body_c.get("files")] if isinstance(body_c.get("files"), list) else []
        ok_c, out_c = handler._git_commit_and_push(str(body_c.get("action", "commit")).strip(), str(body_c.get("message", "")), files_c, project=proj_c)
        handler._send_json(200 if ok_c else 400, {"ok": ok_c, "output": out_c} if ok_c else {"ok": False, "error": out_c})
        return True
    if path == "/git-push":
        body_p = handler._read_json_body()
        proj_p: str = str(body_p.get("project", "")).strip()
        ok_p, out_p = handler._git_commit_and_push("push", remote=str(body_p.get("remote", "origin")), branch=str(body_p.get("branch", "")), project=proj_p)
        handler._send_json(200 if ok_p else 400, {"ok": ok_p, "output": out_p} if ok_p else {"ok": False, "error": out_p})
        return True
    return False


def handle_post_request(handler: Any) -> None:
    """Traite les routes HTTP POST (arrêt, build, export, git et exécution de tests)."""
    if not handler._is_authorized():
        handler._drain_unread_body()
        handler._send_json(401, {"ok": False, "error": "unauthorized"})
        return
    path: str = urlparse(handler.path).path
    if path == "/shutdown":
        handler._drain_unread_body()
        handler._send_json(200, {"status": "stopping", "pid": os.getpid()})
        threading.Timer(0.15, lambda: os.kill(os.getpid(), signal.SIGINT)).start()
        return
    if _handle_post_build_or_export(handler, path) or _handle_post_git(handler, path):
        return
    if path == "/run-tests-stop":
        handler._drain_unread_body()
        ok_st, msg_st = handler._test_mgr.stop()
        handler._send_json(200 if ok_st else 409, {"ok": ok_st, "stopped": ok_st, "message": msg_st} if ok_st else {"ok": False, "error": msg_st})
        return
    if path in ("/run-tests", "/run-tests-start"):
        handle_run_tests_route(handler, path == "/run-tests-start")
        return
    handler._drain_unread_body()
    handler._send_json(404, {"error": "not_found"})

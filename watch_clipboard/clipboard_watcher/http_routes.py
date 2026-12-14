# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Routage des requêtes HTTP GET et délégation POST du serveur local.

"""Module http_routes.py."""
import os
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qs, urlparse
from clipboard_watcher.activity_log import (
    GLOBAL_ACTIVITY_LOG,
    read_stderr_entries,
)
from clipboard_watcher.build_api import PackageBuildRunner
from clipboard_watcher.http_routes_post import (  # noqa: F401
    handle_post_request,
)
from clipboard_watcher.http_routes_status import (
    handle_status_get,
    handle_test_runner_args,
)
from clipboard_watcher.project_resolver import list_workspace_projects
from clipboard_watcher.prompt_templates_api import load_prompt_templates
from clipboard_watcher.todo_api import (
    discover_project_todo_files,
    read_project_todo,
)

_STDERR_CLEAR_OFFSETS: Dict[str, int] = {}

def _split_csv_param(raw_val: str) -> List[str]:
    """Découpe un paramètre CSV en ignorant les éléments vides."""
    items: List[str] = []
    for part in raw_val.split(","):
        cleaned: str = part.strip()
        if cleaned:
            items.append(cleaned)
    return items

def _parse_offset_param(params: dict) -> int:
    """Extrait l'indice offset entier positif depuis les paramètres."""
    raw_off: str = next(iter(params.get("offset", ["0"])), "0").strip()
    return max(0, int(raw_off)) if raw_off.isdigit() else 0

def _handle_export_preview_get(
    handler: Any, params: dict, project: str
) -> None:
    """Calcule et retourne l'aperçu d'export par mode."""
    raw_sub: str = next(iter(params.get("subpaths", [])), "").strip()
    subpaths: List[str] = _split_csv_param(raw_sub) if raw_sub else []
    raw_ext: str = next(iter(params.get("extras", [])), "")
    extras: Optional[List[str]] = (
        _split_csv_param(raw_ext) if "extras" in params else None
    )
    exp_runner = handler._exporter(project=project)
    ok_p, modes_map, err_p = exp_runner.preview_all_modes(
        subpaths=subpaths, extras=extras
    )
    body = (
        {"ok": True, "modes": modes_map}
        if ok_p
        else {"ok": False, "error": err_p}
    )
    handler._send_json(200 if ok_p else 500, body)
def _dispatch_export_or_git_get(
    handler: Any, path: str, params: dict, project: str
) -> bool:
    """Exécute les routes GET d'export, Git et flux de sortie."""
    if path == "/export-folders":
        exp_runner = handler._exporter(project=project)
        handler._send_json(
            200,
            {
                "ok": True,
                "folders": exp_runner.list_top_folders(),
                "extras": exp_runner.list_export_extras(),
            },
        )
        return True
    if path == "/export-preview":
        _handle_export_preview_get(handler, params, project)
        return True
    if path == "/git-status":
        ok_g, entries, err_g = handler._git_status_entries(project=project)
        handler._send_json(
            200 if ok_g else 400,
            {"ok": ok_g, "entries": entries, "error": err_g},
        )
        return True
    if path in ("/test-stream", "/build-stream"):
        offset: int = _parse_offset_param(params)
        if path == "/test-stream":
            snap = handler._test_mgr.get_stream_snapshot(
                offset, project=project
            )
        else:
            snap = PackageBuildRunner.get_stream_snapshot(
                offset, project=project
            )
        handler._send_json(200, snap)
        return True
    return False

def _dispatch_file_or_error_get(
    handler: Any, path: str, params: dict
) -> bool:
    """Exécute les routes GET de lecture, diff .prev et erreurs."""
    if path == "/diff-file-prev":
        subj: str = next(iter(params.get("file", [])), "").strip()
        asm = handler.assembler_ref
        if asm is None or not hasattr(asm, "protection"):
            handler._send_json(
                404, {"ok": False, "error": "Assembleur indisponible."}
            )
            return True
        ok_d, diff_txt, err_d = asm.protection.build_unified_diff(
            subj, context_lines=2
        )
        body = (
            {"ok": True, "file": subj, "diff": diff_txt}
            if ok_d
            else {"ok": False, "error": err_d}
        )
        handler._send_json(200 if ok_d else 404, body)
        return True
    if path == "/read-file":
        hdr: str = next(iter(params.get("header", [])), "")
        ok, filename, content_or_err = (
            handler._read_saved_file_from_header(hdr)
        )
        body = (
            {"ok": True, "filename": filename, "content": content_or_err}
            if ok
            else {"ok": False, "error": content_or_err}
        )
        handler._send_json(200 if ok else 404, body)
        return True
    err_routes = {
        "/last-syntax-error": ("syntax_error", "last_syntax_error"),
        "/last-path-error": ("path_error", "last_path_error"),
        "/last-header-error": ("header_error", "last_header_error"),
    }
    if path in err_routes:
        key, attr = err_routes[path]
        val = getattr(handler.assembler_ref, attr, None)
        handler._send_json(200, {"ok": bool(val), key: val})
        return True
    return False
def _read_unseen_stderr(stderr_p: str, clear_requested: bool) -> List[Dict[str, str]]:
    """Lit uniquement les entrées stderr postérieures au dernier clear=1."""
    try:
        file_size: int = os.path.getsize(stderr_p) if os.path.isfile(stderr_p) else 0
    except OSError:
        file_size = 0
    prev_off: int = _STDERR_CLEAR_OFFSETS.get(stderr_p, 0)
    if file_size < prev_off:
        prev_off = 0
        _STDERR_CLEAR_OFFSETS[stderr_p] = 0
    if clear_requested:
        _STDERR_CLEAR_OFFSETS[stderr_p] = file_size
        return []
    if file_size <= prev_off or not os.path.isfile(stderr_p):
        return []
    try:
        with open(stderr_p, "rb") as f_bin:
            f_bin.seek(prev_off)
            tail_txt: str = f_bin.read().decode("utf-8", errors="replace")
    except OSError:
        return []
    items: List[Dict[str, str]] = []
    for raw_ln in tail_txt.splitlines():
        line: str = raw_ln.strip()
        if not line or (line.startswith("[") and "] START " in line):
            continue
        is_dated: bool = len(line) >= 21 and line.startswith("[20")
        ts_val: str = line[12:20] if is_dated else "--:--:--"
        items.append({"ts": ts_val, "category": "STDERR", "message": line})
    return items[-20:]

def _handle_activity_log_get(handler: Any, params: dict) -> None:
    """Retourne les entrées du journal d'activité."""
    clear_req: bool = next(iter(params.get("clear", [])), "").strip() == "1"
    if clear_req:
        GLOBAL_ACTIVITY_LOG.clear()
    sys_only: bool = (
        next(iter(params.get("system_only", [])), "").strip() == "1"
    )
    entries: List[Dict[str, str]] = GLOBAL_ACTIVITY_LOG.get_entries(
        system_only=sys_only
    )
    if sys_only:
        watch_root: str = os.path.dirname(
            os.path.dirname(os.path.abspath(__file__))
        )
        stderr_p: str = os.path.join(
            watch_root, ".native_host", "watch_clipboard_stderr.log"
        )
        tail_entries = _read_unseen_stderr(stderr_p, clear_req)
        merged = [*entries, *tail_entries]
        entries = sorted(merged, key=lambda e: e.get("ts", ""))[-100:]
    handler._send_json(200, {"ok": True, "entries": entries})

def _dispatch_get_endpoint(
    handler: Any, path: str, params: dict, project: str
) -> bool:
    """Exécute les routes GET spécialisées."""
    if path == "/activity-log":
        _handle_activity_log_get(handler, params)
        return True
    if path == "/workspace-projects":
        root_real: str = os.path.realpath(handler.target_dir)
        projects = list_workspace_projects(handler.target_dir)
        handler._send_json(
            200, {"ok": True, "root_dir": root_real, "projects": projects}
        )
        return True
    if path == "/prompt-templates":
        proj_dir: str = handler._resolve_project_dir(project)
        items = load_prompt_templates(
            handler.target_dir, proj_dir, handler._is_within_allowed_roots
        )
        handler._send_json(200, {"ok": True, "templates": items})
        return True
    if path == "/todo-file":
        proj_dir = handler._resolve_project_dir(project)
        req_file: str = next(iter(params.get("file", [])), "").strip()
        files_list = discover_project_todo_files(
            proj_dir, handler._is_within_allowed_roots
        )
        ok_td, td_name, td_content = read_project_todo(
            proj_dir, handler._is_within_allowed_roots, rel_file=req_file
        )
        body = (
            {
                "ok": True, "filename": td_name,
                "content": td_content, "files": files_list,
            }
            if ok_td
            else {"ok": False, "error": td_content, "files": files_list}
        )
        handler._send_json(200 if ok_td else 404, body)
        return True
    if path == "/test-runner-args":
        handle_test_runner_args(handler, params)
        return True
    return _dispatch_file_or_error_get(
        handler, path, params
    ) or _dispatch_export_or_git_get(handler, path, params, project)

def handle_get_request(handler: Any) -> None:
    """Traite les routes HTTP GET du serveur local."""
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
    handle_status_get(handler, params)

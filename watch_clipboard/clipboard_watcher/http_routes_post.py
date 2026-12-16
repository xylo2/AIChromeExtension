# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Routage des requêtes HTTP POST du serveur local watch_clipboard."""

import os
import signal
import threading
from typing import Any, List, Optional
from urllib.parse import urlparse
from clipboard_watcher.build_api import PackageBuildRunner
from clipboard_watcher.export_api import ProjectExportRunner
from clipboard_watcher.http_routes_files import handle_post_file_event
from clipboard_watcher.http_routes_tests import handle_run_tests_route
from clipboard_watcher.journal_api import apply_journal_entry_to_file


def _force_shutdown_process() -> None:
    """Force la sortie propre du démon pour libérer le port HTTP."""
    try:
        os.kill(os.getpid(), signal.SIGINT)
        return
    except Exception:
        pass
    os._exit(0)


def _reply_result(
    handler: Any,
    ok: bool,
    ok_payload: dict,
    err_msg: str,
    ok_code: int = 200,
    err_code: int = 400,
) -> None:
    """Envoie une réponse JSON uniforme en succès ou en erreur."""
    body = ok_payload if ok else {"ok": False, "error": err_msg}
    handler._send_json(ok_code if ok else err_code, body)


def _handle_export_project_route(handler: Any) -> None:
    """Exécute POST /export-project et renvoie le contenu estimé."""
    body = handler._read_json_body()
    proj = str(body.get("project", "")).strip()
    mode = ProjectExportRunner.normalize_mode(str(body.get("mode", "full")))
    raw_sub = body.get("subpaths")
    subs: List[str] = (
        [str(x) for x in raw_sub] if isinstance(raw_sub, list) else []
    )
    raw_ext = body.get("extras")
    extras: Optional[List[str]] = (
        [str(x) for x in raw_ext] if isinstance(raw_ext, list) else None
    )
    ok, fname, txt, count = handler._run_project_export(
        mode=mode, subpaths=subs, project=proj, extras=extras
    )
    est = ProjectExportRunner.estimate_tokens(txt) if ok else 0
    ok_body = {
        "ok": ok,
        "filename": fname,
        "content": txt,
        "file_count": count,
        "estimated_tokens": est,
        "mode": mode,
    }
    _reply_result(handler, ok, ok_body, txt, 200, 500)
def _handle_post_build_or_export(handler: Any, path: str) -> bool:
    """Traite les routes POST liées au build et à l'export projet."""
    if path == "/build-package":
        body = handler._read_json_body()
        proj = str(body.get("project", "")).strip()
        proj_dir = handler._resolve_project_dir(proj)
        runner = PackageBuildRunner(
            proj_dir, handler._is_within_allowed_roots, project=proj
        )
        ok_b, out_b, code_b = runner.run_build()
        _reply_result(
            handler, ok_b, {"ok": True, "output": out_b}, out_b, code_b, code_b
        )
        return True
    if path == "/build-package-start":
        body = handler._read_json_body()
        proj = str(body.get("project", "")).strip()
        proj_dir = handler._resolve_project_dir(proj)
        runner = PackageBuildRunner(
            proj_dir, handler._is_within_allowed_roots, project=proj
        )
        ok_s, err_s, code_s = runner.start_streaming()
        _reply_result(
            handler, ok_s, {"ok": True, "started": True}, err_s, code_s, code_s
        )
        return True
    if path == "/build-package-stop":
        proj = str(handler._read_json_body().get("project", "")).strip()
        ok_st, msg_st = PackageBuildRunner.stop_build(project=proj)
        ok_body = {"ok": ok_st, "stopped": ok_st, "message": msg_st}
        _reply_result(handler, ok_st, ok_body, msg_st, 200, 409)
        return True
    if path == "/export-project":
        _handle_export_project_route(handler)
        return True
    return False

def _handle_journal_entry_route(handler: Any) -> bool:
    """Insère une entrée de session dans JOURNAL_REORIENTATIONS_IA.md."""
    body = handler._read_json_body()
    proj = str(body.get("project", "")).strip()
    raw_entry = str(body.get("entry", body.get("content", ""))).strip()
    j_path = os.path.join(
        handler._resolve_project_dir("tools"), "JOURNAL_REORIENTATIONS_IA.md"
    )
    if not os.path.isfile(j_path):
        j_path = os.path.join(
            handler._resolve_project_dir(proj), "JOURNAL_REORIENTATIONS_IA.md"
        )
    ok_j, meta_j, err_j = apply_journal_entry_to_file(j_path, raw_entry)
    _reply_result(handler, ok_j, {"ok": True, **meta_j}, err_j)
    return True

def _handle_git_diff_or_context(handler: Any, path: str) -> None:
    """Traite POST /git-diff et POST /git-commit-context."""
    body = handler._read_json_body()
    proj = str(body.get("project", "")).strip()
    raw_files = body.get("files")
    sel: List[str] = (
        [str(x) for x in raw_files] if isinstance(raw_files, list) else []
    )
    if path == "/git-commit-context":
        ok_c, ctx, err_c = handler._git_ops(proj).build_commit_context_bundle(
            sel or None
        )
        est = ProjectExportRunner.estimate_tokens(ctx)
        ok_body = {
            "ok": True,
            "filename": "git_commit_context.txt",
            "content": ctx,
            "estimated_tokens": est,
        }
        _reply_result(handler, ok_c, ok_body, err_c)
        return
    if sel and hasattr(handler, "_git_repair_and_read"):
        handler._git_repair_and_read(sel, project=proj)
    ok_d, diff, err_d = handler._git_diff_selected(sel, project=proj)
    ok_body = {
        "ok": True,
        "filename": "git_changes.diff.txt",
        "content": diff,
        "diff": diff,
        "file_count": len(sel),
        "estimated_tokens": ProjectExportRunner.estimate_tokens(diff),
    }
    _reply_result(handler, ok_d, ok_body, err_d)

def _handle_post_git(handler: Any, path: str) -> bool:
    """Traite les routes POST Git (diff, contexte, commit, push, journal)."""
    if path in ("/git-diff", "/git-commit-context"):
        _handle_git_diff_or_context(handler, path)
        return True
    if path == "/git-commit":
        body = handler._read_json_body()
        proj = str(body.get("project", "")).strip()
        raw_fc = body.get("files")
        files_c = [str(x) for x in raw_fc] if isinstance(raw_fc, list) else []
        act = str(body.get("action", "commit")).strip()
        ok_c, out_c = handler._git_commit_and_push(
            act, str(body.get("message", "")), files_c, project=proj
        )
        _reply_result(handler, ok_c, {"ok": ok_c, "output": out_c}, out_c)
        return True
    if path == "/git-push":
        body = handler._read_json_body()
        proj = str(body.get("project", "")).strip()
        remote = str(body.get("remote", "origin"))
        ok_p, out_p = handler._git_commit_and_push(
            "push",
            remote=remote,
            branch=str(body.get("branch", "")),
            project=proj,
        )
        ci_url = handler._git_ops(proj).resolve_ci_url(remote) if ok_p else ""
        _reply_result(
            handler, ok_p, {"ok": ok_p, "output": out_p, "ci_url": ci_url}, out_p
        )
        return True
    if path == "/journal-entry":
        return _handle_journal_entry_route(handler)
    return False

def handle_post_request(handler: Any) -> None:
    """Traite les routes HTTP POST du serveur local watch_clipboard."""
    touch_fn = getattr(handler, "touch_activity_fn", None)
    if callable(touch_fn):
        touch_fn()
    if not handler._is_authorized():
        handler._drain_unread_body()
        handler._send_json(401, {"ok": False, "error": "unauthorized"})
        return
    path: str = urlparse(handler.path).path
    if path == "/shutdown":
        handler._drain_unread_body()
        handler._send_json(200, {"status": "stopping", "pid": os.getpid()})
        threading.Timer(0.08, _force_shutdown_process).start()
        return
    handled = (
        _handle_post_build_or_export(handler, path)
        or _handle_post_git(handler, path)
        or handle_post_file_event(handler, path)
    )
    if handled:
        return
    if path == "/run-tests-stop":
        proj = str(handler._read_json_body().get("project", "")).strip()
        ok_st, msg_st = handler._test_mgr.stop(project=proj)
        ok_body = {"ok": ok_st, "stopped": ok_st, "message": msg_st}
        _reply_result(handler, ok_st, ok_body, msg_st, 200, 409)
        return
    if path in ("/run-tests", "/run-tests-start"):
        handle_run_tests_route(handler, path == "/run-tests-start")
        return
    handler._drain_unread_body()
    handler._send_json(404, {"error": "not_found"})

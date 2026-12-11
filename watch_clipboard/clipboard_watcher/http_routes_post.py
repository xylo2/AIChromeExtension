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
from clipboard_watcher.file_request_resolver import RequestedFilesResolver
from clipboard_watcher.http_routes_tests import handle_run_tests_route
from clipboard_watcher.journal_api import apply_journal_entry_to_file
from clipboard_watcher.todo_api import write_project_todo


def _force_shutdown_process() -> None:
    """Force la sortie immédiate et propre du démon pour libérer le port HTTP."""
    try:
        os.kill(os.getpid(), signal.SIGINT)
    except Exception:
        pass
    os._exit(0)


def _handle_post_build_or_export(handler: Any, path: str) -> bool:
    """Traite les routes POST liées au build de package et à l'export projet."""
    if path == "/build-package":
        body_b = handler._read_json_body()
        proj_b: str = str(body_b.get("project", "")).strip()
        ok_b, out_or_err, code_b = PackageBuildRunner(handler._resolve_project_dir(proj_b), handler._is_within_allowed_roots, project=proj_b).run_build()
        handler._send_json(code_b, {"ok": True, "output": out_or_err} if ok_b else {"ok": False, "error": out_or_err})
        return True
    if path == "/build-package-start":
        body_bs = handler._read_json_body()
        proj_bs: str = str(body_bs.get("project", "")).strip()
        ok_bs, err_bs, code_bs = PackageBuildRunner(handler._resolve_project_dir(proj_bs), handler._is_within_allowed_roots, project=proj_bs).start_streaming()
        handler._send_json(code_bs, {"ok": True, "started": True} if ok_bs else {"ok": False, "error": err_bs})
        return True
    if path == "/build-package-stop":
        body_st = handler._read_json_body()
        proj_st: str = str(body_st.get("project", "")).strip()
        ok_st, msg_st = PackageBuildRunner.stop_build(project=proj_st)
        handler._send_json(200 if ok_st else 409, {"ok": ok_st, "stopped": ok_st, "message": msg_st} if ok_st else {"ok": False, "error": msg_st})
        return True
    if path == "/export-project":
        body_e = handler._read_json_body()
        proj_e: str = str(body_e.get("project", "")).strip()
        export_mode: str = ProjectExportRunner.normalize_mode(str(body_e.get("mode", "full")))
        subpaths: List[str] = [str(x) for x in body_e.get("subpaths")] if isinstance(body_e.get("subpaths"), list) else []
        extras: Optional[List[str]] = [str(x) for x in body_e.get("extras")] if isinstance(body_e.get("extras"), list) else None
        ok, filename, payload_or_err, count = handler._run_project_export(mode=export_mode, subpaths=subpaths, project=proj_e, extras=extras)
        est_tokens: int = ProjectExportRunner.estimate_tokens(payload_or_err) if ok else 0
        handler._send_json(200 if ok else 500, {"ok": ok, "filename": filename, "content": payload_or_err, "file_count": count, "estimated_tokens": est_tokens, "mode": export_mode} if ok else {"ok": False, "error": payload_or_err})
        return True
    return False
def _handle_journal_entry_route(handler: Any) -> bool:
    """Insère de façon idempotente une entrée de session dans JOURNAL_REORIENTATIONS_IA.md."""
    body_j = handler._read_json_body()
    proj_j: str = str(body_j.get("project", "")).strip()
    raw_entry: str = str(body_j.get("entry", body_j.get("content", ""))).strip()
    tools_dir: str = handler._resolve_project_dir("tools")
    j_path: str = os.path.join(tools_dir, "JOURNAL_REORIENTATIONS_IA.md")
    if not os.path.isfile(j_path):
        j_path = os.path.join(handler._resolve_project_dir(proj_j), "JOURNAL_REORIENTATIONS_IA.md")
    ok_j, meta_j, err_j = apply_journal_entry_to_file(j_path, raw_entry)
    handler._send_json(200 if ok_j else 400, {"ok": True, **meta_j} if ok_j else {"ok": False, "error": err_j})
    return True


def _handle_post_git(handler: Any, path: str) -> bool:
    """Traite les routes POST liées aux opérations Git (diff, contexte commit, commit, push)."""
    if path in ("/git-diff", "/git-commit-context"):
        body_g = handler._read_json_body()
        proj_g: str = str(body_g.get("project", "")).strip()
        selected_files: List[str] = [str(x) for x in body_g.get("files")] if isinstance(body_g.get("files"), list) else []
        if path == "/git-commit-context":
            ok_c, ctx_txt, err_c = handler._git_ops(proj_g).build_commit_context_bundle(selected_files or None)
            handler._send_json(200 if ok_c else 400, {"ok": True, "filename": "git_commit_context.txt", "content": ctx_txt, "estimated_tokens": ProjectExportRunner.estimate_tokens(ctx_txt)} if ok_c else {"ok": False, "error": err_c})
            return True
        if selected_files and hasattr(handler, "_git_repair_and_read"):
            handler._git_repair_and_read(selected_files, project=proj_g)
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
        remote_p: str = str(body_p.get("remote", "origin"))
        ok_p, out_p = handler._git_commit_and_push("push", remote=remote_p, branch=str(body_p.get("branch", "")), project=proj_p)
        ci_url: str = handler._git_ops(proj_p).resolve_ci_url(remote_p) if ok_p else ""
        handler._send_json(200 if ok_p else 400, {"ok": ok_p, "output": out_p, "ci_url": ci_url} if ok_p else {"ok": False, "error": out_p})
        return True
    if path == "/journal-entry":
        return _handle_journal_entry_route(handler)
    return False
def _handle_restore_or_lock(handler: Any, path: str) -> bool:
    """Gère la restauration .prev et le verrouillage manuel 🔒/🔓."""
    if path not in ("/restore-file-prev", "/toggle-file-lock"):
        return False
    body = handler._read_json_body()
    subj: str = str(body.get("file", body.get("subject", ""))).strip()
    asm = handler.assembler_ref
    if asm is None or not hasattr(asm, "protection"):
        handler._send_json(400, {"ok": False, "error": "Assembleur indisponible."})
        return True
    if path == "/restore-file-prev":
        ok_op, msg_op = asm.protection.restore_from_prev(subj, assembler=asm)
        locked_state: bool = asm.protection.is_locked(subj)
    else:
        ok_op, locked_state, msg_op = asm.protection.toggle_lock(subj, assembler=asm)
    prev_files: List[str] = asm.list_recent_prev_files() if hasattr(asm, "list_recent_prev_files") else []
    locked_files: List[str] = asm.list_locked_files() if hasattr(asm, "list_locked_files") else []
    staged_files: List[str] = asm.list_recent_staged_files() if hasattr(asm, "list_recent_staged_files") else []
    handler._send_json(200 if ok_op else 400, {"ok": ok_op, "locked": locked_state, "message": msg_op, "error": "" if ok_op else msg_op, "last_event": getattr(asm, "last_event", None), "recent_events": list(getattr(asm, "recent_events", [])), "prev_files": prev_files, "locked_files": locked_files, "staged_files": staged_files})
    return True


def _handle_post_file_event(handler: Any, path: str) -> bool:
    """Traite la sauvegarde TODO, la restauration/verrou, la résolution IA et reset/ignore."""
    if _handle_restore_or_lock(handler, path):
        return True
    if path == "/resolve-requested-files":
        body_rq = handler._read_json_body()
        raw_paths = body_rq.get("paths")
        candidates: List[str] = [str(p) for p in raw_paths] if isinstance(raw_paths, list) else []
        proj_rq: str = str(body_rq.get("project", "")).strip()
        include_tests: bool = bool(body_rq.get("include_tests", False))
        proj_dir: str = handler._resolve_project_dir(proj_rq)
        resolver = RequestedFilesResolver(handler.target_dir, proj_dir, handler._is_within_allowed_roots)
        result = resolver.resolve_and_bundle(candidates, include_tests=include_tests)
        result["filename"] = "requested_files.txt"
        result["estimated_tokens"] = ProjectExportRunner.estimate_tokens(result.get("content", ""))
        handler._send_json(200, result)
        return True
    if path == "/process-clipboard":
        raw_text: str = str(handler._read_json_body().get("text", ""))
        updated: int = handler.assembler_ref.process_text(raw_text) if handler.assembler_ref is not None and raw_text else 0
        handler._send_json(200, {"ok": True, "updated": updated, "last_event": getattr(handler.assembler_ref, "last_event", None), "recent_events": list(getattr(handler.assembler_ref, "recent_events", [])), "processed_headers": list(getattr(handler.assembler_ref, "processed_headers", [])), "processed_header_counts": dict(getattr(handler.assembler_ref, "processed_header_counts", {})), "processed_seq": int(getattr(handler.assembler_ref, "processed_seq", 0))})
        return True
    if path == "/todo-file":
        body_td = handler._read_json_body()
        ok_td, td_name, msg_td = write_project_todo(handler._resolve_project_dir(str(body_td.get("project", "")).strip()), str(body_td.get("content", "")), handler._is_within_allowed_roots, rel_file=str(body_td.get("file", "")).strip())
        handler._send_json(200 if ok_td else 400, {"ok": True, "filename": td_name, "message": msg_td} if ok_td else {"ok": False, "error": msg_td})
        return True
    if path not in ("/reset-file-event", "/ignore-file-event"):
        return False
    subject: str = str(handler._read_json_body().get("subject", "")).strip()
    if handler.assembler_ref is not None:
        fn_name: str = "reset_event_entry" if path == "/reset-file-event" else "ignore_event_entry"
        getattr(handler.assembler_ref, fn_name, lambda _s: None)(subject)
    handler._send_json(200, {"ok": True, "last_event": getattr(handler.assembler_ref, "last_event", None), "recent_events": list(getattr(handler.assembler_ref, "recent_events", []))})
    return True


def handle_post_request(handler: Any) -> None:
    """Traite les routes HTTP POST (arrêt, build, export, git, suivi, todo et tests)."""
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
    if _handle_post_build_or_export(handler, path) or _handle_post_git(handler, path) or _handle_post_file_event(handler, path):
        return
    if path == "/run-tests-stop":
        body_ts = handler._read_json_body()
        proj_ts: str = str(body_ts.get("project", "")).strip()
        ok_st, msg_st = handler._test_mgr.stop(project=proj_ts)
        handler._send_json(200 if ok_st else 409, {"ok": ok_st, "stopped": ok_st, "message": msg_st} if ok_st else {"ok": False, "error": msg_st})
        return
    if path in ("/run-tests", "/run-tests-start"):
        handle_run_tests_route(handler, path == "/run-tests-start")
        return
    handler._drain_unread_body()
    handler._send_json(404, {"error": "not_found"})

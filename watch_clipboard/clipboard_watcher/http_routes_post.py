# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Routage des requêtes HTTP POST du serveur local watch_clipboard.

"""Module http_routes_post.py."""
import os
import signal
import threading
from typing import Any, List, Optional
from urllib.parse import urlparse
from clipboard_watcher.build_api import PackageBuildRunner
from clipboard_watcher.export_api import ProjectExportRunner
from clipboard_watcher.http_routes_tests import handle_run_tests_route
from clipboard_watcher.todo_api import write_project_todo


def _handle_post_build_or_export(handler: Any, path: str) -> bool:
    """Traite les routes POST liées au build de package et à l'export projet."""
    if path == "/build-package":
        body_b = handler._read_json_body()
        ok_b, out_or_err, code_b = PackageBuildRunner(handler._resolve_project_dir(str(body_b.get("project", "")).strip()), handler._is_within_allowed_roots).run_build()
        handler._send_json(code_b, {"ok": True, "output": out_or_err} if ok_b else {"ok": False, "error": out_or_err})
        return True
    if path == "/build-package-start":
        body_bs = handler._read_json_body()
        ok_bs, err_bs, code_bs = PackageBuildRunner(handler._resolve_project_dir(str(body_bs.get("project", "")).strip()), handler._is_within_allowed_roots).start_streaming()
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
        extras: Optional[List[str]] = [str(x) for x in body_e.get("extras")] if isinstance(body_e.get("extras"), list) else None
        ok, filename, payload_or_err, count = handler._run_project_export(mode=export_mode, subpaths=subpaths, project=proj_e, extras=extras)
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


def _handle_restore_prev(handler: Any) -> None:
    """Restaure un fichier depuis sa sauvegarde .prev et renvoie l'état mis à jour."""
    body_rs = handler._read_json_body()
    subj_rs: str = str(body_rs.get("file", body_rs.get("subject", ""))).strip()
    asm = handler.assembler_ref
    if asm is None or not hasattr(asm, "protection"):
        handler._send_json(400, {"ok": False, "error": "Assembleur indisponible."})
        return
    ok_rs, msg_rs = asm.protection.restore_from_prev(subj_rs, assembler=asm)
    prev_files: List[str] = asm.list_recent_prev_files() if hasattr(asm, "list_recent_prev_files") else []
    handler._send_json(200 if ok_rs else 400, {"ok": ok_rs, "message": msg_rs, "error": "" if ok_rs else msg_rs, "last_event": getattr(asm, "last_event", None), "recent_events": list(getattr(asm, "recent_events", [])), "prev_files": prev_files})


def _handle_post_file_event(handler: Any, path: str) -> bool:
    """Traite la sauvegarde TODO, la restauration .prev, l'assemblage direct et reset/ignore."""
    if path == "/restore-file-prev":
        _handle_restore_prev(handler)
        return True
    if path == "/process-clipboard":
        raw_text: str = str(handler._read_json_body().get("text", ""))
        updated: int = handler.assembler_ref.process_text(raw_text) if handler.assembler_ref is not None and raw_text else 0
        handler._send_json(200, {"ok": True, "updated": updated, "last_event": getattr(handler.assembler_ref, "last_event", None), "recent_events": list(getattr(handler.assembler_ref, "recent_events", [])), "processed_headers": list(getattr(handler.assembler_ref, "processed_headers", [])), "processed_seq": int(getattr(handler.assembler_ref, "processed_seq", 0))})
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
        threading.Timer(0.15, lambda: os.kill(os.getpid(), signal.SIGINT)).start()
        return
    if _handle_post_build_or_export(handler, path) or _handle_post_git(handler, path) or _handle_post_file_event(handler, path):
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

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Routes HTTP POST dédiées aux fichiers, verrous, TODO et presse-papiers."""

from typing import Any, Dict, List
from clipboard_watcher.activity_log import GLOBAL_ACTIVITY_LOG
from clipboard_watcher.export_api import ProjectExportRunner
from clipboard_watcher.file_request_resolver import (
    RequestedFilesResolver,
)
from clipboard_watcher.todo_api import write_project_todo

_REJECTION_PREFIXES = (
    "[BLOQUÉ]",
    "[ENTÊTE CASSÉ]",
    "[SYNTAXE]",
    "[TRUNC]",
    "[TAILLE]",
)


def _build_protection_payload(
    asm: Any, ok_op: bool, locked_st: bool, msg_op: str
) -> Dict[str, Any]:
    """Construit la réponse JSON après restauration ou verrouillage."""
    prev_f = (
        asm.list_recent_prev_files()
        if hasattr(asm, "list_recent_prev_files")
        else []
    )
    lock_f = (
        asm.list_locked_files()
        if hasattr(asm, "list_locked_files")
        else []
    )
    stg_f = (
        asm.list_recent_staged_files()
        if hasattr(asm, "list_recent_staged_files")
        else []
    )
    return {
        "ok": ok_op,
        "locked": locked_st,
        "message": msg_op,
        "error": "" if ok_op else msg_op,
        "last_event": getattr(asm, "last_event", None),
        "recent_events": list(getattr(asm, "recent_events", [])),
        "prev_files": prev_f,
        "locked_files": lock_f,
        "staged_files": stg_f,
    }
def handle_restore_or_lock(handler: Any, path: str) -> bool:
    """Gère la restauration .prev et le verrouillage manuel."""
    if path not in ("/restore-file-prev", "/toggle-file-lock"):
        return False
    body = handler._read_json_body()
    subj: str = str(body.get("file", body.get("subject", ""))).strip()
    asm = handler.assembler_ref
    if asm is None or not hasattr(asm, "protection"):
        handler._send_json(
            400, {"ok": False, "error": "Assembleur indisponible."}
        )
        return True
    if path == "/restore-file-prev":
        ok_op, msg_op = asm.protection.restore_from_prev(
            subj, assembler=asm
        )
        locked_st: bool = asm.protection.is_locked(subj)
    else:
        ok_op, locked_st, msg_op = asm.protection.toggle_lock(
            subj, assembler=asm
        )
    payload = _build_protection_payload(asm, ok_op, locked_st, msg_op)
    handler._send_json(200 if ok_op else 400, payload)
    return True


def _handle_resolve_requested(handler: Any) -> None:
    """Résout les fichiers demandés par l'IA et retourne leur bundle."""
    body_rq = handler._read_json_body()
    raw_paths = body_rq.get("paths")
    cands: List[str] = (
        [str(p) for p in raw_paths]
        if isinstance(raw_paths, list)
        else []
    )
    proj_rq: str = str(body_rq.get("project", "")).strip()
    inc_tests: bool = bool(body_rq.get("include_tests", False))
    proj_dir: str = handler._resolve_project_dir(proj_rq)
    resolver = RequestedFilesResolver(
        handler.target_dir, proj_dir, handler._is_within_allowed_roots
    )
    res = resolver.resolve_and_bundle(cands, include_tests=inc_tests)
    res["filename"] = "requested_files.txt"
    res["estimated_tokens"] = ProjectExportRunner.estimate_tokens(
        res.get("content", "")
    )
    handler._send_json(200, res)
def _handle_process_clipboard(handler: Any) -> None:
    """Assemble directement un texte contenant des balises FILE."""
    raw_text: str = str(handler._read_json_body().get("text", ""))
    asm = handler.assembler_ref
    updated: int = 0
    err_detail: str = ""
    if asm is not None and raw_text:
        try:
            updated = asm.process_text(raw_text)
        except Exception as exc:
            err_detail = str(exc)
            GLOBAL_ACTIVITY_LOG.record("ERR", f"HTTP assemblage : {exc}")
    last_ev: str = str(getattr(asm, "last_event", "") or "")
    is_blocked: bool = bool(
        raw_text
        and updated == 0
        and any(last_ev.startswith(p) for p in _REJECTION_PREFIXES)
    )
    if raw_text and updated == 0 and not err_detail:
        err_detail = last_ev or "Aucun bloc valide assemblé (updated=0)."
        GLOBAL_ACTIVITY_LOG.record("ERR", f"Assemblage direct ignoré : {err_detail}")
    handler._send_json(
        200,
        {
            "ok": True,
            "updated": updated,
            "blocked": is_blocked,
            "error": err_detail,
            "last_event": getattr(asm, "last_event", None),
            "recent_events": list(getattr(asm, "recent_events", [])),
            "processed_headers": list(getattr(asm, "processed_headers", [])),
            "processed_header_counts": dict(
                getattr(asm, "processed_header_counts", {})
            ),
            "processed_seq": int(getattr(asm, "processed_seq", 0)),
        },
    )


def handle_post_file_event(handler: Any, path: str) -> bool:
    """Traite TODO, résolution de fichiers, presse-papiers et reset."""
    if handle_restore_or_lock(handler, path):
        return True
    if path == "/resolve-requested-files":
        _handle_resolve_requested(handler)
        return True
    if path == "/process-clipboard":
        _handle_process_clipboard(handler)
        return True
    if path == "/todo-file":
        body_td = handler._read_json_body()
        proj_td = str(body_td.get("project", "")).strip()
        rel_td = str(body_td.get("file", "")).strip()
        ok_td, td_name, msg_td = write_project_todo(
            handler._resolve_project_dir(proj_td),
            str(body_td.get("content", "")),
            handler._is_within_allowed_roots,
            rel_file=rel_td,
        )
        payload = (
            {"ok": True, "filename": td_name, "message": msg_td}
            if ok_td
            else {"ok": False, "error": msg_td}
        )
        handler._send_json(200 if ok_td else 400, payload)
        return True
    if path not in ("/reset-file-event", "/ignore-file-event"):
        return False
    subject = str(handler._read_json_body().get("subject", "")).strip()
    asm = handler.assembler_ref
    if asm is not None:
        fn_name = (
            "reset_event_entry"
            if path == "/reset-file-event"
            else "ignore_event_entry"
        )
        getattr(asm, fn_name, lambda _s: None)(subject)
    handler._send_json(
        200,
        {
            "ok": True,
            "last_event": getattr(asm, "last_event", None),
            "recent_events": list(getattr(asm, "recent_events", [])),
        },
    )
    return True

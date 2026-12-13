# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Sauvegarde des fragments .partN, validation et assemblage.

"""Module part_assembler.py."""
from datetime import datetime
import os
from typing import Any, List, Optional
from clipboard_watcher.part_header_utils import (  # noqa: F401
    MALFORMED_HEADER_RE,
    clean_block_lines,
    find_broken_headers,
    parse_part_info,
    sanitize_chrome_manifest_wildcards,
)
from clipboard_watcher.project_resolver import list_workspace_projects
from clipboard_watcher.syntax_checker import SyntaxChecker


def cleanup_excess_parts(temp_base_path: str, start: int, end: int) -> None:
    """Supprime les fragments résiduels et leur métadonnée."""
    for n in range(start, end + 1):
        p_path: str = f"{temp_base_path}.part{n}"
        if os.path.exists(p_path):
            os.remove(p_path)
    if start <= 1:
        meta_path: str = f"{temp_base_path}.meta"
        if os.path.exists(meta_path):
            os.remove(meta_path)


def purge_file_cache(assembler: Any, rel_display: str) -> None:
    """Supprime les fragments d'un fichier dans .watch_clipboard."""
    try:
        temp_base: str = assembler.resolve_temp_path(rel_display)
        cleanup_excess_parts(temp_base, 1, assembler.config.max_parts)
    except (ValueError, OSError):
        pass


def push_history_event(assembler: Any, event_text: str) -> None:
    """Conserve le dernier statut des 10 derniers fichiers."""
    clean_ev: str = event_text.strip()
    assembler.last_event = clean_ev
    subject: str = assembler._extract_event_subject(clean_ev)
    kept: List[str] = []
    for ev in assembler.recent_events:
        if assembler._extract_event_subject(ev) != subject:
            kept.append(ev)
    kept = kept[-9:]
    kept.append(clean_ev)
    assembler.recent_events = kept
    timestamps = getattr(assembler, "event_timestamps", None)
    if isinstance(timestamps, dict):
        timestamps[subject] = datetime.now().strftime("%H:%M:%S")
        active_subs: set[str] = set()
        for ev in assembler.recent_events:
            active_subs.add(assembler._extract_event_subject(ev))
        stale_keys: List[str] = []
        for key in timestamps:
            if key not in active_subs:
                stale_keys.append(key)
        for stale in stale_keys:
            del timestamps[stale]
def finalize_batch_events(
    assembler: Any,
    updated: int,
    blocked_event: Optional[str],
    invalid_headers: List[str],
    touched: set[str],
) -> None:
    """Met à jour last_path_error et le compteur après un lot."""
    if invalid_headers:
        assembler.last_path_error = {
            "headers": invalid_headers,
            "allowed_projects": list_workspace_projects(assembler.base_dir),
            "message": blocked_event or "",
        }
    elif updated > 0:
        assembler.last_path_error = None
    if blocked_event is not None:
        push_history_event(assembler, blocked_event)
    elif len(touched) > 1 and assembler.last_event:
        assembler.last_event = f"{assembler.last_event} (+{len(touched) - 1})"


def reset_assembler_event(
    assembler: Any, subject: str, ignore: bool = False
) -> None:
    """Purge le cache, l'historique et les erreurs de subject."""
    clean_sub: str = assembler._extract_event_subject(subject)
    if not clean_sub:
        return
    if ignore:
        assembler.ignored_headers.add(clean_sub.replace("\\", "/").lower())
    purge_file_cache(assembler, clean_sub)
    if hasattr(assembler, "protection") and hasattr(
        assembler.protection, "locks"
    ):
        assembler.protection.locks.clear_staged(clean_sub)
    kept_events: List[str] = []
    for ev in assembler.recent_events:
        if assembler._extract_event_subject(ev) != clean_sub:
            kept_events.append(ev)
    assembler.recent_events = kept_events
    timestamps = getattr(assembler, "event_timestamps", None)
    if isinstance(timestamps, dict):
        timestamps.pop(clean_sub, None)
    if (
        assembler.last_syntax_error
        and assembler.last_syntax_error.get("file") == clean_sub
    ):
        assembler.last_syntax_error = None
    path_err = assembler.last_path_error
    if path_err and isinstance(path_err.get("headers"), list):
        rem_hdrs: List[str] = []
        for hdr in path_err["headers"]:
            if str(hdr).split("|", 1)[0].strip() != clean_sub:
                rem_hdrs.append(hdr)
        assembler.last_path_error = (
            {**path_err, "headers": rem_hdrs} if rem_hdrs else None
        )
    if getattr(assembler, "last_header_error", None) is not None:
        assembler.last_header_error = None
    assembler.last_event = (
        assembler.recent_events[-1] if assembler.recent_events else None
    )
def _should_purge_previous_parts(
    old_sig: Optional[str], new_sig: str
) -> bool:
    """Purge les fragments existants uniquement si N baisse."""
    if old_sig is None or old_sig == new_sig:
        return False
    if old_sig.isdigit() and new_sig.isdigit():
        return int(new_sig) < int(old_sig)
    return True


def _sync_batch_total(
    temp_base_path: str, total_parts: Optional[int], max_parts: int
) -> None:
    """Met à jour .meta en gardant .partK sauf si new_N < old_N."""
    meta_path: str = f"{temp_base_path}.meta"
    new_sig: str = str(total_parts) if total_parts else ""
    old_sig: Optional[str] = None
    if os.path.isfile(meta_path):
        try:
            with open(meta_path, "r", encoding="utf-8", errors="replace") as mf:
                old_sig = mf.read().strip()
        except OSError:
            old_sig = None
    if _should_purge_previous_parts(old_sig, new_sig):
        cleanup_excess_parts(temp_base_path, 1, max_parts)
    if new_sig:
        with open(meta_path, "w", encoding="utf-8", newline="\n") as mf:
            mf.write(new_sig + "\n")
    elif os.path.exists(meta_path):
        os.remove(meta_path)


def assemble_partial_file(
    assembler: Any, header: str, clean_code: str
) -> None:
    """Enregistre un fragment et tente l'assemblage complet."""
    rel_raw, info_raw = header.split("|", 1)
    rel_path, part_info = rel_raw.strip(), info_raw.strip()
    target_path: str = assembler.resolve_target_path(rel_path)
    temp_base_path: str = assembler.resolve_temp_path(rel_path)
    part_num, total_parts = parse_part_info(part_info)
    if part_num < 1 or part_num > assembler.config.max_parts:
        raise ValueError(
            f"Numéro de partie hors limites ({part_num}) pour '{rel_path}'"
        )
    stray_part: str = f"{target_path}.part{part_num}"
    if os.path.isfile(stray_part):
        os.remove(stray_part)
    os.makedirs(os.path.dirname(temp_base_path) or ".", exist_ok=True)
    _sync_batch_total(temp_base_path, total_parts, assembler.config.max_parts)
    part_file: str = f"{temp_base_path}.part{part_num}"
    with open(part_file, "w", encoding=assembler.config.encoding, newline="\n") as pf:
        pf.write(clean_code + "\n")
    if total_parts:
        cleanup_excess_parts(
            temp_base_path, total_parts + 1, assembler.config.max_parts
        )
    try_assemble_parts(
        assembler, target_path, temp_base_path, part_num, total_parts
    )


def try_assemble_parts(
    assembler: Any, target_path: str, temp_base_path: str,
    part_num: int, total_parts: Optional[int],
) -> None:
    """Vérifie la présence des fragments et écrit le fichier."""
    max_check: int = total_parts if total_parts else assembler.config.max_parts
    assembled: List[str] = []
    missing: List[int] = []
    for n in range(1, max_check + 1):
        p_path: str = f"{temp_base_path}.part{n}"
        if os.path.exists(p_path):
            try:
                with open(
                    p_path, "r", encoding=assembler.config.encoding, errors="replace"
                ) as rf:
                    assembled.append(rf.read().rstrip())
            except OSError:
                if total_parts:
                    missing.append(n)
                else:
                    break
        elif total_parts:
            missing.append(n)
        else:
            break
    merged: str = "\n".join(assembled).rstrip()
    if total_parts and not missing:
        detail = f"partie {part_num}/{total_parts} reçue -> {total_parts}/{total_parts}"
        assembler._write_validated_content(target_path, merged, "COMPLET", detail)
    elif total_parts and missing:
        assembler._record_event(
            "ATTENTE", target_path, f"{part_num}/{total_parts}, manque {missing}"
        )
        SyntaxChecker._safe_print(
            f"[ATTENTE] {target_path} "
            f"(partie {part_num}/{total_parts} sauvée, manque : {missing})"
        )
    elif assembled:
        assembler._write_validated_content(
            target_path, merged, "OK", f"partie {part_num}"
        )

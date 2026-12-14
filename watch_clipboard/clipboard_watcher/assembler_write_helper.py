# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Écriture validée, découpage et exécution des blocs assemblés.

"""Module assembler_write_helper.py."""
import os
from typing import Any, List, Optional, Set, Tuple
from clipboard_watcher.activity_log import GLOBAL_ACTIVITY_LOG
from clipboard_watcher.part_assembler import (
    assemble_partial_file,
    clean_block_lines,
    cleanup_excess_parts,
    purge_file_cache,
)
from clipboard_watcher.syntax_checker import SyntaxChecker


def write_validated_content(
    assembler: Any,
    target_path: str,
    full_source: str,
    ok_tag: str = "OK",
    ok_detail: str = "",
) -> None:
    "Vérifie troncature, respecte .staged ou écrit sur disque."
    rel_display: str = os.path.relpath(
        target_path, assembler.base_dir
    ).replace(chr(92), "/")
    trunc_err = SyntaxChecker.detect_truncation(rel_display, full_source)
    if trunc_err is not None:
        purge_file_cache(assembler, rel_display)
        assembler.last_syntax_error = trunc_err
        assembler._record_event(
            "TRUNC",
            target_path,
            f"ligne {trunc_err['line']} : {trunc_err['message']}",
        )
        return
    if assembler.protection.is_locked(rel_display):
        assembler.protection.stage_content(rel_display, full_source + "\n")
        assembler._record_event(
            "VERROUILLÉ", target_path, "en attente .staged 🔒"
        )
        return
    assembler.protection.backup_before_overwrite(target_path)
    os.makedirs(os.path.dirname(target_path) or ".", exist_ok=True)
    with open(
        target_path, "w", encoding=assembler.config.encoding, newline="\n"
    ) as f_out:
        f_out.write(full_source + "\n")
    assembler._verify_written_syntax(
        target_path, ok_tag=ok_tag, ok_detail=ok_detail
    )
def dispatch_parsed_block(
    assembler: Any, kind: str, header: str, clean_code: str
) -> None:
    "Exécute suppression, assemblage partiel ou écriture."
    if kind == "DELETE_FILE":
        target: str = assembler.resolve_target_path(header)
        assembler.protection.delete_with_backup(target, assembler=assembler)
    elif kind == "FILE_PART" or "|" in header:
        assemble_partial_file(assembler, header, clean_code)
    else:
        cleanup_excess_parts(
            assembler.resolve_temp_path(header), 1, assembler.config.max_parts
        )
        target = assembler.resolve_target_path(header)
        assembler._write_validated_content(target, clean_code, ok_tag="OK")


def apply_parsed_parts(
    assembler: Any, parts: List[str], unsafe_err_cls: type[Exception]
) -> Tuple[int, Optional[str], List[str], Set[str]]:
    "Traite chaque bloc extrait et retourne son bilan."
    updated, blocked_event, invalid_headers, touched = 0, None, [], set()
    for idx in range(1, len(parts), 3):
        kind, header = parts[idx].strip(), parts[idx + 1].strip()
        file_key: str = header.split("|", 1)[0].strip().replace("\\", "/").lower()
        if file_key in assembler.ignored_headers:
            continue
        try:
            clean_code = clean_block_lines(
                parts[idx + 2], assembler.config.strip_lang_tags
            )
            assembler._dispatch_parsed_block(kind, header, clean_code)
            assembler._record_processed_header(header)
            updated += 1
            touched.add(file_key)
        except (unsafe_err_cls, ValueError) as exc:
            blocked_event = f"[BLOQUÉ] {exc}"
            invalid_headers.append(header)
            GLOBAL_ACTIVITY_LOG.record("BLOCKED", str(exc))
            SyntaxChecker._safe_print(blocked_event)
    return updated, blocked_event, invalid_headers, touched

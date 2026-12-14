# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Contrôle des seuils de lignes et affichage sécurisé pour SyntaxChecker."""

import os
import sys
from typing import Any, List, Optional


def safe_print(msg: str, flush: bool = True) -> None:
    """Affiche msg sur stdout avec flush immédiat."""
    if sys.stdout is None:
        return
    enc: str = getattr(sys.stdout, "encoding", None) or "utf-8"
    safe_msg = msg.encode(enc, errors="replace").decode(enc, errors="replace")
    try:
        print(safe_msg, flush=flush)
    except (BrokenPipeError, OSError, ValueError):
        pass


def count_source_lines(
    target_path: str,
    rel_display: str,
    size_exts: tuple[str, ...],
    encoding: str = "utf-8",
) -> Optional[int]:
    """Retourne le nombre de lignes d'un fichier applicatif."""
    parts: List[str] = [seg.lower() for seg in rel_display.split("/")]
    fname: str = parts[-1] if parts else ""
    if (
        "tests" in parts
        or fname.startswith("test_")
        or fname.endswith(".test.js")
    ):
        return None
    if os.path.splitext(fname)[1].lower() not in size_exts:
        return None
    try:
        with open(
            target_path, "r", encoding=encoding, errors="replace"
        ) as f_in:
            return len(f_in.read().splitlines())
    except OSError:
        return None
def record_size_status(
    assembler: Any,
    target_path: str,
    rel_display: str,
    ok_tag: str,
    ok_detail: str,
    size_exts: tuple[str, ...],
    default_warn: int,
) -> None:
    """Contrôle les seuils 210 et 250 lignes et journalise."""
    line_count = count_source_lines(
        target_path, rel_display, size_exts, encoding=assembler.config.encoding
    )
    warn_lines = getattr(assembler, "WARN_SOURCE_LINES", default_warn)
    if line_count is not None and line_count > assembler.MAX_SOURCE_LINES:
        detail_msg = (
            f"{line_count} lignes > {assembler.MAX_SOURCE_LINES} — "
            "vérifie ta méthode de comptage (sauts de ligne / outil Python)"
        )
        assembler._record_event("TAILLE", target_path, detail_msg)
        safe_print(f"[TAILLE] {target_path} ({detail_msg})")
        return
    if line_count is not None and line_count >= warn_lines:
        warn_msg = (
            f"⚠️ {line_count} lignes >= "
            f"{warn_lines}/{assembler.MAX_SOURCE_LINES}"
            " — vérifie ta méthode de comptage (sauts de ligne / outil Python)"
        )
        merged = f"{ok_detail} | {warn_msg}" if ok_detail else warn_msg
        assembler._record_event(ok_tag, target_path, merged)
        safe_print(f"[ALERTE TAILLE] {target_path} ({warn_msg})")
        return
    assembler._record_event(ok_tag, target_path, ok_detail)
    suffix = f" ({ok_detail})" if ok_detail else ""
    safe_print(f"[{ok_tag}] {target_path}{suffix}")

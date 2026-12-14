# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Contrôle des seuils de lignes et affichage sécurisé pour SyntaxChecker."""

import os
import sys
from typing import Any, List, Optional, Tuple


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


def _resolve_measure_fn() -> Optional[Any]:
    """Importe measure_file_effective_lines depuis tests_runner si disponible."""
    try:
        from tests_runner import measure_file_effective_lines

        return measure_file_effective_lines
    except ImportError:
        sibling_src: str = os.path.abspath(
            os.path.join(
                os.path.dirname(__file__), "..", "..", "..", "TestsRunner", "src"
            )
        )
        if os.path.isdir(sibling_src) and sibling_src not in sys.path:
            sys.path.insert(0, sibling_src)
            try:
                from tests_runner import measure_file_effective_lines

                return measure_file_effective_lines
            except ImportError:
                return None
    return None


def _measure_with_bounds(
    target_path: str,
    rel_display: str,
    size_exts: tuple[str, ...],
    default_warn: int,
    default_max: int,
    encoding: str = "utf-8",
) -> Optional[Tuple[int, int, int]]:
    """Retourne (lignes, warn, max) via TestsRunner ou repli local."""
    try:
        with open(
            target_path, "r", encoding=encoding, errors="replace"
        ) as f_in:
            source: str = f_in.read()
    except OSError:
        return None
    measure_fn = _resolve_measure_fn()
    if measure_fn is not None:
        return measure_fn(
            rel_display,
            source,
            {"warn_file_lines": default_warn, "max_file_lines": default_max},
        )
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
    return len(source.splitlines()), default_warn, default_max


def count_source_lines(
    target_path: str,
    rel_display: str,
    size_exts: tuple[str, ...],
    encoding: str = "utf-8",
) -> Optional[int]:
    """Retourne le nombre de lignes effectives d'un fichier mesurable."""
    measured = _measure_with_bounds(
        target_path, rel_display, size_exts, 210, 250, encoding=encoding
    )
    return measured[0] if measured is not None else None


def record_size_status(
    assembler: Any,
    target_path: str,
    rel_display: str,
    ok_tag: str,
    ok_detail: str,
    size_exts: tuple[str, ...],
    default_warn: int,
) -> None:
    """Contrôle les seuils effectifs (source, E2E, tests) et journalise."""
    base_warn: int = getattr(assembler, "WARN_SOURCE_LINES", default_warn)
    base_max: int = getattr(assembler, "MAX_SOURCE_LINES", 250)
    measured = _measure_with_bounds(
        target_path,
        rel_display,
        size_exts,
        base_warn,
        base_max,
        encoding=assembler.config.encoding,
    )
    if measured is not None:
        line_count, warn_lines, max_lines = measured
        if line_count > max_lines:
            detail_msg = (
                f"{line_count} lignes > {max_lines} — "
                "vérifie ta méthode de comptage (sauts de ligne / outil Python)"
            )
            assembler._record_event("TAILLE", target_path, detail_msg)
            safe_print(f"[TAILLE] {target_path} ({detail_msg})")
            return
        if line_count >= warn_lines:
            warn_msg = (
                f"⚠️ {line_count} lignes >= {warn_lines}/{max_lines}"
                " — vérifie ta méthode de comptage (sauts de ligne / outil Python)"
            )
            merged = f"{ok_detail} | {warn_msg}" if ok_detail else warn_msg
            assembler._record_event(ok_tag, target_path, merged)
            safe_print(f"[ALERTE TAILLE] {target_path} ({warn_msg})")
            return
    assembler._record_event(ok_tag, target_path, ok_detail)
    suffix = f" ({ok_detail})" if ok_detail else ""
    safe_print(f"[{ok_tag}] {target_path}{suffix}")

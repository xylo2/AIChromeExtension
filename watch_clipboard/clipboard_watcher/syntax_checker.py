# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Validation syntaxique automatique, troncature et taille.

"""Module syntax_checker.py."""
import json
import os
import re
import sys
from typing import Any, Dict, List, Optional
from clipboard_watcher.js_syntax_helper import (
    check_js_delimiters_fast,
    check_js_syntax,
    find_native_node,
    is_nodeenv_wrapper,
)


class SyntaxChecker:
    """Vérifie troncatures, syntaxe et plafond de lignes."""

    SIZE_CHECK_EXTS: tuple[str, ...] = (".py", ".js", ".css", ".html")
    WARN_SOURCE_LINES: int = 210
    TRUNC_CHECK_EXTS: tuple[str, ...] = (
        ".py",
        ".js",
        ".ts",
        ".jsx",
        ".tsx",
        ".css",
        ".html",
        ".sql",
        ".sh",
        ".bat",
        ".ps1",
    )
    TRUNC_COMMENT_RE = re.compile(
        r"^\s*(?:(?:#|//|--|;|::|REM)\s*(?:\.\.\.|…)"
        r"|/\*\s*(?:\.\.\.|…)\s*\*/)\s*(.*)$",
        re.IGNORECASE,
    )
    TRUNC_KEYWORD_RE = re.compile(
        r"(?:rest\s+of|existing\s+code|unchanged|omitted"
        r"|same\s+as\s+before|suite\s+inchang[ée]e"
        r"|code\s+existant|tronqu[ée]|etc\.?\s*$)",
        re.IGNORECASE,
    )

    @classmethod
    def detect_truncation(
        cls, rel_path: str, source: str
    ) -> Optional[Dict[str, object]]:
        """Détecte un commentaire de troncature IA avant écriture."""
        ext: str = os.path.splitext(rel_path)[1].lower()
        if ext not in cls.TRUNC_CHECK_EXTS:
            return None
        for idx, raw_line in enumerate(source.splitlines(), start=1):
            m_trunc = cls.TRUNC_COMMENT_RE.match(raw_line)
            if not m_trunc:
                continue
            tail: str = m_trunc.group(1).strip()
            if not tail or cls.TRUNC_KEYWORD_RE.search(tail):
                return {
                    "file": rel_path,
                    "line": idx,
                    "kind": "truncation",
                    "message": (
                        f"Troncature IA détectée (ligne {idx}) : "
                        f"{raw_line.strip()}"
                    ),
                    "snippet": cls._extract_context(source, idx),
                }
        return None
    @staticmethod
    def _is_nodeenv_wrapper(node_path: str) -> bool:
        """Indique si node_path est un wrapper Python nodeenv."""
        return is_nodeenv_wrapper(node_path)

    @classmethod
    def _find_node(cls) -> Optional[str]:
        """Recherche un binaire Node.js natif hors nodeenv."""
        return find_native_node()

    @staticmethod
    def _extract_context(
        source: str, error_line: Optional[int], radius: int = 5
    ) -> str:
        """Extrait un contexte numéroté autour de error_line."""
        lines: List[str] = source.splitlines()
        if not lines:
            return ""
        if not error_line or error_line < 1:
            preview: List[str] = []
            for idx, ln in enumerate(lines[:12]):
                preview.append(f"{idx + 1}: {ln}")
            return "\n".join(preview)
        start: int = max(1, error_line - radius)
        end: int = min(len(lines), error_line + radius)
        snippet_lines: List[str] = []
        for ln_no in range(start, end + 1):
            marker: str = ">" if ln_no == error_line else " "
            snippet_lines.append(f"{marker} {ln_no}: {lines[ln_no - 1]}")
        return "\n".join(snippet_lines)

    @classmethod
    def count_source_lines(
        cls, target_path: str, rel_display: str, encoding: str = "utf-8"
    ) -> Optional[int]:
        """Retourne le nombre de lignes d'un fichier applicatif."""
        parts: List[str] = []
        for seg in rel_display.split("/"):
            parts.append(seg.lower())
        fname: str = parts[-1] if parts else ""
        if (
            "tests" in parts
            or fname.startswith("test_")
            or fname.endswith(".test.js")
        ):
            return None
        if os.path.splitext(fname)[1].lower() not in cls.SIZE_CHECK_EXTS:
            return None
        try:
            with open(
                target_path, "r", encoding=encoding, errors="replace"
            ) as f_in:
                return len(f_in.read().splitlines())
        except OSError:
            return None

    @classmethod
    def check_line_limit(
        cls,
        target_path: str,
        rel_display: str,
        max_lines: int = 250,
        encoding: str = "utf-8",
    ) -> Optional[int]:
        """Retourne le nombre de lignes si au-delà de max_lines."""
        count = cls.count_source_lines(
            target_path, rel_display, encoding=encoding
        )
        return count if count is not None and count > max_lines else None
    @classmethod
    def _check_js_delimiters_fast(
        cls, rel_path: str, source: str
    ) -> Optional[Dict[str, object]]:
        """Contrôle rapide en Python de l'équilibre des délimiteurs JS."""
        return check_js_delimiters_fast(rel_path, source, cls._extract_context)

    @classmethod
    def _check_js_syntax(
        cls, file_path: str, rel_path: str, source: str
    ) -> Optional[Dict[str, object]]:
        """Contrôle la syntaxe JS via node natif ou repli Python."""
        return check_js_syntax(
            file_path, rel_path, source, cls._extract_context
        )

    @classmethod
    def check_file(
        cls, file_path: str, rel_path: str, encoding: str = "utf-8"
    ) -> Optional[Dict[str, object]]:
        """Contrôle la syntaxe d'un fichier (.py, .json, .js)."""
        ext: str = os.path.splitext(file_path)[1].lower()
        if ext not in (".py", ".json", ".js"):
            return None
        try:
            with open(file_path, "r", encoding=encoding, errors="replace") as f_in:
                source: str = f_in.read()
        except OSError:
            return None
        if ext == ".py":
            try:
                compile(source, rel_path, "exec")
                return None
            except SyntaxError as exc:
                ln: int = int(exc.lineno or 1)
                return {
                    "file": rel_path,
                    "line": ln,
                    "message": f"{exc.msg} (ligne {ln})",
                    "snippet": cls._extract_context(source, ln),
                }
        if ext == ".json":
            try:
                json.loads(source)
                return None
            except json.JSONDecodeError as exc:
                ln = int(exc.lineno or 1)
                return {
                    "file": rel_path,
                    "line": ln,
                    "message": f"{exc.msg} (ligne {ln}, col {exc.colno})",
                    "snippet": cls._extract_context(source, ln),
                }
        return cls._check_js_syntax(file_path, rel_path, source)

    @staticmethod
    def _safe_print(msg: str, flush: bool = True) -> None:
        """Affiche msg sur stdout avec flush immédiat."""
        if sys.stdout is None:
            return
        enc: str = getattr(sys.stdout, "encoding", None) or "utf-8"
        safe_msg = msg.encode(enc, errors="replace").decode(enc, errors="replace")
        try:
            print(safe_msg, flush=flush)
        except (BrokenPipeError, OSError, ValueError):
            pass

    @classmethod
    def _record_size_status(
        cls,
        assembler: Any,
        target_path: str,
        rel_display: str,
        ok_tag: str,
        ok_detail: str,
    ) -> None:
        """Contrôle les seuils 210 et 250 lignes et journalise."""
        line_count = cls.count_source_lines(
            target_path, rel_display, encoding=assembler.config.encoding
        )
        warn_lines = getattr(assembler, "WARN_SOURCE_LINES", cls.WARN_SOURCE_LINES)
        if line_count is not None and line_count > assembler.MAX_SOURCE_LINES:
            detail_msg = (
                f"{line_count} lignes > {assembler.MAX_SOURCE_LINES} — "
                "vérifie ta méthode de comptage (sauts de ligne / outil Python)"
            )
            assembler._record_event("TAILLE", target_path, detail_msg)
            cls._safe_print(f"[TAILLE] {target_path} ({detail_msg})")
            return
        if line_count is not None and line_count >= warn_lines:
            warn_msg = (
                f"⚠️ {line_count} lignes >= "
                f"{warn_lines}/{assembler.MAX_SOURCE_LINES}"
                " — vérifie ta méthode de comptage (sauts de ligne / outil Python)"
            )
            merged = f"{ok_detail} | {warn_msg}" if ok_detail else warn_msg
            assembler._record_event(ok_tag, target_path, merged)
            cls._safe_print(f"[ALERTE TAILLE] {target_path} ({warn_msg})")
            return
        assembler._record_event(ok_tag, target_path, ok_detail)
        suffix = f" ({ok_detail})" if ok_detail else ""
        cls._safe_print(f"[{ok_tag}] {target_path}{suffix}")

    @classmethod
    def verify_written_file(
        cls,
        assembler: Any,
        target_path: str,
        ok_tag: str = "OK",
        ok_detail: str = "",
    ) -> None:
        """Exécute la validation syntaxique et taille d'un fichier écrit."""
        rel_display = os.path.relpath(target_path, assembler.base_dir).replace(
            chr(92), "/"
        )
        err = cls.check_file(
            target_path, rel_display, encoding=assembler.config.encoding
        )
        if err is not None:
            assembler._purge_file_cache(rel_display)
            assembler.last_syntax_error = err
            assembler._record_event("SYNTAXE", target_path, f"ligne {err['line']}")
            cls._safe_print(
                f"[SYNTAXE] {rel_display}:{err['line']} -> {err['message']}"
            )
            return
        if (
            assembler.last_syntax_error
            and assembler.last_syntax_error.get("file") == rel_display
        ):
            assembler.last_syntax_error = None
        cls._record_size_status(
            assembler, target_path, rel_display, ok_tag, ok_detail
        )

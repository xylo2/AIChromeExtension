# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Validation syntaxique automatique, détection troncature et contrôle de taille.

"""Module syntax_checker.py."""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from typing import Any, Dict, List, Optional


class SyntaxChecker:
    """Vérifie troncatures, syntaxe et plafond de lignes des fichiers assemblés."""

    SIZE_CHECK_EXTS: tuple[str, ...] = (".py", ".js", ".css", ".html")
    WARN_SOURCE_LINES: int = 210
    TRUNC_CHECK_EXTS: tuple[str, ...] = (
        ".py", ".js", ".ts", ".jsx", ".tsx", ".css", ".html", ".sql", ".sh", ".bat", ".ps1",
    )
    TRUNC_COMMENT_RE = re.compile(
        r"^\s*(?:(?:#|//|--|;|::|REM)\s*(?:\.\.\.|…)|/\*\s*(?:\.\.\.|…)\s*\*/)\s*(.*)$",
        re.IGNORECASE,
    )
    TRUNC_KEYWORD_RE = re.compile(
        r"(?:rest\s+of|existing\s+code|unchanged|omitted|same\s+as\s+before|suite\s+inchang[ée]e|code\s+existant|tronqu[ée]|etc\.?\s*$)",
        re.IGNORECASE,
    )

    @classmethod
    def detect_truncation(cls, rel_path: str, source: str) -> Optional[Dict[str, object]]:
        """Détecte un commentaire de troncature IA avant toute écriture sur disque."""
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
                    "message": f"Troncature IA détectée (ligne {idx}) : {raw_line.strip()}",
                    "snippet": cls._extract_context(source, idx),
                }
        return None
    @staticmethod
    def _is_nodeenv_wrapper(node_path: str) -> bool:
        """Indique si node_path est un wrapper Python nodeenv (générateur de processus)."""
        norm: str = str(node_path or "").replace("\\", "/").lower()
        if not norm:
            return False
        if "/.venv/" in norm or "/venv/" in norm:
            return True
        py_dir: str = str(Path(sys.executable).resolve().parent).replace("\\", "/").lower()
        return os.path.dirname(norm) == py_dir

    @classmethod
    def _find_node(cls) -> Optional[str]:
        """Recherche un binaire Node.js natif (exclut les wrappers nodeenv lents)."""
        for name in ("node.exe", "node"):
            found: Optional[str] = shutil.which(name)
            if found and not cls._is_nodeenv_wrapper(found):
                return found
        return None

    @staticmethod
    def _extract_context(source: str, error_line: Optional[int], radius: int = 5) -> str:
        """Extrait un extrait numéroté centré sur la ligne fautive du fichier."""
        lines: List[str] = source.splitlines()
        if not lines:
            return ""
        if not error_line or error_line < 1:
            return "\n".join(f"{idx + 1}: {ln}" for idx, ln in enumerate(lines[:12]))
        start: int = max(1, error_line - radius)
        end: int = min(len(lines), error_line + radius)
        return "\n".join(
            f"{'>' if ln_no == error_line else ' '} {ln_no}: {lines[ln_no - 1]}"
            for ln_no in range(start, end + 1)
        )

    @classmethod
    def count_source_lines(
        cls, target_path: str, rel_display: str, encoding: str = "utf-8"
    ) -> Optional[int]:
        """Retourne le nombre de lignes d'un fichier applicatif contrôlé, sinon None."""
        parts = [p.lower() for p in rel_display.split("/")]
        fname = parts[-1] if parts else ""
        if "tests" in parts or fname.startswith("test_") or fname.endswith(".test.js"):
            return None
        if os.path.splitext(fname)[1].lower() not in cls.SIZE_CHECK_EXTS:
            return None
        try:
            with open(target_path, "r", encoding=encoding, errors="replace") as f_in:
                return len(f_in.read().splitlines())
        except OSError:
            return None

    @classmethod
    def check_line_limit(
        cls, target_path: str, rel_display: str, max_lines: int = 250, encoding: str = "utf-8"
    ) -> Optional[int]:
        """Retourne le nombre de lignes si un fichier applicatif dépasse max_lines."""
        count = cls.count_source_lines(target_path, rel_display, encoding=encoding)
        return count if count is not None and count > max_lines else None
    @classmethod
    def _check_js_delimiters_fast(cls, rel_path: str, source: str) -> Optional[Dict[str, object]]:
        """Contrôle rapide en Python pur de l'équilibre des délimiteurs JS sans sous-processus."""
        pairs = {"(": ")", "[": "]", "{": "}"}
        closers = {")": "(", "]": "[", "}": "{"}
        stack: List[tuple[str, int]] = []
        in_str: str = ""
        escape: bool = False
        line_no: int = 1
        for ch in source:
            if ch == "\n":
                line_no += 1
                if in_str in ("'", '"'):
                    in_str = ""
                escape = False
                continue
            if in_str:
                if escape:
                    escape = False
                elif ch == "\\":
                    escape = True
                elif ch == in_str:
                    in_str = ""
                continue
            if ch in ("'", '"', "`"):
                in_str = ch
            elif ch in pairs:
                stack.append((ch, line_no))
            elif ch in closers:
                if not stack or stack[-1][0] != closers[ch]:
                    return {"file": rel_path, "line": line_no, "message": f"Délimiteur '{ch}' inattendu (ligne {line_no})", "snippet": cls._extract_context(source, line_no)}
                stack.pop()
        if stack:
            open_ch, open_ln = stack[-1]
            return {"file": rel_path, "line": open_ln, "message": f"Bloc '{open_ch}' non fermé (ligne {open_ln})", "snippet": cls._extract_context(source, open_ln)}
        return None

    @classmethod
    def _check_js_syntax(cls, file_path: str, rel_path: str, source: str) -> Optional[Dict[str, object]]:
        """Contrôle la syntaxe JS via node natif ou validation lexicale rapide en Python."""
        node_bin: Optional[str] = cls._find_node()
        if not node_bin:
            return cls._check_js_delimiters_fast(rel_path, source)
        no_win: int = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000) if os.name == "nt" else 0
        proc = subprocess.run([node_bin, "--check", file_path], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=10, check=False, creationflags=no_win)
        if proc.returncode == 0:
            return None
        raw_err: str = ((proc.stderr or "") + "\n" + (proc.stdout or "")).strip()
        m_line = re.search(r":(\d+)(?::\d+)?\s*$", raw_err, re.MULTILINE)
        err_ln: int = int(m_line.group(1)) if m_line else 1
        first_msg: str = next((ln_txt.strip() for ln_txt in raw_err.splitlines() if "SyntaxError" in ln_txt), "") or (raw_err.splitlines()[-1].strip() if raw_err else "Erreur syntaxe JS")
        return {"file": rel_path, "line": err_ln, "message": first_msg, "snippet": cls._extract_context(source, err_ln)}

    @classmethod
    def check_file(cls, file_path: str, rel_path: str, encoding: str = "utf-8") -> Optional[Dict[str, object]]:
        """Contrôle la syntaxe d'un fichier (.py, .json, .js) et retourne le diagnostic."""
        _, raw_ext = os.path.splitext(file_path)
        ext: str = raw_ext.lower()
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
                return {"file": rel_path, "line": ln, "message": f"{exc.msg} (ligne {ln})", "snippet": cls._extract_context(source, ln)}
        if ext == ".json":
            try:
                json.loads(source)
                return None
            except json.JSONDecodeError as exc:
                ln = int(exc.lineno or 1)
                return {"file": rel_path, "line": ln, "message": f"{exc.msg} (ligne {ln}, col {exc.colno})", "snippet": cls._extract_context(source, ln)}
        return cls._check_js_syntax(file_path, rel_path, source)

    @staticmethod
    def _safe_print(msg: str, flush: bool = True) -> None:
        """Affiche msg sur stdout avec flush immédiat, remplacement cp1252 et garde-fou pipe."""
        if sys.stdout is None:
            return
        enc: str = getattr(sys.stdout, "encoding", None) or "utf-8"
        safe_msg: str = msg.encode(enc, errors="replace").decode(enc, errors="replace")
        try:
            print(safe_msg, flush=flush)
        except (BrokenPipeError, OSError, ValueError):
            pass

    @classmethod
    def _record_size_status(cls, assembler: Any, target_path: str, rel_display: str, ok_tag: str, ok_detail: str) -> None:
        """Contrôle les seuils préventif (210) et bloquant (250) puis journalise l'événement."""
        encoding: str = assembler.config.encoding
        line_count = cls.count_source_lines(target_path, rel_display, encoding=encoding)
        warn_lines: int = getattr(assembler, "WARN_SOURCE_LINES", cls.WARN_SOURCE_LINES)
        if line_count is not None and line_count > assembler.MAX_SOURCE_LINES:
            detail_msg: str = f"{line_count} lignes > {assembler.MAX_SOURCE_LINES} — vérifie ta méthode de comptage (sauts de ligne / outil Python)"
            assembler._record_event("TAILLE", target_path, detail_msg)
            cls._safe_print(f"[TAILLE] {target_path} ({detail_msg})")
            return
        if line_count is not None and line_count >= warn_lines:
            warn_msg: str = f"⚠️ {line_count} lignes >= {warn_lines}/{assembler.MAX_SOURCE_LINES} — vérifie ta méthode de comptage (sauts de ligne / outil Python)"
            merged_detail: str = f"{ok_detail} | {warn_msg}" if ok_detail else warn_msg
            assembler._record_event(ok_tag, target_path, merged_detail)
            cls._safe_print(f"[ALERTE TAILLE] {target_path} ({warn_msg})")
            return
        assembler._record_event(ok_tag, target_path, ok_detail)
        suffix: str = f" ({ok_detail})" if ok_detail else ""
        cls._safe_print(f"[{ok_tag}] {target_path}{suffix}")

    @classmethod
    def verify_written_file(cls, assembler: Any, target_path: str, ok_tag: str = "OK", ok_detail: str = "") -> None:
        """Exécute la validation syntaxique et taille d'un fichier écrit et met à jour assembler."""
        sep_back: str = chr(92)
        rel_display: str = os.path.relpath(target_path, assembler.base_dir).replace(sep_back, "/")
        err = cls.check_file(target_path, rel_display, encoding=assembler.config.encoding)
        if err is not None:
            assembler._purge_file_cache(rel_display)
            assembler.last_syntax_error = err
            assembler._record_event("SYNTAXE", target_path, f"ligne {err['line']}")
            cls._safe_print(f"[SYNTAXE] {rel_display}:{err['line']} -> {err['message']}")
            return
        if assembler.last_syntax_error and assembler.last_syntax_error.get("file") == rel_display:
            assembler.last_syntax_error = None
        cls._record_size_status(assembler, target_path, rel_display, ok_tag, ok_detail)

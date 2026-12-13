# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Validation syntaxique JavaScript via Node.js natif ou repli Python."""

import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from typing import Callable, Dict, List, Optional


def is_nodeenv_wrapper(node_path: str) -> bool:
    """Indique si node_path est un wrapper Python nodeenv."""
    norm: str = str(node_path or "").replace("\\", "/").lower()
    if not norm:
        return False
    if "/.venv/" in norm or "/venv/" in norm:
        return True
    py_parent: str = str(Path(sys.executable).resolve().parent)
    py_dir: str = py_parent.replace("\\", "/").lower()
    return os.path.dirname(norm) == py_dir


def find_native_node() -> Optional[str]:
    """Recherche un binaire Node.js natif hors nodeenv."""
    for name in ("node.exe", "node"):
        found: Optional[str] = shutil.which(name)
        if found and not is_nodeenv_wrapper(found):
            return found
    return None


def _delimiter_error(
    rel_path: str,
    source: str,
    line_no: int,
    detail: str,
    extract_ctx_fn: Callable[[str, Optional[int]], str],
) -> Dict[str, object]:
    """Construit le rapport SyntaxError d'un délimiteur JS invalide."""
    return {
        "file": rel_path,
        "line": line_no,
        "message": f"SyntaxError: {detail} (ligne {line_no})",
        "snippet": extract_ctx_fn(source, line_no),
    }


def _scan_js_delimiters(source: str) -> Optional[tuple[int, str]]:
    """Parcourt source et retourne (ligne, détail) au premier déséquilibre."""
    pairs = {"(": ")", "[": "]", "{": "}"}
    closers = {")": "(", "]": "[", "}": "{"}
    stack: List[tuple[str, int]] = []
    in_str, escape, line_no = "", False, 1
    for ch in source:
        if ch == "\n":
            line_no += 1
            in_str = "" if in_str in ("'", '"') else in_str
            escape = False
        elif in_str:
            escape = False if escape else (ch == "\\")
            if not escape and ch == in_str:
                in_str = ""
        elif ch in ("'", '"', "`"):
            in_str = ch
        elif ch in pairs:
            stack.append((ch, line_no))
        elif ch in closers:
            if not stack or stack[-1][0] != closers[ch]:
                err_ln: int = stack[-1][1] if stack else line_no
                return err_ln, f"Délimiteur '{ch}' inattendu"
            stack.pop()
    if stack:
        return stack[-1][1], f"Bloc '{stack[-1][0]}' non fermé"
    return None
def check_js_delimiters_fast(
    rel_path: str,
    source: str,
    extract_ctx_fn: Callable[[str, Optional[int]], str],
) -> Optional[Dict[str, object]]:
    """Contrôle rapide en Python de l'équilibre des délimiteurs JS."""
    issue = _scan_js_delimiters(source)
    if issue is None:
        return None
    err_ln, detail = issue
    return _delimiter_error(rel_path, source, err_ln, detail, extract_ctx_fn)


def _format_node_js_error(
    rel_path: str,
    source: str,
    raw_err: str,
    extract_ctx_fn: Callable[[str, Optional[int]], str],
) -> Dict[str, object]:
    """Extrait la ligne et le message principal d'une erreur node --check."""
    m_line = re.search(r":(\d+)(?::\d+)?\s*$", raw_err, re.MULTILINE)
    err_ln: int = int(m_line.group(1)) if m_line else 1
    err_lines: List[str] = raw_err.splitlines()
    first_msg: str = ""
    for ln_txt in err_lines:
        if "SyntaxError" in ln_txt:
            first_msg = ln_txt.strip()
            break
    if not first_msg:
        first_msg = err_lines[-1].strip() if err_lines else "SyntaxError JS"
    return {
        "file": rel_path,
        "line": err_ln,
        "message": first_msg,
        "snippet": extract_ctx_fn(source, err_ln),
    }


def _resolve_active_node() -> Optional[str]:
    """Appelle SyntaxChecker._find_node pour respecter les mocks de test."""
    mod = sys.modules.get("clipboard_watcher.syntax_checker")
    checker = getattr(mod, "SyntaxChecker", None) if mod is not None else None
    finder = getattr(checker, "_find_node", None)
    return finder() if callable(finder) else find_native_node()


def check_js_syntax(
    file_path: str,
    rel_path: str,
    source: str,
    extract_ctx_fn: Callable[[str, Optional[int]], str],
) -> Optional[Dict[str, object]]:
    """Contrôle la syntaxe JS via node natif ou repli Python."""
    node_bin: Optional[str] = _resolve_active_node()
    if not node_bin:
        return check_js_delimiters_fast(rel_path, source, extract_ctx_fn)
    no_win: int = (
        getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
        if os.name == "nt"
        else 0
    )
    proc = subprocess.run(
        [node_bin, "--check", file_path],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=10,
        check=False,
        creationflags=no_win,
    )
    if proc.returncode == 0:
        return None
    raw_err: str = ((proc.stderr or "") + "\n" + (proc.stdout or "")).strip()
    return _format_node_js_error(rel_path, source, raw_err, extract_ctx_fn)

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Contrôle de taille des fichiers sources (<= 250 lignes) et fonctions (<= 35 lignes).

import ast
import os
import re
from typing import List, Set, Tuple

MAX_FILE_LINES: int = 250
MAX_FUNCTION_LINES: int = 35
TARGET_EXTENSIONS: Set[str] = {".py", ".js", ".css", ".html"}
SKIP_DIRS: Set[str] = {
    "tests", "__pycache__", ".venv", "venv", ".git",
    ".watch_clipboard", ".native_host", "node_modules", "build", "dist",
}
JS_FUNC_RE = re.compile(
    r"^\s*(?:async\s+)?(?:function\s+([A-Za-z_$][\w$]*)|"
    r"(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>|"
    r"([A-Za-z_$][\w$]*)\s*\([^;]*\)\s*\{)"
)
JS_CONTROL_KEYWORDS: Set[str] = {"if", "for", "while", "switch", "catch", "constructor"}


def _check_python_functions(source: str, rel_path: str, max_func_lines: int) -> List[str]:
    """Vérifie la longueur de chaque fonction ou méthode Python via AST."""
    violations: List[str] = []
    try:
        tree = ast.parse(source, filename=rel_path)
    except SyntaxError:
        return violations
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            end_ln: int = getattr(node, "end_lineno", node.lineno)
            span: int = end_ln - node.lineno + 1
            if span > max_func_lines:
                violations.append(
                    f"{rel_path}::{node.name} (ligne {node.lineno}): {span} lignes > {max_func_lines}"
                )
    return violations
def _check_js_functions(lines: List[str], rel_path: str, max_func_lines: int) -> List[str]:
    """Détecte les fonctions ou méthodes JavaScript dépassant max_func_lines."""
    violations: List[str] = []
    idx: int = 0
    total: int = len(lines)
    while idx < total:
        match = JS_FUNC_RE.match(lines[idx])
        if not match or "{" not in lines[idx]:
            idx += 1
            continue
        func_name: str = next((g for g in match.groups() if g), "anonymous")
        if func_name in JS_CONTROL_KEYWORDS:
            idx += 1
            continue
        depth: int = lines[idx].count("{") - lines[idx].count("}")
        end_idx: int = idx
        while end_idx + 1 < total and depth > 0:
            end_idx += 1
            depth += lines[end_idx].count("{") - lines[end_idx].count("}")
        span: int = end_idx - idx + 1
        if span > max_func_lines:
            violations.append(
                f"{rel_path}::{func_name} (ligne {idx + 1}): {span} lignes > {max_func_lines}"
            )
        idx += 1
    return violations


def check_directory_sizes(
    top_dir: str,
    max_file_lines: int = MAX_FILE_LINES,
    max_func_lines: int = MAX_FUNCTION_LINES,
) -> Tuple[List[str], List[str]]:
    """Audite tous les fichiers sources d'une arborescence et retourne (erreurs_fichiers, erreurs_fonctions)."""
    file_violations: List[str] = []
    func_violations: List[str] = []
    for curr_root, dirs, files in os.walk(top_dir):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS and not d.startswith("."))
        for fname in sorted(files):
            ext: str = os.path.splitext(fname)[1].lower()
            if ext not in TARGET_EXTENSIONS or fname.startswith("test_") or fname.endswith(".test.js"):
                continue
            full_path: str = os.path.join(curr_root, fname)
            rel_path: str = os.path.relpath(full_path, top_dir).replace("\\", "/")
            try:
                with open(full_path, "r", encoding="utf-8", errors="replace") as f_in:
                    source: str = f_in.read()
            except OSError:
                continue
            lines: List[str] = source.splitlines()
            if len(lines) > max_file_lines:
                file_violations.append(f"{rel_path}: {len(lines)} lignes > {max_file_lines}")
            if ext == ".py":
                func_violations.extend(_check_python_functions(source, rel_path, max_func_lines))
            elif ext == ".js":
                func_violations.extend(_check_js_functions(lines, rel_path, max_func_lines))
    return file_violations, func_violations

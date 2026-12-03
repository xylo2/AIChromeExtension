# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Extraction des signatures, fichiers Git modifiés et contrats d'interface frères.

"""Module skeleton.py."""
import ast
from pathlib import Path
import re
import subprocess
from typing import Callable, List, Set, Tuple


def _extract_python_skeleton(source: str) -> str:
    """Extrait les imports et signatures de classes/fonctions d'un source Python."""
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return source
    lines: List[str] = source.splitlines()
    out: List[str] = []
    for node in tree.body:
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            out.append(lines[node.lineno - 1])
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            out.append(lines[node.lineno - 1] + " ...")
        elif isinstance(node, ast.ClassDef):
            out.append(lines[node.lineno - 1])
            for item in node.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    out.append(lines[item.lineno - 1] + " ...")
    return "\n".join(out) if out else source


def _extract_js_skeleton(source: str) -> str:
    """Extrait les déclarations de classes, fonctions et constantes d'un source JS."""
    sig_re = re.compile(
        r"^\s*(?:export\s+)?(?:class\s+\w+|async\s+\w+\s*\(|"
        r"(?:const|let|var)\s+\w+\s*=|\w+\s*\([^;]*\)\s*\{)"
    )
    out: List[str] = [ln.rstrip() for ln in source.splitlines() if sig_re.match(ln)]
    return "\n".join(out) if out else source


def extract_skeleton(ext_low: str, source: str) -> str:
    """Sélectionne l'extracteur de squelette selon l'extension du fichier."""
    if ext_low == ".py":
        return _extract_python_skeleton(source)
    if ext_low == ".js":
        return _extract_js_skeleton(source)
    return source
def detect_git_modified_files(root_dir: Path) -> Set[str]:
    """Retourne les chemins relatifs des fichiers modifiés ou non suivis dans root_dir."""
    try:
        top_p = subprocess.run(
            ["git", "rev-parse", "--show-toplevel"],
            cwd=str(root_dir), capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=10, check=False,
        )
        if top_p.returncode != 0 or not top_p.stdout.strip():
            return set()
        git_root = Path(top_p.stdout.strip()).resolve()
        st_p = subprocess.run(
            ["git", "-c", "core.quotePath=false", "status", "--porcelain", "-uall"],
            cwd=str(git_root), capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=15, check=False,
        )
        sep_back: str = chr(92)
        modified: Set[str] = set()
        for raw_ln in st_p.stdout.splitlines():
            if len(raw_ln) >= 4:
                rel_raw = raw_ln[3:].strip().strip('"').split(" -> ")[-1]
                full_p = (git_root / rel_raw.replace(sep_back, "/")).resolve()
                try:
                    modified.add(full_p.relative_to(root_dir).as_posix().lower())
                except ValueError:
                    continue
        return modified
    except Exception:
        return set()


def collect_sibling_interface_docs(
    root_dir: Path,
    excluded_dirs: Set[str],
    format_rel_fn: Callable[[str], str],
    read_raw_fn: Callable[[Path], str],
) -> List[Tuple[str, str, int]]:
    """Collecte les contrats doc(s)/*_interface.md des projets frères de la racine."""
    parent_root: Path = root_dir.parent
    if not parent_root.is_dir() or parent_root == root_dir:
        return []
    collected: List[Tuple[str, str, int]] = []
    for sibling in sorted(parent_root.iterdir(), key=lambda p: p.name.lower()):
        if not sibling.is_dir() or sibling.resolve() == root_dir:
            continue
        if sibling.name in excluded_dirs or sibling.name.startswith("."):
            continue
        for doc_folder_name in ("doc", "docs"):
            doc_dir: Path = sibling / doc_folder_name
            if not doc_dir.is_dir():
                continue
            for md_file in sorted(doc_dir.iterdir(), key=lambda p: p.name.lower()):
                if not md_file.is_file() or not md_file.name.lower().endswith("_interface.md"):
                    continue
                rel_label: str = format_rel_fn(f"../{sibling.name}/{doc_folder_name}/{md_file.name}")
                normalized: str = read_raw_fn(md_file).rstrip() + "\n"
                collected.append((rel_label, normalized, len(normalized.splitlines())))
    return collected

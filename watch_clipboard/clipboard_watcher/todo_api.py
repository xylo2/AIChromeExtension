# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Découverte, lecture et écriture sécurisée des fichiers TODO du projet actif.

"""Module todo_api.py."""
import os
from typing import Callable, Dict, List, Optional, Tuple

TODO_CANDIDATES: Tuple[str, ...] = ("TODO.md", "todo.md", "Todo.md")
TODO_SUBDIRS: Tuple[str, ...] = ("docs", "doc")


def _normalize_rel_todo(raw_file: str) -> str:
    """Normalise un chemin relatif de fichier TODO en format POSIX."""
    return str(raw_file or "").strip().replace("\\", "/").lstrip("/")


def _resolve_explicit_todo(
    base_real: str,
    clean_rel: str,
    is_within_roots_fn: Callable[[str, List[str]], bool],
) -> Optional[str]:
    """Valide et résout un chemin relatif explicite de fichier TODO."""
    parts: List[str] = [p for p in clean_rel.split("/") if p]
    is_root_todo: bool = len(parts) == 1 and parts[0].lower() == "todo.md"
    is_doc_todo: bool = (
        len(parts) == 2
        and parts[0].lower() in TODO_SUBDIRS
        and parts[1].lower().startswith("todo_")
        and parts[1].lower().endswith(".md")
    )
    if not (is_root_todo or is_doc_todo):
        return None
    resolved: str = os.path.realpath(os.path.join(base_real, *parts))
    if is_within_roots_fn(resolved, [base_real]) and os.path.isfile(resolved):
        return resolved
    return None


def _find_root_todo_case_insensitive(
    base_real: str,
    is_within_roots_fn: Callable[[str, List[str]], bool],
) -> Optional[str]:
    """Localise TODO.md à la racine quelle que soit sa casse."""
    try:
        entries_by_low = {
            name.lower(): name
            for name in os.listdir(base_real)
            if os.path.isfile(os.path.join(base_real, name))
        }
    except OSError:
        return None
    for cand in TODO_CANDIDATES:
        actual: Optional[str] = entries_by_low.get(cand.lower())
        if actual:
            resolved: str = os.path.realpath(os.path.join(base_real, actual))
            if is_within_roots_fn(resolved, [base_real]) and os.path.isfile(
                resolved
            ):
                return resolved
    return None
def discover_project_todo_files(
    project_dir: str,
    is_within_roots_fn: Callable[[str, List[str]], bool],
) -> List[Dict[str, str]]:
    """Retourne la liste des fichiers TODO (racine + doc(s)/TODO_*.md)."""
    base_real: str = os.path.realpath(project_dir)
    if not os.path.isdir(base_real):
        return []
    found: List[Dict[str, str]] = []
    seen_rel: set[str] = set()
    root_path: Optional[str] = _find_root_todo_case_insensitive(
        base_real, is_within_roots_fn
    )
    if root_path:
        root_name: str = os.path.basename(root_path)
        found.append({"path": root_name, "label": root_name})
        seen_rel.add(root_name.lower())
    for sub_name in TODO_SUBDIRS:
        sub_dir: str = os.path.join(base_real, sub_name)
        if not os.path.isdir(sub_dir):
            continue
        for fname in sorted(os.listdir(sub_dir), key=str.lower):
            low: str = fname.lower()
            if not (low.startswith("todo_") and low.endswith(".md")):
                continue
            rel_posix: str = f"{sub_name}/{fname}"
            if rel_posix.lower() in seen_rel:
                continue
            resolved: str = os.path.realpath(os.path.join(sub_dir, fname))
            if is_within_roots_fn(resolved, [base_real]) and os.path.isfile(
                resolved
            ):
                seen_rel.add(rel_posix.lower())
                short_lbl: str = fname[5:-3].replace("_", " ").strip() or fname
                found.append({"path": rel_posix, "label": short_lbl})
    return found


def find_project_todo_path(
    project_dir: str,
    is_within_roots_fn: Callable[[str, List[str]], bool],
    rel_file: str = "",
) -> Optional[str]:
    """Retourne le chemin réel d'un fichier TODO autorisé ou None."""
    base_real: str = os.path.realpath(project_dir)
    if not os.path.isdir(base_real):
        return None
    clean_rel: str = _normalize_rel_todo(rel_file)
    if clean_rel:
        return _resolve_explicit_todo(base_real, clean_rel, is_within_roots_fn)
    root_found: Optional[str] = _find_root_todo_case_insensitive(
        base_real, is_within_roots_fn
    )
    if root_found:
        return root_found
    for item in discover_project_todo_files(base_real, is_within_roots_fn):
        resolved: str = os.path.realpath(
            os.path.join(base_real, item["path"])
        )
        if is_within_roots_fn(resolved, [base_real]) and os.path.isfile(
            resolved
        ):
            return resolved
    return None


def read_project_todo(
    project_dir: str,
    is_within_roots_fn: Callable[[str, List[str]], bool],
    rel_file: str = "",
) -> Tuple[bool, str, str]:
    """Lit le contenu UTF-8 d'un fichier TODO autorisé du projet actif."""
    todo_path: Optional[str] = find_project_todo_path(
        project_dir, is_within_roots_fn, rel_file=rel_file
    )
    if not todo_path:
        return False, "", "Fichier TODO introuvable dans le projet."
    base_real: str = os.path.realpath(project_dir)
    rel_disp: str = os.path.relpath(todo_path, base_real).replace("\\", "/")
    try:
        with open(todo_path, "r", encoding="utf-8", errors="replace") as f_todo:
            return True, rel_disp, f_todo.read()
    except OSError as exc:
        return False, "", str(exc)


def write_project_todo(
    project_dir: str,
    content: str,
    is_within_roots_fn: Callable[[str, List[str]], bool],
    rel_file: str = "",
) -> Tuple[bool, str, str]:
    """Écrit le contenu UTF-8 modifié dans un fichier TODO autorisé."""
    todo_path: Optional[str] = find_project_todo_path(
        project_dir, is_within_roots_fn, rel_file=rel_file
    )
    if not todo_path:
        return False, "", "Fichier TODO introuvable dans le projet."
    base_real: str = os.path.realpath(project_dir)
    rel_disp: str = os.path.relpath(todo_path, base_real).replace("\\", "/")
    normalized: str = (
        str(content or "").replace("\r\n", "\n").replace("\r", "\n")
    )
    try:
        with open(todo_path, "w", encoding="utf-8", newline="\n") as f_todo:
            f_todo.write(normalized)
        return True, rel_disp, "Fichier TODO enregistré."
    except OSError as exc:
        return False, "", str(exc)

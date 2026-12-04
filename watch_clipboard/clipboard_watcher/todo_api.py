# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Détection, lecture et écriture sécurisée du fichier TODO.md à la racine d'un projet.

"""Module todo_api.py."""
import os
from typing import Callable, List, Optional, Tuple

TODO_CANDIDATES: Tuple[str, ...] = ("TODO.md", "todo.md", "Todo.md")


def find_project_todo_path(
    project_dir: str,
    is_within_roots_fn: Callable[[str, List[str]], bool],
) -> Optional[str]:
    """Retourne le chemin réel de TODO.md à la racine de project_dir ou None."""
    base_real: str = os.path.realpath(project_dir)
    if not os.path.isdir(base_real):
        return None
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
        if not actual:
            continue
        resolved: str = os.path.realpath(os.path.join(base_real, actual))
        if is_within_roots_fn(resolved, [base_real]) and os.path.isfile(resolved):
            return resolved
    return None


def read_project_todo(
    project_dir: str,
    is_within_roots_fn: Callable[[str, List[str]], bool],
) -> Tuple[bool, str, str]:
    """Lit le contenu UTF-8 de TODO.md à la racine du projet actif."""
    todo_path: Optional[str] = find_project_todo_path(project_dir, is_within_roots_fn)
    if not todo_path:
        return False, "", "Fichier TODO.md introuvable à la racine du projet."
    try:
        with open(todo_path, "r", encoding="utf-8", errors="replace") as f_todo:
            return True, os.path.basename(todo_path), f_todo.read()
    except OSError as exc:
        return False, "", str(exc)


def write_project_todo(
    project_dir: str,
    content: str,
    is_within_roots_fn: Callable[[str, List[str]], bool],
) -> Tuple[bool, str, str]:
    """Écrit le contenu UTF-8 modifié dans TODO.md à la racine du projet actif."""
    todo_path: Optional[str] = find_project_todo_path(project_dir, is_within_roots_fn)
    if not todo_path:
        return False, "", "Fichier TODO.md introuvable à la racine du projet."
    normalized: str = str(content or "").replace("\r\n", "\n").replace("\r", "\n")
    try:
        with open(todo_path, "w", encoding="utf-8", newline="\n") as f_todo:
            f_todo.write(normalized)
        return True, os.path.basename(todo_path), "Fichier TODO enregistré."
    except OSError as exc:
        return False, "", str(exc)

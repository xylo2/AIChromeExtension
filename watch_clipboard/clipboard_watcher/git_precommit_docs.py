# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Collecte documentaire, lecture réparée et diagnostic git push."""

import os
from typing import Callable, List, Tuple


def collect_project_docs_sections(
    target_dir: str,
    is_within_roots_fn: Callable[[str, List[str]], bool],
) -> List[str]:
    """Lit les fichiers Markdown de documentation du projet."""
    base_real: str = os.path.realpath(target_dir)
    proj_name: str = os.path.basename(base_real) or "."
    doc_candidates: List[str] = ["TODO.md", "JOURNAL_REORIENTATIONS_IA.md"]
    for sub in ("docs", "doc"):
        sub_dir: str = os.path.join(base_real, sub)
        if os.path.isdir(sub_dir):
            for fn in sorted(os.listdir(sub_dir)):
                if fn.lower().endswith(".md"):
                    doc_candidates.append(f"{sub}/{fn}")
    sections: List[str] = []
    for rel_doc in doc_candidates:
        full_doc: str = os.path.realpath(os.path.join(base_real, rel_doc))
        if os.path.isfile(full_doc) and is_within_roots_fn(
            full_doc, [base_real]
        ):
            with open(full_doc, "r", encoding="utf-8", errors="replace") as fd:
                sections.append(f"--- {proj_name}/{rel_doc} ---\n{fd.read()}")
    return sections


def format_git_push_diagnostic(raw_output: str) -> str:
    """Extrait le diagnostic principal et un conseil d'un échec push."""
    lines: List[str] = [ln.strip() for ln in raw_output.splitlines() if ln.strip()]
    if not lines:
        return "Échec de git push (sortie vide)."
    prefixes: Tuple[str, ...] = (
        "fatal:", "error:", "! [", "remote: error", "permission denied",
    )
    important: List[str] = [
        ln for ln in lines if any(ln.lower().startswith(p) for p in prefixes)
    ]
    summary: str = " | ".join(important[:2]) if important else lines[-1]
    low: str = raw_output.lower()
    if "terminal prompts disabled" in low or "could not read username" in low:
        summary += (
            "\nConseil : exécutez "
            "`git config --global credential.helper manager` dans un terminal."
        )
    if len(lines) > 1:
        return f"{summary}\n\nSortie complète Git :\n{raw_output.strip()}"
    return summary


def read_repaired_files_sections(
    base_root: str, safe_files: List[str]
) -> Tuple[List[str], List[str]]:
    """Lit le contenu des fichiers réparés existants sur disque."""
    sections: List[str] = []
    read_paths: List[str] = []
    for rel in safe_files:
        full_p: str = os.path.realpath(os.path.join(base_root, rel))
        if os.path.isfile(full_p):
            with open(full_p, "r", encoding="utf-8", errors="replace") as fi:
                sections.append(f"--- {rel} ---\n{fi.read()}")
            read_paths.append(rel)
    return sections, read_paths

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Collecte documentaire, diff Git, commit et diagnostic git push."""

import os
from typing import Any, Callable, List, Tuple


def _line_has_push_prefix(line: str, prefixes: Tuple[str, ...]) -> bool:
    """Indique si la ligne débute par un préfixe d'erreur Git."""
    low_line: str = line.lower()
    for prefix in prefixes:
        if low_line.startswith(prefix):
            return True
    return False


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
        if os.path.isfile(full_doc) and is_within_roots_fn(full_doc, [base_real]):
            with open(full_doc, "r", encoding="utf-8", errors="replace") as fd:
                sections.append(f"--- {proj_name}/{rel_doc} ---\n{fd.read()}")
    return sections


def format_git_push_diagnostic(raw_output: str) -> str:
    """Extrait le diagnostic principal et un conseil d'un échec push."""
    lines: List[str] = []
    for ln in raw_output.splitlines():
        if ln.strip():
            lines.append(ln.strip())
    if not lines:
        return "Échec de git push (sortie vide)."
    prefixes: Tuple[str, ...] = (
        "fatal:",
        "error:",
        "! [",
        "remote: error",
        "permission denied",
    )
    important: List[str] = []
    for ln in lines:
        if _line_has_push_prefix(ln, prefixes):
            important.append(ln)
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


def _collect_untracked_sections(
    git_root: str,
    diffable: List[str],
    run_fn: Callable[..., Any],
    summarize_test_fn: Callable[[str, str], str],
) -> List[str]:
    """Construit les sections de contenu pour les fichiers non suivis."""
    ut_cmd: List[str] = [
        "git",
        "-c",
        "safe.directory=*",
        "-c",
        "core.quotepath=false",
        "ls-files",
        "--others",
        "--exclude-standard",
        "--",
        *diffable,
    ]
    ut_proc = run_fn(
        ut_cmd,
        cwd=git_root,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    untracked_set: set[str] = set()
    for raw_ut in (ut_proc.stdout or "").splitlines():
        clean_ut: str = raw_ut.strip().strip('"').replace("\\", "/")
        if clean_ut:
            untracked_set.add(clean_ut)
    sections: List[str] = []
    for rel in diffable:
        full_p: str = os.path.join(git_root, rel)
        if rel.replace("\\", "/") in untracked_set and os.path.isfile(full_p):
            with open(full_p, "r", encoding="utf-8", errors="replace") as f_ut:
                summary: str = summarize_test_fn(rel, f_ut.read())
                sections.append(f"=== NOUVEAU FICHIER : {rel} ===\n" + summary)
    return sections


def build_selected_diff_text(
    git_root: str,
    clean_files: List[str],
    run_fn: Callable[..., Any],
    is_noisy_fn: Callable[[str], bool],
    tracked_diff_fn: Callable[..., List[str]],
    summarize_test_fn: Callable[[str, str], str],
) -> str:
    """Construit le rapport status + diff (-U2) + nouveaux fichiers."""
    diffable: List[str] = []
    for fname in clean_files:
        if not is_noisy_fn(fname):
            diffable.append(fname)
    chunks: List[str] = []
    st_cmd: List[str] = [
        "git",
        "-c",
        "safe.directory=*",
        "status",
        "--short",
        "--",
        *clean_files,
    ]
    st_proc = run_fn(
        st_cmd,
        cwd=git_root,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=15,
        check=False,
    )
    if st_proc.stdout.strip():
        chunks.append("=== GIT STATUS ===\n" + st_proc.stdout.strip())
    if diffable:
        chunks.extend(tracked_diff_fn(git_root, diffable, run_fn))
        chunks.extend(
            _collect_untracked_sections(git_root, diffable, run_fn, summarize_test_fn)
        )
    body: str = "\n\n".join(chunks).strip()
    return body or "Modifications sélectionnées sans diff textuel."


def run_git_stage_and_commit(
    git_root: str,
    env: dict,
    clean_msg: str,
    safe_files: List[str],
    run_fn: Callable[..., Any],
) -> Tuple[bool, str]:
    """Indexe les fichiers ciblés puis exécute git commit."""
    if safe_files:
        run_fn(
            ["git", "-c", "safe.directory=*", "reset", "-q"],
            cwd=git_root,
            env=env,
            capture_output=True,
            timeout=15,
            check=False,
        )
        add_cmd = ["git", "-c", "safe.directory=*", "add", "-A", "--", *safe_files]
    else:
        add_cmd = ["git", "-c", "safe.directory=*", "add", "-A"]
    add_proc = run_fn(
        add_cmd,
        cwd=git_root,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=20,
        check=False,
    )
    if add_proc.returncode != 0:
        err_add = add_proc.stderr or add_proc.stdout or "Échec de git add."
        return False, err_add.strip()
    proc = run_fn(
        ["git", "-c", "safe.directory=*", "commit", "-m", clean_msg],
        cwd=git_root,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=25,
        check=False,
    )
    out: str = (proc.stdout or proc.stderr or "").strip()
    return (True, out) if proc.returncode == 0 else (False, out or "Échec commit.")

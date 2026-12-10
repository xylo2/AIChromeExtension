# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Nettoyage pré-commit, diff compact et collecte de documentation projet."""

import fnmatch
import os
from pathlib import Path
import re
import sys
from typing import Any, Callable, List, Optional, Tuple

NOISY_DIFF_PATTERNS: Tuple[str, ...] = (
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "poetry.lock",
    "*.min.js",
    "*.min.css",
    "*.map",
    "*.png",
    "*.jpg",
    "*.jpeg",
    "*.ico",
    "*.woff2",
)
TEXT_CLEANUP_EXTS: Tuple[str, ...] = (
    ".py", ".js", ".ts", ".json", ".html", ".css", ".md",
    ".ini", ".toml", ".txt", ".yml", ".yaml", ".xml", ".sh",
)


def repair_urls_before_commit(root_cand: Path) -> None:
    """Répare les URLs/SVG via tests_runner en lisant pyproject.toml."""
    try:
        from tests_runner.config_loader import load_project_config
        from tests_runner.url_fixer import repair_project_urls
    except ModuleNotFoundError:
        sibling_src: Path = root_cand.parent / "TestsRunner" / "src"
        if sibling_src.is_dir() and str(sibling_src) not in sys.path:
            sys.path.insert(0, str(sibling_src))
        try:
            from tests_runner.config_loader import load_project_config
            from tests_runner.url_fixer import repair_project_urls
        except Exception:
            return
    cfg = load_project_config(str(root_cand))
    repair_project_urls(
        root_cand,
        extra_excluded_dirs=cfg.get("extra_excluded_dirs", []),
        extra_artifacts=cfg.get("temp_artifacts", []),
        extra_domains=cfg.get("canonical_domains", {}),
        url_replacements=cfg.get("url_replacements", {}),
        repo_name=str(cfg.get("repo_name", "")),
    )
def filter_valid_git_paths(
    git_root: str,
    files: List[str],
    is_within_roots_fn: Callable[[str, List[str]], bool],
) -> List[str]:
    """Valide et normalise les chemins relatifs sélectionnés sous git_root."""
    valid: List[str] = []
    for item in files:
        clean: str = str(item).strip().replace("\\", "/")
        if not clean or clean.startswith("/") or os.path.isabs(clean):
            continue
        resolved: str = os.path.realpath(os.path.join(git_root, clean))
        if is_within_roots_fn(resolved, [git_root]):
            valid.append(clean)
    return valid


def is_noisy_diff_file(rel: str) -> bool:
    """Indique si un fichier binaire ou verrou doit être exclu du diff."""
    bname: str = os.path.basename(rel).lower()
    for pat in NOISY_DIFF_PATTERNS:
        if fnmatch.fnmatch(bname, pat):
            return True
    return False


def summarize_untracked_test(rel: str, content: str) -> str:
    """Condense les nouveaux fichiers de tests volumineux en signatures."""
    low: str = rel.lower()
    is_test: bool = (
        "/tests/" in f"/{low}"
        or os.path.basename(low).startswith("test_")
        or low.endswith((".test.js", ".spec.js"))
    )
    if not is_test or len(content) <= 3500:
        return content[:12000]
    test_defs: List[str] = []
    for ln in content.splitlines():
        if re.match(r"^\s*(?:async\s+)?(?:def\s+test_|test\(|it\()", ln):
            test_defs.append(ln.strip())
    summary: str = "\n".join(test_defs[:40]) or content[:2500]
    total_ln: int = len(content.splitlines())
    return f"[Résumé nouveau fichier de tests ({total_ln} lignes)]\n{summary}"


def collect_tracked_diff(
    git_root: str, diffable: List[str], run_fn: Callable[..., Any]
) -> List[str]:
    """Exécute git diff -U2 sur HEAD ou l'index et l'arbre de travail."""
    chunks: List[str] = []
    head_proc = run_fn(
        ["git", "-c", "safe.directory=*", "rev-parse", "--verify", "HEAD"],
        cwd=git_root, capture_output=True, check=False,
    )
    has_head: bool = head_proc.returncode == 0
    diff_target: str = "HEAD" if has_head else "--cached"
    diff_cmd: List[str] = [
        "git", "-c", "safe.directory=*", "diff", "-U2", diff_target, "--", *diffable,
    ]
    diff_proc = run_fn(
        diff_cmd, cwd=git_root, capture_output=True, text=True,
        encoding="utf-8", errors="replace", timeout=20, check=False,
    )
    if diff_proc.stdout.strip():
        chunks.append("=== GIT DIFF ===\n" + diff_proc.stdout.strip())
    if not has_head:
        wt_proc = run_fn(
            ["git", "-c", "safe.directory=*", "diff", "-U2", "--", *diffable],
            cwd=git_root, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=20, check=False,
        )
        if wt_proc.stdout.strip():
            chunks.append("=== GIT DIFF (WORKING TREE) ===\n" + wt_proc.stdout.strip())
    return chunks
def collect_project_docs_sections(
    target_dir: str, is_within_roots_fn: Callable[[str, List[str]], bool]
) -> List[str]:
    """Lit les fichiers Markdown de documentation du projet pour vérification."""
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
            with open(full_doc, "r", encoding="utf-8", errors="replace") as f_doc:
                sections.append(f"--- {proj_name}/{rel_doc} ---\n{f_doc.read()}")
    return sections


def format_git_push_diagnostic(raw_output: str) -> str:
    """Extrait le diagnostic principal et un conseil d'un échec push."""
    lines: List[str] = [ln.strip() for ln in raw_output.splitlines() if ln.strip()]
    if not lines:
        return "Échec de git push (sortie vide)."
    prefixes: Tuple[str, ...] = ("fatal:", "error:", "! [", "remote: error", "permission denied")
    important: List[str] = [ln for ln in lines if any(ln.lower().startswith(p) for p in prefixes)]
    summary: str = " | ".join(important[:2]) if important else lines[-1]
    low_out: str = raw_output.lower()
    if "terminal prompts disabled" in low_out or "could not read username" in low_out:
        summary += "\nConseil : exécutez `git config --global credential.helper manager` dans un terminal."
    return f"{summary}\n\nSortie complète Git :\n{raw_output.strip()}" if len(lines) > 1 else summary


def read_repaired_files_sections(
    base_root: str, safe_files: List[str]
) -> Tuple[List[str], List[str]]:
    """Lit le contenu des fichiers réparés existants sur disque."""
    sections: List[str] = []
    read_paths: List[str] = []
    for rel in safe_files:
        full_p: str = os.path.realpath(os.path.join(base_root, rel))
        if os.path.isfile(full_p):
            with open(full_p, "r", encoding="utf-8", errors="replace") as f_in:
                sections.append(f"--- {rel} ---\n{f_in.read()}")
            read_paths.append(rel)
    return sections, read_paths
def _list_untracked_or_modified(git_root: str, run_fn: Callable[..., Any]) -> List[str]:
    """Retourne les chemins relatifs non supprimés de git status --porcelain."""
    st_p = run_fn(
        ["git", "-c", "safe.directory=*", "-c", "core.quotePath=false", "status", "--porcelain", "-uall"],
        cwd=git_root, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=15, check=False,
    )
    paths: List[str] = []
    for raw_ln in getattr(st_p, "stdout", "").splitlines():
        if len(raw_ln) >= 4 and "D" not in raw_ln[:2]:
            paths.append(raw_ln[3:].strip().strip('"').split(" -> ")[-1].replace("\\", "/"))
    return paths


def normalize_modified_text_files(
    git_root: str,
    run_fn: Callable[..., Any],
    is_within_roots_fn: Callable[[str, List[str]], bool],
    target_files: Optional[List[str]] = None,
) -> int:
    """Normalise les fins de ligne LF et supprime les espaces traînants."""
    candidates: List[str] = list(target_files) if target_files else _list_untracked_or_modified(git_root, run_fn)
    cleaned_count: int = 0
    for rel in candidates:
        if Path(rel).suffix.lower() not in TEXT_CLEANUP_EXTS:
            continue
        full_p: Path = (Path(git_root) / rel).resolve()
        if not full_p.is_file() or not is_within_roots_fn(str(full_p), [git_root]):
            continue
        try:
            raw_bytes: bytes = full_p.read_bytes()
            raw_txt: str = raw_bytes.decode("utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        clean_txt: str = "\n".join(ln.rstrip(" \t") for ln in raw_txt.replace("\r\n", "\n").replace("\r", "\n").split("\n"))
        if clean_txt and not clean_txt.endswith("\n"):
            clean_txt += "\n"
        clean_bytes: bytes = clean_txt.encode("utf-8")
        if clean_bytes != raw_bytes:
            full_p.write_bytes(clean_bytes)
            cleaned_count += 1
    return cleaned_count

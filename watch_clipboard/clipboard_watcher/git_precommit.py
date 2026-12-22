# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Nettoyage pré-commit, garde-fou E2E et collecte docs."""

import fnmatch
import json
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
    ".py",
    ".js",
    ".ts",
    ".json",
    ".html",
    ".css",
    ".md",
    ".ini",
    ".toml",
    ".txt",
    ".yml",
    ".yaml",
    ".xml",
    ".sh",
)


def verify_chrome_e2e_before_commit(
    git_root: str, target_files: Optional[List[str]] = None
) -> Tuple[bool, str]:
    """Exige une validation E2E Chromium récente si ChromeAI/."""
    root_p: Path = Path(git_root).resolve()
    candidates: List[str] = list(target_files) if target_files else []
    chrome_files: List[Path] = []
    for rel in candidates:
        norm: str = rel.replace("\\", "/").lstrip("/")
        if norm.startswith("ChromeAI/") or "/ChromeAI/" in f"/{norm}":
            fp: Path = (root_p / norm).resolve()
            if fp.is_file():
                chrome_files.append(fp)
    if not chrome_files:
        return True, ""
    latest_mtime: float = max(fp.stat().st_mtime for fp in chrome_files)
    stamp_candidates: List[Path] = [
        root_p / ".watch_clipboard" / "e2e_chromium_ok.json",
        root_p / "tools" / ".watch_clipboard" / "e2e_chromium_ok.json",
    ]
    for stamp_p in stamp_candidates:
        if not stamp_p.is_file():
            continue
        try:
            data = json.loads(stamp_p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        stamp_ts: float = float(data.get("timestamp", 0.0))
        if data.get("passed") is True and stamp_ts >= latest_mtime:
            return True, ""
    return (
        False,
        "Tests navigateur E2E requis avant commit sur ChromeAI/ : "
        "exécute `python tools/run_tests_clip.py --no-clipboard --e2e`.",
    )


def repair_urls_before_commit(root_cand: Path) -> None:
    """Répare les URLs/SVG via tests_runner et pyproject.toml."""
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
    """Valide et normalise les chemins sélectionnés sous git_root."""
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
    """Indique si un fichier binaire ou verrou est exclu du diff."""
    bname: str = os.path.basename(rel).lower()
    for pat in NOISY_DIFF_PATTERNS:
        if fnmatch.fnmatch(bname, pat):
            return True
    return False


def summarize_untracked_test(rel: str, content: str) -> str:
    """Condense les nouveaux fichiers de tests volumineux."""
    low: str = rel.lower()
    is_test: bool = (
        "/tests/" in f"/{low}"
        or os.path.basename(low).startswith("test_")
        or low.endswith((".test.js", ".spec.js"))
    )
    if not is_test or len(content) <= 3500:
        return content[:12000]
    pat = r"^\s*(?:async\s+)?(?:def\s+test_|test\(|it\()"
    test_defs: List[str] = [
        ln.strip() for ln in content.splitlines() if re.match(pat, ln)
    ]
    summary: str = "\n".join(test_defs[:40]) or content[:2500]
    nb_lines: int = len(content.splitlines())
    return f"[Résumé nouveau fichier de tests ({nb_lines} lignes)]\n{summary}"


from clipboard_watcher.git_precommit_docs import (  # noqa: E402, F401
    collect_project_docs_sections,
    format_git_push_diagnostic,
    read_repaired_files_sections,
)


def collect_tracked_diff(
    git_root: str, diffable: List[str], run_fn: Callable[..., Any]
) -> List[str]:
    """Exécute git diff -U2 sur HEAD ou l'index et l'arbre."""
    chunks: List[str] = []
    head_cmd = ["git", "-c", "safe.directory=*", "rev-parse", "--verify", "HEAD"]
    has_head: bool = (
        run_fn(head_cmd, cwd=git_root, capture_output=True, check=False).returncode == 0
    )
    diff_target: str = "HEAD" if has_head else "--cached"
    diff_cmd = [
        "git",
        "-c",
        "safe.directory=*",
        "diff",
        "-U2",
        diff_target,
        "--",
        *diffable,
    ]
    diff_proc = run_fn(
        diff_cmd,
        cwd=git_root,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=20,
        check=False,
    )
    if diff_proc.stdout.strip():
        chunks.append("=== GIT DIFF ===\n" + diff_proc.stdout.strip())
    if not has_head:
        wt_cmd = ["git", "-c", "safe.directory=*", "diff", "-U2", "--", *diffable]
        wt_proc = run_fn(
            wt_cmd,
            cwd=git_root,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=20,
            check=False,
        )
        if wt_proc.stdout.strip():
            chunks.append("=== GIT DIFF (WORKING TREE) ===\n" + wt_proc.stdout.strip())
    return chunks


def _list_untracked_or_modified(git_root: str, run_fn: Callable[..., Any]) -> List[str]:
    """Liste les chemins non supprimés depuis git status --porcelain."""
    cmd = [
        "git",
        "-c",
        "safe.directory=*",
        "-c",
        "core.quotePath=false",
        "status",
        "--porcelain",
        "-uall",
    ]
    st_p = run_fn(
        cmd,
        cwd=git_root,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=15,
        check=False,
    )
    out: List[str] = []
    for raw_ln in getattr(st_p, "stdout", "").splitlines():
        if len(raw_ln) >= 4 and "D" not in raw_ln[:2]:
            rel = raw_ln[3:].strip().strip('"').split(" -> ")[-1]
            out.append(rel.replace("\\", "/"))
    return out


def normalize_modified_text_files(
    git_root: str,
    run_fn: Callable[..., Any],
    is_within_roots_fn: Callable[[str, List[str]], bool],
    target_files: Optional[List[str]] = None,
) -> int:
    """Répare les URLs, normalise LF et retire les espaces traînants."""
    repair_urls_before_commit(Path(git_root))
    cands: List[str] = (
        list(target_files)
        if target_files
        else _list_untracked_or_modified(git_root, run_fn)
    )
    cleaned_count: int = 0
    for rel in cands:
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
        lines = raw_txt.replace("\r\n", "\n").replace("\r", "\n").split("\n")
        clean_txt: str = "\n".join(ln.rstrip(" \t") for ln in lines)
        if clean_txt and not clean_txt.endswith("\n"):
            clean_txt += "\n"
        clean_bytes: bytes = clean_txt.encode("utf-8")
        if clean_bytes != raw_bytes:
            full_p.write_bytes(clean_bytes)
            cleaned_count += 1
    return cleaned_count

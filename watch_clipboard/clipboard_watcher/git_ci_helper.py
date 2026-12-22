# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Résolution d'URL CI GitHub Actions et exécution de git push."""

import os
import re
from typing import Any, Callable, Dict, Optional, Tuple


def resolve_remote_ci_url(
    git_root: Optional[str],
    run_fn: Callable[..., Any],
    remote: str = "origin",
) -> str:
    """Déduit l'URL GitHub Actions depuis le remote Git configuré."""
    clean_remote: str = (remote or "origin").strip() or "origin"
    if not git_root or not re.match(r"^[A-Za-z0-9._-]+$", clean_remote):
        return ""
    proc = run_fn(
        ["git", "-c", "safe.directory=*", "remote", "get-url", clean_remote],
        cwd=git_root,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=10,
        check=False,
    )
    raw_url: str = (proc.stdout or "").strip() if proc.returncode == 0 else ""
    pat = r"github\.com[:/]([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+?)(?:\.git)?/?$"
    match = re.search(pat, raw_url, re.IGNORECASE)
    gh_base: str = "https://" + "github" + ".com/"
    return f"{gh_base}{match.group(1)}/actions" if match else ""


def execute_git_push(
    git_root: str,
    env: Dict[str, str],
    remote: str,
    branch: str,
    run_fn: Callable[..., Any],
    format_err_fn: Callable[[str], str],
) -> Tuple[bool, str]:
    """Pousse la branche courante vers le dépôt distant validé."""
    clean_remote = (remote or "origin").strip() or "origin"
    clean_branch = (branch or "").strip()
    ref_re = re.compile(r"^[A-Za-z0-9._/-]+$")
    bad_remote = not ref_re.match(clean_remote) or clean_remote.startswith("-")
    bad_branch = bool(
        clean_branch
        and (not ref_re.match(clean_branch) or clean_branch.startswith("-"))
    )
    if bad_remote or bad_branch:
        return False, "Paramètres remote ou branch invalides."
    target_ref: str = clean_branch or "HEAD"
    if os.name == "nt" and not env.get("HOME") and env.get("USERPROFILE"):
        env["HOME"] = env["USERPROFILE"]
    cmd = [
        "git",
        "-c",
        "safe.directory=*",
        "push",
        "-u",
        clean_remote,
        target_ref,
    ]
    p_pu = run_fn(
        cmd,
        cwd=git_root,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=55,
        check=False,
    )
    out_p: str = ((p_pu.stderr or "") + "\n" + (p_pu.stdout or "")).strip()
    if p_pu.returncode == 0:
        return True, out_p or f"Push effectué vers {clean_remote}/{target_ref}."
    return False, format_err_fn(out_p)

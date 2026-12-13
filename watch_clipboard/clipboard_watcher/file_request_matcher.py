# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Appariement des chemins candidats et recherche des tests liés."""

import os
import re
from typing import Callable, List, Set, Tuple

TEST_FILE_RE = re.compile(
    r"(?:^test_.*\.py$|_test\.py$|\.(?:test|spec)\.js$)",
    re.IGNORECASE,
)


def resolve_workspace_direct(
    workspace_real: str,
    clean: str,
    is_within_roots: Callable[[str, List[str]], bool],
) -> List[Tuple[str, str]]:
    """Résout un chemin directement sous la racine workspace."""
    rel_ws: str = clean[3:] if clean.startswith("../") else clean
    parts: List[str] = []
    for seg in rel_ws.split("/"):
        if seg:
            parts.append(seg)
    if len(parts) < 2 or ".." in parts:
        return []
    cand_abs: str = os.path.realpath(
        os.path.join(workspace_real, *parts)
    )
    ok_ws: bool = is_within_roots(cand_abs, [workspace_real])
    if not ok_ws or not os.path.isfile(cand_abs):
        return []
    norm_rel: str = os.path.relpath(
        cand_abs, workspace_real
    ).replace("\\", "/")
    return [(norm_rel, cand_abs)]


def match_single_candidate(
    workspace_real: str,
    raw_cand: str,
    indexed: List[Tuple[str, str]],
    proj_prefix: str,
    is_within_roots: Callable[[str, List[str]], bool],
) -> List[Tuple[str, str]]:
    """Résout un candidat par chemin exact, suffixe ou nom."""
    clean: str = raw_cand.strip().replace("\\", "/")
    clean = clean[2:] if clean.startswith("./") else clean
    if not clean:
        return []
    cross = resolve_workspace_direct(
        workspace_real, clean, is_within_roots
    )
    if cross:
        return cross
    if ".." in clean.split("/"):
        return []
    targets: Set[str] = {clean.lower()}
    if proj_prefix:
        targets.add(f"{proj_prefix}/{clean}".lower())
    direct: List[Tuple[str, str]] = []
    for item in indexed:
        if item[0].lower() in targets:
            direct.append(item)
    if direct:
        return direct
    suffix: str = f"/{clean.lower()}"
    by_suffix: List[Tuple[str, str]] = []
    for item in indexed:
        if item[0].lower().endswith(suffix):
            by_suffix.append(item)
    if by_suffix:
        return by_suffix
    if "/" not in clean:
        low_name: str = clean.lower()
        found: List[Tuple[str, str]] = []
        for item in indexed:
            if os.path.basename(item[0]).lower() == low_name:
                found.append(item)
        return found
    return []


def test_matches_stems(
    rel_p: str, abs_p: str, stems: Set[str]
) -> bool:
    """Vérifie si un fichier de tests cible un module résolu."""
    base_low: str = os.path.basename(rel_p).lower()
    for stem in stems:
        if stem.lower() in base_low:
            return True
    try:
        with open(
            abs_p, "r", encoding="utf-8", errors="replace"
        ) as f_in:
            head: str = f_in.read(4096)
    except OSError:
        return False
    for stem in stems:
        if re.search(rf"\b{re.escape(stem)}\b", head):
            return True
    return False

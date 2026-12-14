# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Validation de chemins et résolution du lanceur de tests pour StatusServer."""

import os
from typing import Callable, List, Optional


def is_within_allowed_roots(candidate: str, roots: List[str]) -> bool:
    """Vérifie qu'un chemin résolu reste à l'intérieur des racines."""
    cand_norm: str = os.path.normcase(os.path.realpath(candidate))
    for root in roots:
        root_norm: str = os.path.normcase(os.path.realpath(root))
        try:
            is_sub: bool = (
                os.path.commonpath([root_norm, cand_norm]) == root_norm
            )
            if is_sub and cand_norm != root_norm:
                return True
        except ValueError:
            continue
    return False


def resolve_test_runner_path(
    base_real: str,
    default_runner: str,
    custom_path: str,
    within_fn: Callable[[str, List[str]], bool],
) -> Optional[str]:
    """Résout et valide le chemin sécurisé vers le lanceur de tests."""
    raw_custom: str = custom_path.strip()
    is_custom: bool = bool(raw_custom) and raw_custom != default_runner
    rel_path: str = (raw_custom or default_runner).replace("\\", "/")
    invalid: bool = (
        not rel_path
        or rel_path.startswith("/")
        or os.path.isabs(rel_path)
        or not rel_path.endswith(".py")
    )
    if invalid:
        return None
    parent_real: str = os.path.dirname(base_real)
    extra_roots: List[str] = (
        [parent_real] if parent_real and parent_real != base_real else []
    )
    allowed_roots: List[str] = [base_real] + extra_roots
    direct_cand: str = os.path.realpath(os.path.join(base_real, rel_path))
    if not within_fn(direct_cand, allowed_roots):
        return None
    if os.path.isfile(direct_cand):
        return direct_cand
    if is_custom:
        if extra_roots:
            parent_cand: str = os.path.realpath(
                os.path.join(parent_real, rel_path)
            )
            if within_fn(parent_cand, allowed_roots) and os.path.isfile(
                parent_cand
            ):
                return parent_cand
        return None
    dirs = [base_real, os.path.join(base_real, "watch_clipboard")] + extra_roots
    for search_dir in dirs:
        candidate: str = os.path.realpath(os.path.join(search_dir, rel_path))
        if within_fn(candidate, allowed_roots) and os.path.isfile(candidate):
            return candidate
    return None

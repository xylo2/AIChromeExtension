# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Assemblage du lot de fichiers demandés et détection du projet frère."""

from collections import Counter
import os
from typing import List, Optional, Tuple


def detect_suggested_project(
    resolved_list: List[Tuple[str, str]],
    active_prefix: str,
    project_real: str,
    workspace_real: str,
) -> Optional[str]:
    """Identifie le projet frère majoritaire détecté."""
    if not active_prefix or project_real == workspace_real:
        return None
    active_low: str = active_prefix.lower()
    external_counts: Counter[str] = Counter()
    for rel_p, _ in resolved_list:
        parts: List[str] = rel_p.split("/")
        if len(parts) >= 2 and parts[0].lower() != active_low:
            external_counts[parts[0]] += 1
    if not external_counts:
        return None
    return external_counts.most_common(1)[0][0]


def build_bundle_content(
    final_files: List[Tuple[str, str]],
) -> Tuple[str, List[str], List[str]]:
    """Concatène les fichiers résolus existants et signale les absents."""
    sections: List[str] = []
    valid_rels: List[str] = []
    missing_rels: List[str] = []
    for rel_p, abs_p in final_files:
        if not os.path.isfile(abs_p):
            missing_rels.append(rel_p)
            continue
        try:
            with open(abs_p, "r", encoding="utf-8", errors="replace") as f_in:
                body: str = f_in.read().rstrip(chr(10))
                sections.append(f"--- {rel_p} ---\n{body}\n")
            valid_rels.append(rel_p)
        except OSError:
            missing_rels.append(rel_p)
    return "\n".join(sections), valid_rels, missing_rels

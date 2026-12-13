# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Journalisation, comptage des en-têtes et nettoyage d'événements."""

import os
import re
from typing import Any, List
from clipboard_watcher.activity_log import GLOBAL_ACTIVITY_LOG
from clipboard_watcher.part_assembler import push_history_event
from clipboard_watcher.syntax_checker import SyntaxChecker


def extract_event_subject(event_text: str) -> str:
    """Extrait le chemin de fichier d'un événement."""
    m = re.match(r"^\[[^\]]+\]\s+([^\s(]+)", event_text.strip())
    return m.group(1) if m else event_text.strip()


def collect_recent_subjects(recent_events: List[str]) -> List[str]:
    """Collecte les sujets des événements récents sans compréhension."""
    subjects: List[str] = []
    for ev in recent_events:
        subjects.append(extract_event_subject(ev))
    return subjects


def record_processed_header(assembler: Any, header: str) -> None:
    """Enregistre l'en-tête et incrémente son compteur borné."""
    norm_hdr: str = " ".join(header.strip().replace("\\", "/").split())
    if not norm_hdr:
        return
    assembler.processed_seq += 1
    prev_cnt: int = assembler.processed_header_counts.pop(norm_hdr, 0)
    assembler.processed_header_counts[norm_hdr] = prev_cnt + 1
    while len(assembler.processed_header_counts) > assembler.MAX_HEADER_COUNTS:
        oldest_key: str = next(iter(assembler.processed_header_counts))
        del assembler.processed_header_counts[oldest_key]
    kept: List[str] = []
    for hdr in assembler.processed_headers:
        if hdr != norm_hdr:
            kept.append(hdr)
    kept = kept[-29:]
    kept.append(norm_hdr)
    assembler.processed_headers = kept


def record_assembler_event(
    assembler: Any, tag: str, target_path: str, detail: str = ""
) -> None:
    """Formate, mémorise et journalise un événement."""
    rel: str = os.path.relpath(target_path, assembler.base_dir)
    rel_display: str = rel.replace(chr(92), "/")
    raw_ev: str = f"[{tag}] {rel_display}"
    if detail:
        raw_ev += f" ({detail})"
    push_history_event(assembler, raw_ev)
    log_msg: str = f"{rel_display} ({detail})" if detail else rel_display
    GLOBAL_ACTIVITY_LOG.record(tag, log_msg)
    if tag not in ("OK", "COMPLET", "ATTENTE", "SYNTAXE", "TAILLE"):
        SyntaxChecker._safe_print(raw_ev)

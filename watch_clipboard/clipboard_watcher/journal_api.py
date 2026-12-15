# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A

"""Mise à jour idempotente de JOURNAL_REORIENTATIONS_IA.md."""

from datetime import datetime
import os
import re
from typing import Dict, List, Optional, Tuple

ENTRY_RE = re.compile(
    r"===\s*JOURNAL_ENTRY\s*===\s*\n(.*?)\n\s*===\s*END_JOURNAL\s*===",
    re.DOTALL,
)
SECTION_RE = re.compile(
    r"^##\s+(?:Session\s+)?(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\b"
)
_FIELD_ALIASES: Dict[str, str] = {
    "session_start": "session_start",
    "session": "session_start",
    "horodatage": "session_start",
    "debut": "session_start",
    "ia": "ia",
    "ai": "ia",
    "modele": "ia",
    "projet": "projet",
    "project": "projet",
    "echanges": "echanges",
    "exchanges": "echanges",
    "tokens": "tokens",
    "tests": "tests",
    "accompli": "accompli",
    "titre": "accompli",
    "title": "accompli",
    "resume": "accompli",
    "raf": "raf",
    "raf session": "raf",
}


def _apply_journal_field(
    data: Dict[str, object], key: str, val: str
) -> bool:
    """Applique une paire clé/valeur dans l'entrée journal."""
    k_low: str = key.strip().lower()
    v_str: str = val.strip()
    if k_low in ("ecarts", "details", "detail", "notes"):
        if v_str and v_str.lower() not in ("aucun", "néant", "neant", "-"):
            item: str = v_str if v_str.startswith("-") else f"- {v_str}"
            ecarts: List[str] = data["ecarts"]  # type: ignore[assignment]
            ecarts.append(item)
        return True
    target: Optional[str] = _FIELD_ALIASES.get(k_low)
    if target and v_str:
        data[target] = v_str.strip("`") if target == "projet" else v_str
    return False
def parse_journal_entry_block(
    raw_text: str,
) -> Tuple[bool, Dict[str, object], str]:
    """Parse un bloc === JOURNAL_ENTRY === ... === END_JOURNAL ===."""
    text: str = str(raw_text or "").strip()
    m = ENTRY_RE.search(text)
    body: str = m.group(1) if m else text
    data: Dict[str, object] = {
        "session_start": "",
        "ia": "",
        "projet": "",
        "echanges": "",
        "tokens": "",
        "tests": "",
        "accompli": "",
        "raf": "",
        "ecarts": [],
    }
    in_ecarts: bool = False
    for raw_line in body.splitlines():
        stripped: str = raw_line.strip()
        if not stripped or stripped.startswith("==="):
            continue
        if in_ecarts:
            if stripped.lower() not in ("aucun", "néant", "neant"):
                line_item: str = (
                    stripped if stripped.startswith("-") else f"- {stripped}"
                )
                ecarts: List[str] = data["ecarts"]  # type: ignore[assignment]
                ecarts.append(line_item)
        elif ":" in stripped:
            key, val = stripped.split(":", 1)
            in_ecarts = _apply_journal_field(data, key, val)
    stamp: str = str(data["session_start"]).strip()
    if not re.match(r"^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}$", stamp):
        err_msg: str = (
            "Horodatage session_start invalide (attendu AAAA-MM-JJ HH:MM)."
        )
        return False, {}, err_msg
    return True, data, ""


def compute_duration_label(
    session_start: str, now: Optional[datetime] = None
) -> str:
    """Calcule la durée lisible (~N min) depuis session_start."""
    try:
        start_dt: datetime = datetime.strptime(
            session_start, "%Y-%m-%d %H:%M"
        )
        ref_dt: datetime = now or datetime.now()
        delta_sec: float = (ref_dt - start_dt).total_seconds()
        mins: int = max(1, int(round(delta_sec / 60.0)))
        return f"~{mins} min"
    except ValueError:
        return ""
def _build_section_block(
    entry: Dict[str, object], duration_lbl: str
) -> List[str]:
    """Construit la section Markdown au format JOURNAL_INSTRUCTIONS_IA.md."""
    dur_part: str = f" (durée : {duration_lbl})" if duration_lbl else ""
    lines: List[str] = [f"## {entry['session_start']}{dur_part}"]
    meta_fields: Tuple[Tuple[str, str], ...] = (
        ("IA", "ia"),
        ("Projet", "projet"),
        ("Échanges", "echanges"),
        ("Tokens", "tokens"),
        ("Tests", "tests"),
        ("Accompli", "accompli"),
        ("RAF session", "raf"),
    )
    for label, key in meta_fields:
        val: str = str(entry.get(key, "")).strip()
        if val:
            lines.append(f"- {label} : {val}")
    ecarts: List[str] = list(entry["ecarts"])  # type: ignore[arg-type]
    if ecarts:
        lines.append("- Écarts :")
        for detail in ecarts:
            prefix: str = "  " if detail.startswith("-") else "  - "
            lines.append(f"{prefix}{detail}")
    return lines


def _upsert_section(
    lines: List[str], stamp: str, section_lines: List[str]
) -> List[str]:
    """Insère ou remplace la section détaillée tout en haut sous l'en-tête."""
    first_sec: int = -1
    for idx, line in enumerate(lines):
        m = SECTION_RE.match(line.strip())
        if not m:
            continue
        if first_sec < 0:
            first_sec = idx
        if m.group(1) == stamp:
            end_idx: int = len(lines)
            for j in range(idx + 1, len(lines)):
                if SECTION_RE.match(lines[j].strip()):
                    end_idx = j
                    break
            return lines[:idx] + [*section_lines, ""] + lines[end_idx:]
    if first_sec >= 0:
        return lines[:first_sec] + [*section_lines, ""] + lines[first_sec:]
    sep: List[str] = [""] if lines and lines[-1].strip() else []
    return lines + sep + section_lines


def apply_journal_entry_to_file(
    journal_path: str,
    raw_entry: str,
    now: Optional[datetime] = None,
) -> Tuple[bool, Dict[str, object], str]:
    """Applique de façon idempotente un bloc JOURNAL_ENTRY."""
    ok, entry, err = parse_journal_entry_block(raw_entry)
    if not ok:
        return False, {}, err
    real_path: str = os.path.realpath(journal_path)
    if not os.path.isfile(real_path):
        return False, {}, f"Fichier journal introuvable : {real_path}"
    with open(real_path, "r", encoding="utf-8", errors="replace") as f_in:
        lines: List[str] = f_in.read().splitlines()
    stamp: str = str(entry["session_start"])
    duration_lbl: str = compute_duration_label(stamp, now=now)
    lines = _upsert_section(
        lines, stamp, _build_section_block(entry, duration_lbl)
    )
    with open(real_path, "w", encoding="utf-8", newline="\n") as f_out:
        f_out.write("\n".join(lines).rstrip() + "\n")
    ecarts: List[str] = list(entry["ecarts"])  # type: ignore[arg-type]
    meta: Dict[str, object] = {
        "session_start": stamp,
        "duration": duration_lbl,
        "ecarts_count": len(ecarts),
        "path": real_path,
    }
    return True, meta, ""

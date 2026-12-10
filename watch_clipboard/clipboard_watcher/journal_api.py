# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A

"""Mise à jour transactionnelle et idempotente de JOURNAL_REORIENTATIONS_IA.md."""

from datetime import datetime
import os
import re
from typing import Dict, List, Optional, Tuple


ENTRY_RE = re.compile(r"===\s*JOURNAL_ENTRY\s*===\s*\n(.*?)\n\s*===\s*END_JOURNAL\s*===", re.DOTALL)
ROW_RE = re.compile(r"^\|\s*\*\*(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\*\*\s*\|(.+)$")
CUMUL_RE = re.compile(r"^\|\s*\*\*Cumul\*\*\s*\|")
SECTION_RE = re.compile(r"^##\s+Session\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\b")


def _apply_journal_field(data: Dict[str, object], key: str, val: str) -> bool:
    """Applique une paire clé/valeur dans le dictionnaire d'entrée journal ; retourne True si début des détails."""
    k_low: str = key.strip().lower()
    v_str: str = val.strip()
    if k_low in ("session_start", "session", "horodatage", "debut"):
        data["session_start"] = v_str
    elif k_low in ("ia", "ai", "modele") and v_str:
        data["ia"] = v_str
    elif k_low in ("projet", "project") and v_str:
        data["projet"] = v_str.strip("`")
    elif k_low in ("titre", "title", "resume") and v_str:
        data["titre"] = v_str
    elif k_low in ("categories", "cats", "compteurs"):
        nums: List[int] = [int(x) for x in re.findall(r"\d+", v_str)[:8]]
        data["categories"] = nums + [0] * (8 - len(nums))
    elif k_low in ("details", "detail", "notes"):
        if v_str:
            data["details"].append(v_str if v_str.startswith("-") else f"- {v_str}")
        return True
    return False


def parse_journal_entry_block(raw_text: str) -> Tuple[bool, Dict[str, object], str]:
    """Parse un bloc === JOURNAL_ENTRY === ... === END_JOURNAL ===."""
    text: str = str(raw_text or "").strip()
    m = ENTRY_RE.search(text)
    body: str = m.group(1) if m else text
    data: Dict[str, object] = {
        "session_start": "", "ia": "Assistant IA", "projet": "tools",
        "titre": "Session de développement", "categories": [0] * 8, "details": [],
    }
    in_details: bool = False
    for raw_line in body.splitlines():
        stripped: str = raw_line.strip()
        if not stripped or stripped.startswith("==="):
            continue
        if in_details:
            data["details"].append(stripped if stripped.startswith("-") else f"- {stripped}")
        elif ":" in stripped:
            key, val = stripped.split(":", 1)
            in_details = _apply_journal_field(data, key, val)
    stamp: str = str(data["session_start"]).strip()
    if not re.match(r"^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}$", stamp):
        return False, {}, "Horodatage session_start invalide (attendu AAAA-MM-JJ HH:MM)."
    return True, data, ""


def compute_duration_label(session_start: str, now: Optional[datetime] = None) -> str:
    """Calcule la durée lisible (~N min) entre session_start et l'instant courant."""
    try:
        start_dt: datetime = datetime.strptime(session_start, "%Y-%m-%d %H:%M")
        ref_dt: datetime = now or datetime.now()
        mins: int = max(1, int(round((ref_dt - start_dt).total_seconds() / 60.0)))
        return f"~{mins} min"
    except ValueError:
        return "—"


def _build_table_row(entry: Dict[str, object], duration_lbl: str) -> str:
    """Construit la ligne Markdown du tableau de synthèse pour une session."""
    cats: List[int] = list(entry["categories"])
    total: int = sum(cats)
    cat_cells: str = " | ".join(str(c) for c in cats)
    return (
        f"| **{entry['session_start']}** | {duration_lbl} | {entry['ia']} "
        f"| `{entry['projet']}` | {cat_cells} | **{total}** |"
    )


def _build_section_block(entry: Dict[str, object], duration_lbl: str) -> List[str]:
    """Construit les lignes Markdown de la section détaillée de session."""
    lines: List[str] = [
        f"## Session {entry['session_start']} — {entry['titre']} (`{entry['projet']}`, durée : {duration_lbl})",
        f"- **IA** : {entry['ia']} — **Durée** : {duration_lbl}",
        "- **Réorientations & écarts constatés** :",
    ]
    details: List[str] = list(entry["details"])
    if details:
        for d in details:
            lines.append(f"  {d}" if d.startswith("-") else f"  - {d}")
    else:
        lines.append("  - Aucun écart ni réorientation signalé sur cette session.")
    return lines


def _recompute_cumul_row(lines: List[str]) -> List[str]:
    """Recalcule la ligne Cumul à partir de toutes les lignes de session du tableau."""
    sums: List[int] = [0] * 8
    cumul_idx: int = -1
    for idx, line in enumerate(lines):
        if CUMUL_RE.match(line.strip()):
            cumul_idx = idx
            continue
        if ROW_RE.match(line.strip()):
            cells: List[str] = [c.strip().strip("*") for c in line.strip().strip("|").split("|")]
            if len(cells) >= 13:
                for i in range(8):
                    try:
                        sums[i] += int(cells[4 + i])
                    except ValueError:
                        pass
    if cumul_idx >= 0:
        cat_cells: str = " | ".join(f"**{s}**" for s in sums)
        lines[cumul_idx] = f"| **Cumul** | — | — | — | {cat_cells} | **{sum(sums)}** |"
    return lines


def _upsert_table_row(lines: List[str], stamp: str, new_row: str) -> List[str]:
    """Insère ou remplace de façon idempotente la ligne de session dans le tableau."""
    sep_idx: int = -1
    for idx, line in enumerate(lines):
        m = ROW_RE.match(line.strip())
        if m and m.group(1) == stamp:
            lines[idx] = new_row
            return _recompute_cumul_row(lines)
        if sep_idx < 0 and line.strip().startswith("| :--- |"):
            sep_idx = idx
    if sep_idx >= 0:
        lines.insert(sep_idx + 1, new_row)
    return _recompute_cumul_row(lines)


def _upsert_section(lines: List[str], stamp: str, section_lines: List[str]) -> List[str]:
    """Insère ou remplace de façon idempotente la section détaillée horodatée."""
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
            return lines[:idx] + section_lines + lines[end_idx:]
    if first_sec >= 0:
        return lines[:first_sec] + section_lines + lines[first_sec:]
    return lines + ([""] if lines and lines[-1].strip() else []) + section_lines


def apply_journal_entry_to_file(
    journal_path: str,
    raw_entry: str,
    now: Optional[datetime] = None,
) -> Tuple[bool, Dict[str, object], str]:
    """Applique de façon idempotente un bloc JOURNAL_ENTRY dans JOURNAL_REORIENTATIONS_IA.md."""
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
    lines = _upsert_table_row(lines, stamp, _build_table_row(entry, duration_lbl))
    lines = _upsert_section(lines, stamp, _build_section_block(entry, duration_lbl))
    with open(real_path, "w", encoding="utf-8", newline="\n") as f_out:
        f_out.write("\n".join(lines).rstrip() + "\n")
    return True, {"session_start": stamp, "duration": duration_lbl, "total": sum(entry["categories"]), "path": real_path}, ""

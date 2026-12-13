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
ROW_RE = re.compile(
    r"^\|\s*\*\*(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\*\*\s*\|(.+)$"
)
CUMUL_RE = re.compile(r"^\|\s*\*\*Cumul\*\*\s*\|")
SECTION_RE = re.compile(
    r"^##\s+Session\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\b"
)


def _apply_journal_field(
    data: Dict[str, object], key: str, val: str
) -> bool:
    """Applique une paire clé/valeur dans l'entrée journal."""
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
        nums: List[int] = []
        for raw_num in re.findall(r"\d+", v_str)[:8]:
            nums.append(int(raw_num))
        data["categories"] = nums + [0] * (8 - len(nums))
    elif k_low in ("details", "detail", "notes"):
        if v_str:
            item: str = v_str if v_str.startswith("-") else f"- {v_str}"
            details: List[str] = data["details"]  # type: ignore[assignment]
            details.append(item)
        return True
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
        "ia": "Assistant IA",
        "projet": "tools",
        "titre": "Session de développement",
        "categories": [0] * 8,
        "details": [],
    }
    in_details: bool = False
    for raw_line in body.splitlines():
        stripped: str = raw_line.strip()
        if not stripped or stripped.startswith("==="):
            continue
        if in_details:
            line_item: str = (
                stripped if stripped.startswith("-") else f"- {stripped}"
            )
            details: List[str] = data["details"]  # type: ignore[assignment]
            details.append(line_item)
        elif ":" in stripped:
            key, val = stripped.split(":", 1)
            in_details = _apply_journal_field(data, key, val)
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
        return "—"
def _build_table_row(entry: Dict[str, object], duration_lbl: str) -> str:
    """Construit la ligne Markdown du tableau de synthèse."""
    cats: List[int] = list(entry["categories"])  # type: ignore[arg-type]
    total: int = sum(cats)
    parts: List[str] = []
    for count in cats:
        parts.append(str(count))
    cat_cells: str = " | ".join(parts)
    return (
        f"| **{entry['session_start']}** | {duration_lbl} | {entry['ia']} "
        f"| `{entry['projet']}` | {cat_cells} | **{total}** |"
    )


def _build_section_block(
    entry: Dict[str, object], duration_lbl: str
) -> List[str]:
    """Construit les lignes Markdown de la section détaillée."""
    title_line: str = (
        f"## Session {entry['session_start']} — {entry['titre']} "
        f"(`{entry['projet']}`, durée : {duration_lbl})"
    )
    lines: List[str] = [
        title_line,
        f"- **IA** : {entry['ia']} — **Durée** : {duration_lbl}",
        "- **Réorientations & écarts constatés** :",
    ]
    details: List[str] = list(entry["details"])  # type: ignore[arg-type]
    if details:
        for detail in details:
            prefix: str = "  " if detail.startswith("-") else "  - "
            lines.append(f"{prefix}{detail}")
    else:
        lines.append(
            "  - Aucun écart ni réorientation signalé sur cette session."
        )
    return lines


def _recompute_cumul_row(lines: List[str]) -> List[str]:
    """Recalcule la ligne Cumul à partir des lignes de session."""
    sums: List[int] = [0] * 8
    cumul_idx: int = -1
    for idx, line in enumerate(lines):
        stripped: str = line.strip()
        if CUMUL_RE.match(stripped):
            cumul_idx = idx
            continue
        if ROW_RE.match(stripped):
            cells: List[str] = []
            for raw_cell in stripped.strip("|").split("|"):
                cells.append(raw_cell.strip().strip("*"))
            if len(cells) >= 13:
                for i in range(8):
                    try:
                        sums[i] += int(cells[4 + i])
                    except ValueError:
                        pass
    if cumul_idx >= 0:
        bold_sums: List[str] = []
        for s_val in sums:
            bold_sums.append(f"**{s_val}**")
        cat_cells: str = " | ".join(bold_sums)
        lines[cumul_idx] = (
            f"| **Cumul** | — | — | — | {cat_cells} | **{sum(sums)}** |"
        )
    return lines
def _upsert_table_row(
    lines: List[str], stamp: str, new_row: str
) -> List[str]:
    """Insère ou remplace la ligne de session dans le tableau."""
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


def _upsert_section(
    lines: List[str], stamp: str, section_lines: List[str]
) -> List[str]:
    """Insère ou remplace la section détaillée horodatée."""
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
    lines = _upsert_table_row(
        lines, stamp, _build_table_row(entry, duration_lbl)
    )
    lines = _upsert_section(
        lines, stamp, _build_section_block(entry, duration_lbl)
    )
    with open(real_path, "w", encoding="utf-8", newline="\n") as f_out:
        f_out.write("\n".join(lines).rstrip() + "\n")
    cats: List[int] = list(entry["categories"])  # type: ignore[arg-type]
    meta: Dict[str, object] = {
        "session_start": stamp,
        "duration": duration_lbl,
        "total": sum(cats),
        "path": real_path,
    }
    return True, meta, ""

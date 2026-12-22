# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Exécution des suites Node.js (node --test) et mesure de couverture V8."""

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from typing import Callable, Dict, List, Optional, Set, Tuple


def find_node_binary(search_root: Optional[Path] = None) -> Optional[str]:
    """Recherche l'exécutable Node.js dans l'environnement Python, venv ou PATH."""
    candidates: List[Path] = []
    py_dir: Path = Path(sys.executable).parent
    candidates.extend([py_dir / "node.exe", py_dir / "node"])
    if search_root is not None:
        for base in (search_root, search_root.parent, search_root.parent.parent):
            for venv_name in (".venv", "venv"):
                candidates.extend(
                    [
                        base / venv_name / "Scripts" / "node.exe",
                        base / venv_name / "bin" / "node",
                    ]
                )
    for cand in candidates:
        if cand.is_file():
            return str(cand)
    return shutil.which("node.exe") or shutil.which("node")


def _format_line_ranges(lines: List[int]) -> str:
    """Formate une liste triée de numéros de lignes en plages compactes."""
    if not lines:
        return ""
    sorted_lines: List[int] = sorted(set(lines))
    ranges: List[str] = []
    start: int = sorted_lines[0]
    prev: int = start
    for num in sorted_lines[1:]:
        if num == prev + 1:
            prev = num
            continue
        ranges.append(f"{start}-{prev}" if start != prev else str(start))
        start = num
        prev = num
    ranges.append(f"{start}-{prev}" if start != prev else str(start))
    return ", ".join(ranges)


def _collect_js_code_lines(text: str) -> Tuple[List[int], Set[int]]:
    """Retourne les offsets de début de ligne et numéros de lignes exécutables."""
    line_starts: List[int] = [0] + [m.end() for m in re.finditer(r"\n", text)]
    code_lines: Set[int] = set()
    for idx, off in enumerate(line_starts):
        end_off: int = line_starts[idx + 1] if idx + 1 < len(line_starts) else len(text)
        ln_txt: str = text[off:end_off].strip()
        if (
            ln_txt
            and not ln_txt.startswith(("//", "/*", "*"))
            and ln_txt not in ("{", "}", "});", ");")
        ):
            code_lines.add(idx + 1)
    return line_starts, code_lines


def _extract_missed_lines(
    script_data: dict, line_starts: List[int], code_lines: Set[int], text_len: int
) -> Set[int]:
    """Identifie les lignes exécutables non couvertes dans un script V8."""
    missed: Set[int] = set()
    for fn_cov in script_data.get("functions", []):
        for rng in fn_cov.get("ranges", []):
            if rng.get("count", 0) != 0:
                continue
            s_off: int = rng.get("startOffset", 0)
            e_off: int = rng.get("endOffset", 0)
            for ln_no in code_lines:
                off: int = line_starts[ln_no - 1]
                end_off: int = (
                    line_starts[ln_no] if ln_no < len(line_starts) else text_len
                )
                if end_off > s_off and off < e_off:
                    missed.add(ln_no)
    return missed


def parse_v8_coverage_dir(
    cov_dir: str, project_root: str
) -> Tuple[List[str], int, int]:
    """Agrège les JSON V8 générés par Node.js et retourne (lignes_rapport, total_exec, total_hit)."""
    root_real: str = os.path.normcase(os.path.realpath(project_root))
    hit_by_file: Dict[str, Set[int]] = {}
    exec_by_file: Dict[str, Set[int]] = {}
    if not os.path.isdir(cov_dir):
        return [], 0, 0
    for entry in sorted(os.listdir(cov_dir)):
        if not entry.endswith(".json"):
            continue
        try:
            data = json.loads(Path(cov_dir, entry).read_text(encoding="utf-8"))
        except Exception:
            continue
        for script in data.get("result", []):
            raw_url: str = str(script.get("url", ""))
            if not raw_url.startswith("file:///"):
                continue
            local_p: str = os.path.normcase(
                os.path.realpath(raw_url[8:].replace("/", os.sep))
            )
            if (
                not local_p.startswith(root_real + os.sep)
                or f"{os.sep}tests{os.sep}" in local_p
                or not os.path.isfile(local_p)
            ):
                continue
            text: str = Path(local_p).read_text(encoding="utf-8", errors="replace")
            starts, code_lines = _collect_js_code_lines(text)
            missed = _extract_missed_lines(script, starts, code_lines, len(text))
            exec_by_file.setdefault(local_p, set()).update(code_lines)
            hit_by_file.setdefault(local_p, set()).update(code_lines - missed)
    rows: List[str] = []
    tot_exec: int = 0
    tot_hit: int = 0
    for norm_p, all_set in sorted(exec_by_file.items()):
        hit_set: Set[int] = hit_by_file.get(norm_p, set())
        tot_exec += len(all_set)
        tot_hit += len(hit_set)
        rel_p: str = os.path.relpath(norm_p, project_root).replace("\\", "/")
        pct: float = (100.0 * len(hit_set) / len(all_set)) if all_set else 100.0
        miss_str: str = _format_line_ranges(sorted(all_set - hit_set)) or "-"
        rows.append(
            f"{rel_p} | {len(all_set)} | {len(hit_set)} | {pct:.1f}% | {miss_str}"
        )
    return rows, tot_exec, tot_hit


def run_node_tests(
    tests_dir: str,
    suite_label: str,
    runner_fn: Callable = subprocess.run,
    v8_cov_dir: Optional[str] = None,
) -> Tuple[int, int, str]:
    """Exécute les fichiers *.test.js d'un dossier via node --test."""
    if not os.path.isdir(tests_dir):
        return 0, 0, ""
    js_files: List[str] = sorted(
        os.path.join(tests_dir, f)
        for f in os.listdir(tests_dir)
        if f.endswith(".test.js")
    )
    if not js_files:
        return 0, 0, ""
    node_bin: Optional[str] = find_node_binary(Path(tests_dir))
    if not node_bin:
        return 0, 0, ""
    env = dict(os.environ)
    if v8_cov_dir:
        env["NODE_V8_COVERAGE"] = v8_cov_dir
    proc = runner_fn(
        [node_bin, "--test", *js_files],
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )
    output: str = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
    if proc.returncode != 0:
        return len(js_files), 1, f"=== ÉCHECS {suite_label} ===\n{output}"
    return len(js_files), 0, ""

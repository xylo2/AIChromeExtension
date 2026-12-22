# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Exécution et analyse des sous-processus ProjectExporter."""

import json
import os
import sys
from typing import Any, Callable, Dict, List, Optional, Tuple


def clean_str_list(raw_items: Optional[List[str]]) -> List[str]:
    """Nettoie une liste de chaînes en ignorant les entrées vides."""
    cleaned: List[str] = []
    for item in raw_items or []:
        val: str = str(item).strip()
        if val:
            cleaned.append(val)
    return cleaned


def build_subprocess_env(exporter_root: str) -> Dict[str, str]:
    """Construit l'environnement avec exporter_root dans PYTHONPATH."""
    existing_py: str = os.environ.get("PYTHONPATH", "").strip()
    py_path: str = (
        f"{exporter_root}{os.pathsep}{existing_py}" if existing_py else exporter_root
    )
    return {
        **os.environ,
        "PYTHONUTF8": "1",
        "PYTHONIOENCODING": "utf-8",
        "PYTHONPATH": py_path,
    }


def resolve_python_bin(target_real: str, exporter_root: str) -> str:
    """Résout l'exécutable Python d'un éventuel .venv local ou parent."""
    repo_dir: str = (
        os.path.dirname(exporter_root)
        if os.path.basename(exporter_root).lower() == "src"
        else exporter_root
    )
    sub_bin: str = "Scripts" if os.name == "nt" else "bin"
    exe_name: str = "python.exe" if os.name == "nt" else "python"
    roots = (
        target_real,
        os.path.dirname(target_real),
        repo_dir,
        os.path.dirname(repo_dir),
    )
    for base in roots:
        if not base:
            continue
        for vname in (".venv", "venv"):
            cand: str = os.path.join(base, vname, sub_bin, exe_name)
            if os.path.isfile(cand):
                return cand
    return sys.executable


def run_preview_cmd(
    run_fn: Callable[..., Any],
    cmd: List[str],
    target_real: str,
    env: Dict[str, str],
) -> Tuple[bool, Dict[str, Dict[str, int]], str]:
    """Exécute la commande de prévisualisation et décode le JSON."""
    try:
        proc = run_fn(
            cmd,
            cwd=target_real,
            env=env,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=20,
            check=False,
        )
        if proc.returncode != 0:
            err_out = proc.stderr or proc.stdout or "Erreur aperçu export"
            return False, {}, err_out.strip()
        raw_line = "{}"
        for ln in reversed((proc.stdout or "").splitlines()):
            if ln.strip():
                raw_line = ln
                break
        parsed = json.loads(raw_line)
        if not isinstance(parsed, dict):
            return False, {}, "Réponse preview invalide."
        return True, parsed, ""
    except Exception as exc:
        return False, {}, str(exc)


def parse_export_proc(proc: Any, tmp_dir: str) -> Tuple[bool, str, str, int]:
    """Valide la sortie du sous-processus et lit le fichier exporté."""
    if proc.returncode != 0:
        parts: List[str] = [
            item.strip() for item in (proc.stderr, proc.stdout) if item and item.strip()
        ]
        return False, "", "\n".join(parts) or "Erreur export.", 0
    lines: List[str] = [
        ln.strip() for ln in (proc.stdout or "").splitlines() if "|" in ln
    ]
    if not lines:
        return False, "", "Sortie export invalide.", 0
    fname_out, cnt_str = lines[-1].split("|", 1)
    out_path: str = os.path.join(tmp_dir, fname_out)
    if not os.path.isfile(out_path):
        return False, "", f"Export absent ({fname_out}).", 0
    with open(out_path, "r", encoding="utf-8", errors="replace") as f_out:
        return True, fname_out, f_out.read(), int(cnt_str)

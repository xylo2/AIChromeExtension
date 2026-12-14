# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Résolution de l'exécutable Python console sous Windows."""

import glob
import os
import shutil
import sys
from typing import Optional


def is_bare_windowsapps_alias(exe_path: str) -> bool:
    """Indique si le chemin est un alias brut WindowsApps."""
    norm: str = os.path.normcase(os.path.normpath(exe_path))
    return os.path.basename(os.path.dirname(norm)) == "windowsapps"


def find_venv_python(project_dir: Optional[str]) -> Optional[str]:
    """Recherche un environnement virtuel .venv local ou parent."""
    if not project_dir:
        return None
    curr: str = os.path.realpath(project_dir)
    for _ in range(4):
        for venv_name in (".venv", "venv"):
            cand: str = os.path.join(curr, venv_name, "Scripts", "python.exe")
            if os.path.isfile(cand):
                return cand
        parent: str = os.path.dirname(curr)
        if parent == curr:
            break
        curr = parent
    return None
def search_windows_python_in_env_and_dirs() -> Optional[str]:
    """Recherche python.exe dans PATH et dossiers standards."""
    for entry in os.environ.get("PATH", "").split(os.pathsep):
        clean_dir: str = entry.strip().strip('"')
        dir_low: str = os.path.basename(os.path.normcase(clean_dir))
        if clean_dir and dir_low != "windowsapps":
            cand: str = os.path.join(clean_dir, "python.exe")
            if os.path.isfile(cand):
                return cand
    local_app: str = os.environ.get("LOCALAPPDATA", "")
    win_apps_glob: str = os.path.join(
        local_app,
        "Microsoft",
        "WindowsApps",
        "PythonSoftwareFoundation.Python*",
        "python.exe",
    )
    patterns: tuple[str, ...] = (
        win_apps_glob,
        os.path.join(local_app, "Programs", "Python", "Python*", "python.exe"),
        r"C:\Program Files\Python*\python.exe",
        r"C:\Python*\python.exe",
    )
    for pattern in patterns:
        for match in sorted(glob.glob(pattern), reverse=True):
            if os.path.isfile(match):
                return match
    return None


def resolve_python_executable(project_dir: Optional[str] = None) -> str:
    """Résout un exécutable Python console fonctionnel."""
    if os.name != "nt":
        return sys.executable
    venv_py: Optional[str] = find_venv_python(project_dir)
    if venv_py:
        return venv_py
    base_exe: str = getattr(sys, "_base_executable", "") or ""
    candidates = [base_exe, sys.executable] if base_exe else [sys.executable]
    for raw in candidates:
        if not raw:
            continue
        resolved: str = os.path.normpath(raw)
        if not is_bare_windowsapps_alias(resolved):
            if os.path.basename(resolved).lower() == "pythonw.exe":
                console_py: str = os.path.join(
                    os.path.dirname(resolved), "python.exe"
                )
                if os.path.isfile(console_py):
                    return console_py
            if os.path.isfile(resolved):
                return resolved
    return (
        search_windows_python_in_env_and_dirs()
        or shutil.which("python.exe")
        or shutil.which("python")
        or sys.executable
    )

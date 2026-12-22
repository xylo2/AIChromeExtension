# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Vérification de l'activité du processus navigateur parent (Windows et Unix).

"""Module browser_monitor.py."""

import ctypes
from ctypes import wintypes
import os
import subprocess
from typing import Iterable


class _PROCESSENTRY32W(ctypes.Structure):
    """Structure Win32 décrivant une entrée de processus Toolhelp32."""

    _fields_ = [
        ("dwSize", wintypes.DWORD),
        ("cntUsage", wintypes.DWORD),
        ("th32ProcessID", wintypes.DWORD),
        ("th32DefaultHeapID", ctypes.POINTER(wintypes.ULONG)),
        ("th32ModuleID", wintypes.DWORD),
        ("cntThreads", wintypes.DWORD),
        ("th32ParentProcessID", wintypes.DWORD),
        ("pcPriClassBase", wintypes.LONG),
        ("dwFlags", wintypes.DWORD),
        ("szExeFile", wintypes.WCHAR * 260),
    ]


def _configure_toolhelp_types(kernel32: object) -> None:
    """Déclare les signatures ctypes 64-bit pour Toolhelp32."""
    kernel32.CreateToolhelp32Snapshot.argtypes = [  # type: ignore[attr-defined]
        wintypes.DWORD,
        wintypes.DWORD,
    ]
    kernel32.CreateToolhelp32Snapshot.restype = (  # type: ignore[attr-defined]
        wintypes.HANDLE
    )
    kernel32.Process32FirstW.argtypes = [  # type: ignore[attr-defined]
        wintypes.HANDLE,
        ctypes.POINTER(_PROCESSENTRY32W),
    ]
    kernel32.Process32FirstW.restype = (  # type: ignore[attr-defined]
        wintypes.BOOL
    )
    kernel32.Process32NextW.argtypes = [  # type: ignore[attr-defined]
        wintypes.HANDLE,
        ctypes.POINTER(_PROCESSENTRY32W),
    ]
    kernel32.Process32NextW.restype = (  # type: ignore[attr-defined]
        wintypes.BOOL
    )
    kernel32.CloseHandle.argtypes = [  # type: ignore[attr-defined]
        wintypes.HANDLE
    ]
    kernel32.CloseHandle.restype = wintypes.BOOL  # type: ignore[attr-defined]


def any_process_running(process_names: Iterable[str]) -> bool:
    """Vérifie en un instantané si au moins un processus cible est actif."""
    targets_low: set[str] = set()
    for raw_name in process_names:
        clean_name: str = str(raw_name).strip().lower()
        if clean_name:
            targets_low.add(clean_name)
    if not targets_low:
        return True
    if os.name == "nt":
        try:
            kernel32 = ctypes.windll.kernel32
            _configure_toolhelp_types(kernel32)
            snap = kernel32.CreateToolhelp32Snapshot(0x00000002, 0)
            if snap == wintypes.HANDLE(-1).value or not snap:
                return True
            try:
                entry = _PROCESSENTRY32W()
                entry.dwSize = ctypes.sizeof(_PROCESSENTRY32W)
                if kernel32.Process32FirstW(snap, ctypes.byref(entry)):
                    while True:
                        if str(entry.szExeFile).lower() in targets_low:
                            return True
                        if not kernel32.Process32NextW(snap, ctypes.byref(entry)):
                            break
                return False
            finally:
                kernel32.CloseHandle(snap)
        except Exception:
            return True
    for name in targets_low:
        if _is_unix_process_running(name):
            return True
    return False


def _is_unix_process_running(process_name: str) -> bool:
    """Vérifie sous Unix/macOS si un processus porte process_name."""
    try:
        res = subprocess.run(
            ["pgrep", "-f", process_name], capture_output=True, check=False
        )
        return res.returncode == 0
    except Exception:
        return True


def is_process_running(process_name: str) -> bool:
    """Vérifie si au moins un processus portant process_name est actif."""
    if not process_name:
        return True
    return any_process_running([process_name])

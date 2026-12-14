# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Utilitaires Win32, résolution Python et contrôle HTTP local."""

import ctypes
from ctypes import wintypes
import glob
import json
import os
import shutil
import socket
import subprocess
import sys
import time
from typing import Callable, Dict, List, Optional, Tuple
import urllib.request

KNOWN_BROWSERS: Tuple[str, ...] = (
    "chrome.exe",
    "msedge.exe",
    "brave.exe",
    "opera.exe",
    "vivaldi.exe",
    "chromium.exe",
    "comet.exe",
    "arc.exe",
    "thorium.exe",
    "firefox.exe",
)


class _PROCESSENTRY32W(ctypes.Structure):
    """Structure Win32 d'une entrée de processus Toolhelp32."""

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


def is_bare_windowsapps_alias(exe_path: str) -> bool:
    """Indique si le chemin est un alias brut WindowsApps."""
    norm: str = os.path.normcase(os.path.normpath(exe_path))
    return os.path.basename(os.path.dirname(norm)) == "windowsapps"


def _find_venv_python(project_dir: Optional[str]) -> Optional[str]:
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
def _search_windows_python_in_env_and_dirs() -> Optional[str]:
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
    patterns: Tuple[str, ...] = (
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
    venv_py: Optional[str] = _find_venv_python(project_dir)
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
        _search_windows_python_in_env_and_dirs()
        or shutil.which("python.exe")
        or shutil.which("python")
        or sys.executable
    )


def _read_win32_process_tree() -> Dict[int, Tuple[int, str]]:
    """Capture l'arbre (PID -> (PPID, exe)) sous Windows."""
    k32 = ctypes.windll.kernel32
    try:
        k32.CreateToolhelp32Snapshot.argtypes = [wintypes.DWORD, wintypes.DWORD]
        k32.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
        k32.Process32FirstW.argtypes = [
            wintypes.HANDLE,
            ctypes.POINTER(_PROCESSENTRY32W),
        ]
        k32.Process32FirstW.restype = wintypes.BOOL
        k32.Process32NextW.argtypes = [
            wintypes.HANDLE,
            ctypes.POINTER(_PROCESSENTRY32W),
        ]
        k32.Process32NextW.restype = wintypes.BOOL
        k32.CloseHandle.argtypes = [wintypes.HANDLE]
        k32.CloseHandle.restype = wintypes.BOOL
    except AttributeError:
        pass
    snap = k32.CreateToolhelp32Snapshot(0x00000002, 0)
    if snap == wintypes.HANDLE(-1).value or not snap:
        return {}
    procs: Dict[int, Tuple[int, str]] = {}
    try:
        entry = _PROCESSENTRY32W()
        entry.dwSize = ctypes.sizeof(_PROCESSENTRY32W)
        if k32.Process32FirstW(snap, ctypes.byref(entry)):
            while True:
                pid_val = int(entry.th32ProcessID)
                ppid_val = int(entry.th32ParentProcessID)
                procs[pid_val] = (ppid_val, str(entry.szExeFile))
                if not k32.Process32NextW(snap, ctypes.byref(entry)):
                    break
    finally:
        k32.CloseHandle(snap)
    return procs
def detect_parent_browser_executable(browser_names: Tuple[str, ...]) -> str:
    """Remonte l'arbre des processus parents Win32."""
    if os.name != "nt":
        return ""
    all_names: Tuple[str, ...] = tuple(
        dict.fromkeys([*browser_names, *KNOWN_BROWSERS])
    )
    try:
        procs: Dict[int, Tuple[int, str]] = _read_win32_process_tree()
        curr_pid, visited = os.getpid(), set()
        while curr_pid in procs and curr_pid not in visited:
            visited.add(curr_pid)
            parent_pid, exe_name = procs[curr_pid]
            if exe_name.lower() in all_names:
                return exe_name
            curr_pid = parent_pid
    except Exception:
        pass
    return ""


def is_local_port_open(port: int = 18765) -> bool:
    """Vérifie si un serveur écoute sur 127.0.0.1:port."""
    try:
        host_ip: str = ".".join(("127", "0", "0", "1"))
        with socket.create_connection((host_ip, port), timeout=0.35):
            return True
    except OSError:
        return False


def probe_healthy_watcher(
    port: int, tokens: List[str], timeout_sec: float = 2.5
) -> bool:
    """Vérifie si une instance saine répond sur /status."""
    if not is_local_port_open(port):
        return False
    host_ip: str = ".".join(("127", "0", "0", "1"))
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for tok in dict.fromkeys([*tokens, ""]):
        hdrs: Dict[str, str] = {"X-Watcher-Token": tok} if tok else {}
        req = urllib.request.Request(
            f"http://{host_ip}:{port}/status", headers=hdrs, method="GET"
        )
        try:
            with opener.open(req, timeout=timeout_sec) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                if isinstance(data, dict) and data.get("status") == "running":
                    return True
        except Exception:
            continue
    return False


def kill_stale_watcher_processes(
    script_name: str = "watch_clipboard.py", port: Optional[int] = None
) -> None:
    """Termine les processus Python résiduels ciblant le port."""
    if os.name != "nt" or os.environ.get("WATCH_CLIPBOARD_SKIP_STOP") == "1":
        return
    no_win: int = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
    port_clause: str = (
        f" -and ($_.CommandLine -notlike '*--port *' "
        f"-or $_.CommandLine -like '*--port {port}*')"
        if port in (None, 18765)
        else f" -and $_.CommandLine -like '*--port {port}*'"
    )
    ps_cmd: str = (
        "Get-CimInstance Win32_Process "
        "-Filter \"Name='python.exe' OR Name='pythonw.exe'\" | "
        f"Where-Object {{ $_.ProcessId -ne {os.getpid()} "
        f"-and $_.CommandLine -like '*{script_name}*' {port_clause} }} | "
        "ForEach-Object { Stop-Process -Id $_.ProcessId "
        "-Force -ErrorAction SilentlyContinue }"
    )
    try:
        subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps_cmd],
            capture_output=True,
            timeout=4.0,
            creationflags=no_win,
        )
    except Exception:
        pass


def stop_local_watcher_http(port: int, tokens: List[str]) -> None:
    """Envoie POST /shutdown et purge les processus résiduels."""
    if os.environ.get("WATCH_CLIPBOARD_SKIP_STOP") == "1":
        return
    if is_local_port_open(port):
        host_ip: str = ".".join(("127", "0", "0", "1"))
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        for tok in dict.fromkeys([*tokens, ""]):
            hdrs: Dict[str, str] = {
                "Content-Type": "application/json",
                **({"X-Watcher-Token": tok} if tok else {}),
            }
            req = urllib.request.Request(
                f"http://{host_ip}:{port}/shutdown",
                data=b"{}",
                headers=hdrs,
                method="POST",
            )
            try:
                with opener.open(req, timeout=1.0):
                    break
            except Exception:
                continue
        deadline: float = time.monotonic() + 2.5
        while time.monotonic() < deadline and is_local_port_open(port):
            time.sleep(0.05)
    kill_stale_watcher_processes(port=port)


def _confirm_browser_closed(
    browser_exe: str,
    is_running_fn: Callable[[str], bool],
    recheck_delay: float = 0.4,
) -> bool:
    """Confirme qu'aucun navigateur Chromium n'est actif."""
    if os.environ.get("WATCH_CLIPBOARD_AUTO_EXIT") == "0":
        return False

    def _any_active() -> bool:
        """Indique si un navigateur connu tourne encore."""
        if browser_exe and is_running_fn(browser_exe):
            return True
        return os.name == "nt" and any(
            is_running_fn(e) for e in KNOWN_BROWSERS
        )

    if _any_active():
        return False
    if recheck_delay > 0:
        time.sleep(recheck_delay)
    return not _any_active()


def stop_watcher_after_pipe_eof(
    port: int,
    tokens: List[str],
    browser_exe: str,
    is_running_fn: Callable[[str], bool],
    grace_sec: float = 5.0,
) -> bool:
    """Arrête le watcher après EOF si le navigateur est fermé."""
    if not _confirm_browser_closed(browser_exe, is_running_fn, recheck_delay=0.0):
        return False
    if grace_sec > 0:
        time.sleep(grace_sec)
    if _confirm_browser_closed(browser_exe, is_running_fn):
        stop_local_watcher_http(port, tokens)
        return True
    return False

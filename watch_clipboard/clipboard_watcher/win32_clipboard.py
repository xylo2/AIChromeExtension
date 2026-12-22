# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Lecture et écriture native Win32 du presse-papiers sans dépendance Tkinter.

"""Module win32_clipboard.py."""

import ctypes
from ctypes import wintypes
import os
import time
from typing import Optional

_CF_UNICODETEXT: int = 13
_GMEM_MOVEABLE: int = 0x0002


def _configure_win32_types() -> tuple[object, object]:
    """Déclare les signatures ctypes de user32 et kernel32."""
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    user32.OpenClipboard.argtypes = [wintypes.HWND]
    user32.OpenClipboard.restype = wintypes.BOOL
    user32.CloseClipboard.argtypes = []
    user32.CloseClipboard.restype = wintypes.BOOL
    user32.EmptyClipboard.argtypes = []
    user32.EmptyClipboard.restype = wintypes.BOOL
    user32.IsClipboardFormatAvailable.argtypes = [wintypes.UINT]
    user32.IsClipboardFormatAvailable.restype = wintypes.BOOL
    user32.GetClipboardData.argtypes = [wintypes.UINT]
    user32.GetClipboardData.restype = wintypes.HANDLE
    user32.SetClipboardData.argtypes = [wintypes.UINT, wintypes.HANDLE]
    user32.SetClipboardData.restype = wintypes.HANDLE
    kernel32.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
    kernel32.GlobalAlloc.restype = wintypes.HGLOBAL
    kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalLock.restype = wintypes.LPVOID
    kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalUnlock.restype = wintypes.BOOL
    kernel32.GlobalFree.argtypes = [wintypes.HGLOBAL]
    kernel32.GlobalFree.restype = wintypes.HGLOBAL
    return user32, kernel32


def _open_clipboard_with_retry(user32: object, retries: int = 12) -> bool:
    """Tente d'ouvrir le presse-papiers Win32 avec de courts délais."""
    for attempt in range(retries):
        if user32.OpenClipboard(None):  # type: ignore[attr-defined]
            return True
        if attempt < retries - 1:
            time.sleep(0.02)
    return False


def read_win32_clipboard_text(retries: int = 12) -> Optional[str]:
    """Lit le texte Unicode du presse-papiers Windows via Win32."""
    if os.name != "nt":
        return None
    try:
        user32, kernel32 = _configure_win32_types()
        if not _open_clipboard_with_retry(user32, retries=retries):
            return None
        try:
            has_fmt = user32.IsClipboardFormatAvailable(  # type: ignore[attr-defined]
                _CF_UNICODETEXT
            )
            if not has_fmt:
                return ""
            handle = user32.GetClipboardData(  # type: ignore[attr-defined]
                _CF_UNICODETEXT
            )
            if not handle:
                return ""
            ptr = kernel32.GlobalLock(handle)  # type: ignore[attr-defined]
            if not ptr:
                return ""
            try:
                return ctypes.wstring_at(ptr)
            finally:
                kernel32.GlobalUnlock(handle)  # type: ignore[attr-defined]
        finally:
            user32.CloseClipboard()  # type: ignore[attr-defined]
    except Exception:
        return None


def write_win32_clipboard_text(text: str, retries: int = 12) -> bool:
    """Écrit une chaîne Unicode dans le presse-papiers Windows via Win32."""
    if os.name != "nt":
        return False
    try:
        user32, kernel32 = _configure_win32_types()
        if not _open_clipboard_with_retry(user32, retries=retries):
            return False
        try:
            user32.EmptyClipboard()  # type: ignore[attr-defined]
            if not text:
                return True
            buf = ctypes.create_unicode_buffer(text)
            byte_len: int = ctypes.sizeof(buf)
            h_mem = kernel32.GlobalAlloc(  # type: ignore[attr-defined]
                _GMEM_MOVEABLE, byte_len
            )
            if not h_mem:
                return False
            ptr = kernel32.GlobalLock(h_mem)  # type: ignore[attr-defined]
            if not ptr:
                kernel32.GlobalFree(h_mem)  # type: ignore[attr-defined]
                return False
            try:
                ctypes.memmove(ptr, buf, byte_len)
            except Exception:
                kernel32.GlobalUnlock(h_mem)  # type: ignore[attr-defined]
                kernel32.GlobalFree(h_mem)  # type: ignore[attr-defined]
                return False
            kernel32.GlobalUnlock(h_mem)  # type: ignore[attr-defined]
            set_res = user32.SetClipboardData(  # type: ignore[attr-defined]
                _CF_UNICODETEXT, h_mem
            )
            if not set_res:
                kernel32.GlobalFree(h_mem)  # type: ignore[attr-defined]
                return False
            return True
        finally:
            user32.CloseClipboard()  # type: ignore[attr-defined]
    except Exception:
        return False

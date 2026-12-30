# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Génération procédurale des icônes PNG de l'extension ChromeAI."""

import math
import os
import struct
from typing import Callable, Tuple
import zlib

RGBA = Tuple[int, int, int, int]
DrawFn = Callable[[int, int, int], RGBA]


def _make_png(size: int, draw_fn: DrawFn) -> bytes:
    """Encode une image carrée RGBA en flux binaire PNG valide."""
    rows = []
    for y in range(size):
        row = bytearray(b"\x00")
        for x in range(size):
            r, g, b, a = draw_fn(x, y, size)
            row.extend((r, g, b, a))
        rows.append(bytes(row))
    raw: bytes = b"".join(rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        """Construit un bloc PNG (longueur, type, données, CRC32)."""
        crc: int = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr: bytes = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat: bytes = chunk(b"IDAT", zlib.compress(raw, 9))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + idat + chunk(b"IEND", b"")


def _rounded_alpha(x: int, y: int, size: int, radius: float) -> int:
    """Calcule la transparence des coins arrondis de l'icône."""
    cx: float = min(max(x + 0.5, radius), size - radius)
    cy: float = min(max(y + 0.5, radius), size - radius)
    dist: float = math.hypot((x + 0.5) - cx, (y + 0.5) - cy)
    if dist <= radius - 0.5:
        return 255
    if dist >= radius + 0.5:
        return 0
    return int(255 * (radius + 0.5 - dist))


def _draw_chrome_ai(x: int, y: int, size: int) -> RGBA:
    """Calcule la couleur RGBA du pixel (x, y) représentant le logo </>."""
    alpha: int = _rounded_alpha(x, y, size, size * 0.22)
    if alpha == 0:
        return (0, 0, 0, 0)
    nx, ny = (x + 0.5) / size, (y + 0.5) / size
    r, g, b = 15, 23, 42
    if nx < 0.06 or nx > 0.94 or ny < 0.06 or ny > 0.94:
        r, g, b = 37, 99, 235
    if 0.19 <= nx <= 0.43 and abs(abs(ny - 0.5) - (0.43 - nx) * 0.95) < 0.058:
        r, g, b = 56, 189, 248
    if 0.57 <= nx <= 0.81 and abs(abs(ny - 0.5) - (nx - 0.57) * 0.95) < 0.058:
        r, g, b = 16, 185, 129
    slash_ok = abs((nx - 0.5) + (ny - 0.5) * 0.28) < 0.035
    if 0.43 <= nx <= 0.57 and 0.27 <= ny <= 0.73 and slash_ok:
        r, g, b = 250, 204, 21
    return (r, g, b, alpha)


def generate_all_icons(tools_dir: str) -> None:
    """Génère les fichiers PNG 16, 48 et 128 pixels dans ChromeAI/icons."""
    folder: str = os.path.join(tools_dir, "ChromeAI", "icons")
    os.makedirs(folder, exist_ok=True)
    for sz in (16, 48, 128):
        out_path: str = os.path.join(folder, f"icon{sz}.png")
        with open(out_path, "wb") as f_out:
            f_out.write(_make_png(sz, _draw_chrome_ai))


if __name__ == "__main__":
    here = os.path.abspath(__file__)
    base_tools: str = os.path.dirname(os.path.dirname(os.path.dirname(here)))
    generate_all_icons(base_tools)

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Validation des en-têtes FILE/FILE_PART et nettoyage des blocs."""

import re
from typing import List, Optional, Tuple

MALFORMED_HEADER_RE = re.compile(
    r"^[ \t]*(?:(?:#|//)\s*)?={2,}\s*(?:FILE(?:_PART)?|DELETE_FILE)\b.*$",
    re.MULTILINE,
)
VALID_HEADER_LINE_RE = re.compile(
    r"^(?:(?:#|//)\s*)?=== (FILE|FILE_PART|DELETE_FILE):\s*(.+?)\s*===$"
)
PART_SPEC_RE = re.compile(r"^\d+\s*(?:/\s*\d+)?$")
END_FILE_LINE_RE = re.compile(
    r"(?m)^[ \t]*(?:(?:#|//)\s*)?=== END_FILE ===[ \t]*$"
)


def sanitize_chrome_manifest_wildcards(raw_text: str) -> str:
    """Restaure les motifs wildcard ChromeAI altérés."""
    if '"content_scripts"' not in raw_text:
        return raw_text
    scheme: str = "*://"
    g_com: str = ".".join(("google", "com"))
    g_fr: str = ".".join(("google", "fr"))
    ds_root: str = ".".join(("deepseek", "com"))
    patterns: List[str] = [
        f'"{scheme}*.{g_com}/*"',
        f'"{scheme}*.{g_fr}/*"',
        f'"{scheme}{ds_root}/*"',
        f'"{scheme}*.{ds_root}/*"',
    ]
    joined: str = ", ".join(patterns)
    cleaned: str = re.sub(
        r'"matches"\s*:\s*\[[^\]]*\]',
        f'"matches": ["*://*.google.com/*", "*://*.google.fr/*", "*://deepseek.com/*", "*://*.deepseek.com/*"]',
        raw_text,
    )
    return cleaned.replace(f"{scheme}https://", scheme)


def clean_block_lines(raw_block: str, strip_lang_tags: List[str]) -> str:
    """Retire les marqueurs de fin et clôtures Markdown."""
    parts: List[str] = END_FILE_LINE_RE.split(raw_block, maxsplit=1)
    truncated: str = next(iter(parts), "")
    lines: List[str] = truncated.strip("\n").splitlines()
    fence: str = chr(96) * 3
    if next(iter(lines), "").lstrip().startswith(fence):
        lines = lines[1:]
        if lines and next(iter(lines), "").strip() in strip_lang_tags:
            lines = lines[1:]
    if lines and lines[-1].strip().startswith(fence):
        lines = lines[:-1]
    stripped_lines: List[str] = []
    for ln in lines:
        stripped_lines.append(ln.rstrip())
    body: str = "\n".join(stripped_lines).rstrip()
    return sanitize_chrome_manifest_wildcards(body)


def find_broken_headers(clean_raw: str) -> List[str]:
    """Détecte les lignes d'en-tête FILE malformées."""
    broken: List[str] = []
    for match in MALFORMED_HEADER_RE.finditer(clean_raw):
        line: str = match.group(0).strip()
        m_ok = VALID_HEADER_LINE_RE.match(line)
        if not m_ok:
            broken.append(line)
            continue
        kind, payload = m_ok.group(1), m_ok.group(2).strip()
        if kind in ("FILE", "DELETE_FILE") and "|" in payload:
            broken.append(line)
        elif kind == "FILE_PART":
            if "|" not in payload:
                broken.append(line)
                continue
            left_raw, right_raw = payload.split("|", 1)
            rel_p: str = left_raw.strip()
            spec: str = right_raw.strip()
            if not rel_p or not PART_SPEC_RE.match(spec):
                broken.append(line)
    return broken


def parse_part_info(part_info: str) -> Tuple[int, Optional[int]]:
    """Extrait l'indice et le total éventuel depuis 'k/N' ou 'k'."""
    if "/" in part_info:
        num_raw, tot_raw = part_info.split("/", 1)
        return int(num_raw.strip()), int(tot_raw.strip())
    return int(part_info), None

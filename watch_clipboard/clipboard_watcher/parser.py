# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Analyse syntaxique des balises FILE, FILE_PART, END_FILE et COMMIT_MESSAGE.

"""Module parser.py."""
import re
from typing import List, Optional, Tuple


class ClipboardBlockParser:
    """Extrait les blocs de fichiers, fragments et messages de commit."""

    FILE_TAG_RE = re.compile(
        r"^(?:(?:#|//)\s*)?=== FILE:\s*(.+?)\s*===\s*$"
    )
    FILE_PART_TAG_RE = re.compile(
        r"^(?:(?:#|//)\s*)?=== FILE_PART:\s*(.+?)\s*\|\s*(\d+)\s*/\s*(\d+)\s*===\s*$"
    )
    END_FILE_RE = re.compile(r"^(?:(?:#|//)\s*)?=== END_FILE ===\s*$")
    COMMIT_MSG_RE = re.compile(r"^(?:(?:#|//)\s*)?=== COMMIT_MESSAGE ===\s*$")
    FENCE_LINE_RE = re.compile("^" + chr(96) * 3 + r"[a-zA-Z0-9_-]*\s*$")

    @classmethod
    def strip_fences(cls, lines: List[str]) -> List[str]:
        """Supprime les clôtures Markdown en début et fin de bloc."""
        cleaned = list(lines)
        while cleaned and cls.FENCE_LINE_RE.match(cleaned[0].strip()):
            cleaned.pop(0)
        while cleaned and cls.FENCE_LINE_RE.match(cleaned[-1].strip()):
            cleaned.pop()
        return cleaned

    @classmethod
    def parse_commit_message(cls, text: str) -> Optional[str]:
        """Extrait le texte si le bloc débute par === COMMIT_MESSAGE ===."""
        lines = text.splitlines()
        idx = 0
        while idx < len(lines) and (
            not lines[idx].strip()
            or cls.FENCE_LINE_RE.match(lines[idx].strip())
        ):
            idx += 1
        if idx >= len(lines) or not cls.COMMIT_MSG_RE.match(
            lines[idx].strip()
        ):
            return None
        body: List[str] = []
        for line in lines[idx + 1:]:
            if cls.END_FILE_RE.match(line.strip()):
                break
            body.append(line)
        cleaned = cls.strip_fences(body)
        msg = "\n".join(cleaned).strip()
        return msg or None
    @classmethod
    def _flush_parsed_block(
        cls,
        results: List[Tuple[str, str, Optional[Tuple[int, int]]]],
        current_path: Optional[str],
        current_part: Optional[Tuple[int, int]],
        current_lines: List[str],
    ) -> None:
        """Ajoute le bloc accumulé dans results si current_path est défini."""
        if current_path is not None:
            content = "\n".join(cls.strip_fences(current_lines))
            results.append((current_path, content, current_part))

    @classmethod
    def parse_blocks(
        cls, text: str
    ) -> List[Tuple[str, str, Optional[Tuple[int, int]]]]:
        """Extrait les tuples (chemin_relatif, contenu, (part, total))."""
        results: List[Tuple[str, str, Optional[Tuple[int, int]]]] = []
        current_path: Optional[str] = None
        current_part: Optional[Tuple[int, int]] = None
        current_lines: List[str] = []
        for line in text.splitlines():
            stripped = line.strip()
            m_part = cls.FILE_PART_TAG_RE.match(stripped)
            m_file = cls.FILE_TAG_RE.match(stripped)
            if m_part or m_file:
                cls._flush_parsed_block(
                    results, current_path, current_part, current_lines
                )
                matched = m_part or m_file
                current_path = matched.group(1).strip()  # type: ignore[union-attr]
                current_part = (
                    (int(m_part.group(2)), int(m_part.group(3)))
                    if m_part
                    else None
                )
                current_lines = []
            elif current_path is not None and cls.END_FILE_RE.match(stripped):
                cls._flush_parsed_block(
                    results, current_path, current_part, current_lines
                )
                current_path, current_part, current_lines = None, None, []
            elif current_path is not None:
                current_lines.append(line)
        if current_lines:
            cls._flush_parsed_block(
                results, current_path, current_part, current_lines
            )
        return results

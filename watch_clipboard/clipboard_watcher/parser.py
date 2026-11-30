# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Analyse syntaxique des balises FILE, FILE_PART, END_FILE et COMMIT_MESSAGE.

import re
from typing import List, Optional, Tuple


class ClipboardBlockParser:
    """Extrait les blocs de fichiers, fragments et messages de commit du presse-papiers."""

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
        """Supprime les clôtures Markdown (triple backtick) en début et fin de bloc."""
        cleaned = list(lines)
        while cleaned and cls.FENCE_LINE_RE.match(cleaned[0].strip()):
            cleaned.pop(0)
        while cleaned and cls.FENCE_LINE_RE.match(cleaned[-1].strip()):
            cleaned.pop()
        return cleaned

    @classmethod
    def parse_commit_message(cls, text: str) -> Optional[str]:
        """Extrait un message de commit si le texte commence par === COMMIT_MESSAGE ===."""
        lines = text.splitlines()
        idx = 0
        while idx < len(lines) and (not lines[idx].strip() or cls.FENCE_LINE_RE.match(lines[idx].strip())):
            idx += 1
        if idx >= len(lines) or not cls.COMMIT_MSG_RE.match(lines[idx].strip()):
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
    def parse_blocks(cls, text: str) -> List[Tuple[str, str, Optional[Tuple[int, int]]]]:
        """Extrait la liste des tuples (chemin_relatif, contenu, (num_part, total_parts)).

        :param text: Texte brut du presse-papiers à analyser.
        :return: Liste des blocs détectés avec leur chemin, leur contenu nettoyé et,
            le cas échéant, le couple (numéro de partie, nombre total de parties).
        """
        results: List[Tuple[str, str, Optional[Tuple[int, int]]]] = []
        current_path: Optional[str] = None
        current_part: Optional[Tuple[int, int]] = None
        current_lines: List[str] = []

        for line in text.splitlines():
            stripped = line.strip()
            m_part = cls.FILE_PART_TAG_RE.match(stripped)
            m_file = cls.FILE_TAG_RE.match(stripped)
            if m_part or m_file:
                if current_path is not None:
                    content = "\n".join(cls.strip_fences(current_lines))
                    results.append((current_path, content, current_part))
                if m_part:
                    current_path = m_part.group(1).strip()
                    current_part = (int(m_part.group(2)), int(m_part.group(3)))
                elif m_file:
                    current_path = m_file.group(1).strip()
                    current_part = None
                current_lines = []
                continue

            if current_path is not None and cls.END_FILE_RE.match(stripped):
                content = "\n".join(cls.strip_fences(current_lines))
                results.append((current_path, content, current_part))
                current_path = None
                current_part = None
                current_lines = []
                continue

            if current_path is not None:
                current_lines.append(line)

        if current_path is not None and current_lines:
            content = "\n".join(cls.strip_fences(current_lines))
            results.append((current_path, content, current_part))

        return results

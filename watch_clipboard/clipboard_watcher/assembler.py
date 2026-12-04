# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Analyse, validation des chemins, nettoyage et assemblage des blocs du presse-papiers.

"""Module assembler.py."""
import os
import re
from typing import Dict, List, Optional, Set
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.part_assembler import assemble_partial_file, cleanup_excess_parts, reset_assembler_event
from clipboard_watcher.project_resolver import list_workspace_projects
from clipboard_watcher.syntax_checker import SyntaxChecker


class UnsafePathError(ValueError):
    """Exception levée lorsqu'un chemin extrait du presse-papiers sort du dossier cible."""


class FileAssembler:
    """Analyse les blocs extraits du presse-papiers, nettoie et assemble les fichiers cibles."""

    FILE_HEADER_PATTERN: str = r"(?m)^[ \t]*(?:#\s*)?=== FILE(?:_PART)?:\s*(.+?)\s*===[ \t]*"
    END_FILE_PATTERN: str = r"(?m)^[ \t]*(?:#\s*)?=== END_FILE ===[ \t]*$"
    MAX_SOURCE_LINES: int = 250
    SIZE_CHECK_EXTS: tuple[str, ...] = (".py", ".js", ".css", ".html")

    def __init__(self, base_dir: str, config: WatcherConfig) -> None:
        """Initialise les répertoires racine et cache miroir de l'assembleur."""
        self.base_dir: str = os.path.realpath(base_dir)
        self.config: WatcherConfig = config
        sep_chars: str = chr(92) + "/"
        temp_sub: str = (self.config.temp_dir_name or "").strip().strip(sep_chars)
        if not temp_sub or temp_sub in (".", ".."):
            temp_sub = ".watch_clipboard"
        self.temp_dir: str = os.path.realpath(os.path.join(self.base_dir, temp_sub))
        self.active_project: str = ""
        self.last_event: Optional[str] = None
        self.recent_events: List[str] = []
        self.ignored_headers: Set[str] = set()
        self.last_syntax_error: Optional[Dict[str, object]] = None
        self.last_path_error: Optional[Dict[str, object]] = None
    def set_active_project(self, project: str) -> None:
        """Mémorise le sous-projet actif du workspace multi-projets."""
        sep_back: str = chr(92)
        clean: str = (project or "").strip().replace(sep_back, "/").strip("/")
        if not clean or clean == "." or clean.startswith("/") or os.path.isabs(clean):
            self.active_project = ""
            return
        candidate: str = os.path.realpath(os.path.join(self.base_dir, clean))
        try:
            if os.path.commonpath([self.base_dir, candidate]) == self.base_dir and os.path.isdir(candidate):
                self.active_project = os.path.relpath(candidate, self.base_dir).replace(sep_back, "/")
                return
        except ValueError:
            pass
        self.active_project = ""

    def _strip_redundant_base_prefix(self, rel_clean: str) -> str:
        """Retire le préfixe redondant du dossier racine en tête de chemin relatif."""
        base_name: str = os.path.basename(self.base_dir)
        prefix: str = f"{base_name}/"
        if base_name and rel_clean.lower().startswith(prefix.lower()):
            stripped: str = rel_clean[len(prefix):]
            if stripped:
                return stripped
        return rel_clean

    def _route_and_validate_workspace_path(self, rel_clean: str) -> str:
        """Valide que le chemin débute par un dossier projet existant du workspace."""
        parts: List[str] = [p for p in rel_clean.split("/") if p]
        known_projects: List[str] = list_workspace_projects(self.base_dir)
        if not known_projects or os.path.basename(self.base_dir).lower() == "tools":
            return rel_clean
        known_low: set[str] = {p.lower() for p in known_projects}
        if len(parts) >= 2 and parts[0].lower() in known_low:
            return rel_clean
        if len(parts) >= 2 and parts[0] not in (".", ".."):
            allowed_str: str = ", ".join(known_projects)
            raise UnsafePathError(
                f"Répertoire racine '{parts[0]}' absent du workspace (attendus : {allowed_str}) pour '{rel_clean}'"
            )
        raise UnsafePathError(f"Chemin sans dossier projet racine du workspace : '{rel_clean}'")

    def _safe_join(self, root_dir: str, rel_path: str) -> str:
        """Résout un chemin relatif sous root_dir après validation du projet cible."""
        sep_back: str = chr(92)
        raw_clean: str = rel_path.strip().replace(sep_back, "/")
        if not raw_clean or raw_clean.startswith("/") or os.path.isabs(raw_clean):
            raise UnsafePathError(f"Chemin interdit (absolu ou vide) : '{rel_path}'")
        raw_clean = self._strip_redundant_base_prefix(raw_clean)
        raw_clean = self._route_and_validate_workspace_path(raw_clean)
        candidate: str = os.path.realpath(os.path.join(root_dir, raw_clean))
        try:
            common: str = os.path.commonpath([root_dir, candidate])
        except ValueError as exc:
            raise UnsafePathError(f"Lecteur incompatible pour '{rel_path}'") from exc
        if common != root_dir or candidate == root_dir:
            raise UnsafePathError(f"Tentative de traversée de répertoire bloquée : '{rel_path}'")
        return candidate
    def has_file_tags(self, raw: str) -> bool:
        """Indique si le texte brut contient au moins une balise FILE ou FILE_PART."""
        clean_raw: str = raw.replace("\u00a0", " ").replace("\r\n", "\n").replace("\r", "\n")
        return bool(re.search(self.FILE_HEADER_PATTERN, clean_raw))

    def resolve_target_path(self, rel_path: str) -> str:
        """Résout et valide le chemin de destination final sous base_dir."""
        return self._safe_join(self.base_dir, rel_path)

    def resolve_temp_path(self, rel_path: str) -> str:
        """Résout et valide le chemin du fragment dans le cache miroir."""
        candidate: str = self._safe_join(self.temp_dir, rel_path)
        if os.path.dirname(candidate) == self.base_dir:
            raise UnsafePathError(f"Le cache partiel doit résider dans {self.temp_dir}")
        return candidate

    def _clean_block_lines(self, raw_block: str) -> str:
        """Retire les marqueurs de fin, les clôtures Markdown et les espaces superflus."""
        truncated: str = next(iter(re.split(self.END_FILE_PATTERN, raw_block, maxsplit=1)), "")
        lines: List[str] = truncated.strip("\n").splitlines()
        fence: str = chr(96) * 3
        first: str = next(iter(lines), "")
        if first.lstrip().startswith(fence):
            lines = lines[1:]
            if lines and next(iter(lines), "").strip() in self.config.strip_lang_tags:
                lines = lines[1:]
        if lines and lines[-1].strip().startswith(fence):
            lines = lines[:-1]
        cleaned: List[str] = [ln.rstrip() for ln in lines]
        return "\n".join(cleaned).rstrip()

    @staticmethod
    def _extract_event_subject(event_text: str) -> str:
        """Extrait le chemin de fichier d'un événement pour dédupliquer son statut."""
        m = re.match(r"^\[[^\]]+\]\s+([^\s(]+)", event_text.strip())
        return m.group(1) if m else event_text.strip()

    def _push_history(self, event_text: str) -> None:
        """Conserve uniquement le dernier statut de chacun des 10 derniers fichiers."""
        self.last_event = event_text
        subject: str = self._extract_event_subject(event_text)
        filtered: List[str] = [ev for ev in self.recent_events if self._extract_event_subject(ev) != subject]
        filtered.append(event_text)
        self.recent_events = filtered[-10:]

    def _record_event(self, tag: str, target_path: str, detail: str = "") -> None:
        """Formate et mémorise un événement horodaté pour un fichier cible."""
        sep_back: str = chr(92)
        rel_display: str = os.path.relpath(target_path, self.base_dir).replace(sep_back, "/")
        suffix: str = f" ({detail})" if detail else ""
        self._push_history(f"[{tag}] {rel_display}{suffix}")

    def _check_source_line_limit(self, target_path: str, rel_display: str) -> Optional[int]:
        """Retourne le nombre de lignes si un fichier applicatif dépasse MAX_SOURCE_LINES."""
        parts = [p.lower() for p in rel_display.split("/")]
        fname = parts[-1] if parts else ""
        if "tests" in parts or fname.startswith("test_") or fname.endswith(".test.js"):
            return None
        if os.path.splitext(fname)[1].lower() not in self.SIZE_CHECK_EXTS:
            return None
        try:
            with open(target_path, "r", encoding=self.config.encoding, errors="replace") as f_in:
                count = len(f_in.read().splitlines())
            return count if count > self.MAX_SOURCE_LINES else None
        except OSError:
            return None
    def _purge_file_cache(self, rel_display: str) -> None:
        """Supprime tous les fragments et métadonnées du fichier dans .watch_clipboard."""
        try:
            temp_base: str = self.resolve_temp_path(rel_display)
            cleanup_excess_parts(temp_base, 1, self.config.max_parts)
        except (UnsafePathError, ValueError, OSError):
            pass

    def reset_event_entry(self, subject: str) -> None:
        """Réinitialise le statut d'un fichier, purge son cache et efface ses erreurs."""
        reset_assembler_event(self, subject)

    def ignore_event_entry(self, subject: str) -> None:
        """Marque une entrée comme ignorée et nettoie son historique et son cache."""
        clean_sub: str = self._extract_event_subject(subject)
        if not clean_sub:
            return
        self.ignored_headers.add(clean_sub.replace("\\", "/").lower())
        reset_assembler_event(self, clean_sub)

    def _verify_written_syntax(self, target_path: str, ok_tag: str = "OK", ok_detail: str = "") -> None:
        """Contrôle la syntaxe et la taille du fichier écrit puis met à jour l'historique."""
        sep_back: str = chr(92)
        rel_display: str = os.path.relpath(target_path, self.base_dir).replace(sep_back, "/")
        err = SyntaxChecker.check_file(target_path, rel_display, encoding=self.config.encoding)
        if err is not None:
            self._purge_file_cache(rel_display)
            self.last_syntax_error = err
            self._record_event("SYNTAXE", target_path, f"ligne {err['line']}")
            print(f"[SYNTAXE] {rel_display}:{err['line']} -> {err['message']}")
            return
        if self.last_syntax_error and self.last_syntax_error.get("file") == rel_display:
            self.last_syntax_error = None
        over_lines = self._check_source_line_limit(target_path, rel_display)
        if over_lines is not None:
            self._record_event("TAILLE", target_path, f"{over_lines} lignes > {self.MAX_SOURCE_LINES}")
            print(f"[TAILLE] {target_path} ({over_lines} lignes > {self.MAX_SOURCE_LINES})")
            return
        self._record_event(ok_tag, target_path, ok_detail)
        suffix: str = f" ({ok_detail})" if ok_detail else ""
        print(f"[{ok_tag}] {target_path}{suffix}")

    def _write_single_file(self, header: str, clean_code: str) -> None:
        """Écrit un fichier complet sur disque et vérifie sa syntaxe."""
        target_path: str = self.resolve_target_path(header)
        cleanup_excess_parts(self.resolve_temp_path(header), 1, self.config.max_parts)
        os.makedirs(os.path.dirname(target_path) or ".", exist_ok=True)
        with open(target_path, "w", encoding=self.config.encoding, newline="\n") as f_out:
            f_out.write(clean_code + "\n")
        self._verify_written_syntax(target_path, ok_tag="OK")

    def process_text(self, raw: str) -> int:
        """Découpe le texte du presse-papiers en blocs FILE/FILE_PART et écrit les fichiers."""
        clean_raw: str = raw.replace("\u00a0", " ").replace("\r\n", "\n").replace("\r", "\n")
        parts: List[str] = re.split(self.FILE_HEADER_PATTERN, clean_raw)
        if len(parts) < 3:
            return 0
        updated, blocked_event, invalid_headers = 0, None, []
        for idx in range(1, len(parts), 2):
            header: str = parts[idx].strip()
            rel_key: str = header.split("|", 1)[0].strip().replace("\\", "/").lower()
            if rel_key in self.ignored_headers:
                continue
            clean_code: str = self._clean_block_lines(parts[idx + 1])
            try:
                if "|" in header:
                    assemble_partial_file(self, header, clean_code)
                else:
                    self._write_single_file(header, clean_code)
                updated += 1
            except (UnsafePathError, ValueError) as exc:
                blocked_event = f"[BLOQUÉ] {exc}"
                invalid_headers.append(header)
                self._push_history(blocked_event)
                print(blocked_event)
        if invalid_headers:
            self.last_path_error = {"headers": invalid_headers, "allowed_projects": list_workspace_projects(self.base_dir), "message": blocked_event or ""}
        elif updated > 0:
            self.last_path_error = None
        if blocked_event is not None:
            self.last_event = blocked_event
        elif updated > 1 and self.last_event:
            self.last_event = f"{self.last_event} (+{updated - 1})"
        return updated

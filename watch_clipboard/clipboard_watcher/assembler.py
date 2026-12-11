# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Analyse, validation des chemins, nettoyage, suppression et assemblage des blocs.

"""Module assembler.py."""
import os
import re
import threading
from typing import Dict, List, Optional, Set, Tuple
from clipboard_watcher.activity_log import GLOBAL_ACTIVITY_LOG
from clipboard_watcher.assembler_paths import PathValidator
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.file_protection import FileProtectionManager
from clipboard_watcher.part_assembler import (
    MALFORMED_HEADER_RE,
    assemble_partial_file,
    clean_block_lines,
    cleanup_excess_parts,
    finalize_batch_events,
    find_broken_headers,
    purge_file_cache,
    push_history_event,
    reset_assembler_event,
)
from clipboard_watcher.syntax_checker import SyntaxChecker


class UnsafePathError(ValueError):
    """Exception levée lorsqu'un chemin extrait du presse-papiers sort du dossier cible."""


class FileAssembler:
    """Analyse les blocs du presse-papiers, nettoie, supprime et assemble les fichiers."""

    FILE_HEADER_PATTERN: str = r"(?m)^[ \t]*(?:(?:#|//)\s*)?=== (FILE|FILE_PART|DELETE_FILE):\s*(.+?)\s*===[ \t]*"
    MAX_SOURCE_LINES: int = 250
    WARN_SOURCE_LINES: int = 210
    MAX_HEADER_COUNTS: int = 200

    def __init__(self, base_dir: str, config: WatcherConfig) -> None:
        """Initialise les répertoires racine et cache miroir de l'assembleur."""
        self.base_dir: str = os.path.realpath(base_dir)
        self.config: WatcherConfig = config
        temp_sub: str = (self.config.temp_dir_name or "").strip().strip(chr(92) + "/") or ".watch_clipboard"
        if temp_sub in (".", ".."):
            temp_sub = ".watch_clipboard"
        self.temp_dir: str = os.path.realpath(os.path.join(self.base_dir, temp_sub))
        self.paths: PathValidator = PathValidator(self.base_dir, self.temp_dir, UnsafePathError)
        self.protection: FileProtectionManager = FileProtectionManager(
            self.base_dir, self.temp_dir, self._is_within_dir, encoding=self.config.encoding
        )
        self._lock: threading.RLock = threading.RLock()
        self.active_project: str = ""
        self.last_event: Optional[str] = None
        self.recent_events: List[str] = []
        self.event_timestamps: Dict[str, str] = {}
        self.processed_headers: List[str] = []
        self.processed_header_counts: Dict[str, int] = {}
        self.processed_seq: int = 0
        self.ignored_headers: Set[str] = set()
        self.last_syntax_error: Optional[Dict[str, object]] = None
        self.last_path_error: Optional[Dict[str, object]] = None
        self.last_header_error: Optional[Dict[str, object]] = None
    @staticmethod
    def _is_within_dir(candidate: str, roots: List[str]) -> bool:
        """Délègue la vérification d'appartenance à PathValidator."""
        return PathValidator.is_within_dir(candidate, roots)

    def set_active_project(self, project: str) -> None:
        """Mémorise le sous-projet actif du workspace multi-projets."""
        clean: str = (project or "").strip().replace(chr(92), "/").strip("/")
        if not clean or clean == "." or clean.startswith("/") or os.path.isabs(clean):
            self.active_project = ""
            return
        candidate: str = os.path.realpath(os.path.join(self.base_dir, clean))
        if self._is_within_dir(candidate, [self.base_dir]) and os.path.isdir(candidate):
            self.active_project = os.path.relpath(candidate, self.base_dir).replace(chr(92), "/")
            return
        self.active_project = ""

    def _strip_redundant_base_prefix(self, rel_clean: str) -> str:
        """Délègue le nettoyage du préfixe racine à PathValidator."""
        return self.paths.strip_redundant_base_prefix(rel_clean)

    def has_file_tags(self, raw: str) -> bool:
        """Indique si le texte brut contient au moins une balise FILE/FILE_PART/DELETE_FILE."""
        clean_raw: str = raw.replace("\u00a0", " ").replace("\r\n", "\n").replace("\r", "\n")
        return bool(re.search(self.FILE_HEADER_PATTERN, clean_raw) or MALFORMED_HEADER_RE.search(clean_raw))

    def resolve_target_path(self, rel_path: str) -> str:
        """Résout et valide le chemin de destination final sous base_dir."""
        return self.paths.resolve_target(rel_path)

    def resolve_temp_path(self, rel_path: str) -> str:
        """Résout et valide le chemin du fragment dans le cache miroir."""
        return self.paths.resolve_temp(rel_path)

    @staticmethod
    def _extract_event_subject(event_text: str) -> str:
        """Extrait le chemin de fichier d'un événement pour dédupliquer son statut."""
        m = re.match(r"^\[[^\]]+\]\s+([^\s(]+)", event_text.strip())
        return m.group(1) if m else event_text.strip()

    def list_recent_prev_files(self) -> List[str]:
        """Retourne les fichiers récents disposant d'une sauvegarde .prev."""
        with self._lock:
            return self.protection.filter_subjects([self._extract_event_subject(e) for e in self.recent_events], "prev")

    def list_locked_files(self) -> List[str]:
        """Retourne la liste triée des fichiers verrouillés manuellement 🔒."""
        with self._lock:
            return sorted(self.protection.load_locked_files())

    def list_recent_staged_files(self) -> List[str]:
        """Retourne les fichiers récents disposant d'un contenu .staged en attente."""
        with self._lock:
            return self.protection.filter_subjects([self._extract_event_subject(e) for e in self.recent_events], "staged")

    def _record_processed_header(self, header: str) -> None:
        """Enregistre l'en-tête et incrémente son compteur monotone borné."""
        norm_hdr: str = " ".join(header.strip().replace("\\", "/").split())
        if not norm_hdr:
            return
        self.processed_seq += 1
        prev_cnt: int = self.processed_header_counts.pop(norm_hdr, 0)
        self.processed_header_counts[norm_hdr] = prev_cnt + 1
        while len(self.processed_header_counts) > self.MAX_HEADER_COUNTS:
            oldest_key: str = next(iter(self.processed_header_counts))
            del self.processed_header_counts[oldest_key]
        self.processed_headers = [h for h in self.processed_headers if h != norm_hdr][-29:] + [norm_hdr]
    def _record_event(self, tag: str, target_path: str, detail: str = "") -> None:
        """Formate, mémorise et journalise un événement pour un fichier cible."""
        rel_display: str = os.path.relpath(target_path, self.base_dir).replace(chr(92), "/")
        raw_ev: str = f"[{tag}] {rel_display}" + (f" ({detail})" if detail else "")
        push_history_event(self, raw_ev)
        GLOBAL_ACTIVITY_LOG.record(tag, f"{rel_display} ({detail})" if detail else rel_display)
        if tag not in ("OK", "COMPLET", "ATTENTE", "SYNTAXE", "TAILLE"):
            SyntaxChecker._safe_print(raw_ev)

    def _purge_file_cache(self, rel_display: str) -> None:
        """Purge le cache partiel d'un fichier dans .watch_clipboard."""
        purge_file_cache(self, rel_display)

    def reset_event_entry(self, subject: str) -> None:
        """Réinitialise le statut d'un fichier, purge son cache et efface ses erreurs."""
        with self._lock:
            reset_assembler_event(self, subject, ignore=False)

    def ignore_event_entry(self, subject: str) -> None:
        """Marque une entrée comme ignorée et nettoie son historique et son cache."""
        with self._lock:
            reset_assembler_event(self, subject, ignore=True)

    def _verify_written_syntax(self, target_path: str, ok_tag: str = "OK", ok_detail: str = "") -> None:
        """Contrôle la syntaxe et la taille du fichier écrit puis met à jour l'historique."""
        SyntaxChecker.verify_written_file(self, target_path, ok_tag=ok_tag, ok_detail=ok_detail)

    def _write_validated_content(self, target_path: str, full_source: str, ok_tag: str = "OK", ok_detail: str = "") -> None:
        """Vérifie troncature, respecte le verrou 🔒 (.staged) ou écrit sur disque."""
        rel_display: str = os.path.relpath(target_path, self.base_dir).replace(chr(92), "/")
        trunc_err = SyntaxChecker.detect_truncation(rel_display, full_source)
        if trunc_err is not None:
            purge_file_cache(self, rel_display)
            self.last_syntax_error = trunc_err
            self._record_event("TRUNC", target_path, f"ligne {trunc_err['line']} : {trunc_err['message']}")
            return
        if self.protection.is_locked(rel_display):
            self.protection.stage_content(rel_display, full_source + "\n")
            self._record_event("VERROUILLÉ", target_path, "en attente .staged 🔒")
            return
        self.protection.backup_before_overwrite(target_path)
        os.makedirs(os.path.dirname(target_path) or ".", exist_ok=True)
        with open(target_path, "w", encoding=self.config.encoding, newline="\n") as f_out:
            f_out.write(full_source + "\n")
        self._verify_written_syntax(target_path, ok_tag=ok_tag, ok_detail=ok_detail)
    def _dispatch_parsed_block(self, kind: str, header: str, clean_code: str) -> None:
        """Exécute la suppression, l'assemblage partiel ou l'écriture d'un bloc validé."""
        if kind == "DELETE_FILE":
            self.protection.delete_with_backup(self.resolve_target_path(header), assembler=self)
        elif kind == "FILE_PART" or "|" in header:
            assemble_partial_file(self, header, clean_code)
        else:
            cleanup_excess_parts(self.resolve_temp_path(header), 1, self.config.max_parts)
            self._write_validated_content(self.resolve_target_path(header), clean_code, ok_tag="OK")

    def _apply_parsed_parts(self, parts: List[str]) -> Tuple[int, Optional[str], List[str], Set[str]]:
        """Traite chaque bloc extrait et retourne (nb_ok, dernier_blocage, invalides, fichiers)."""
        updated, blocked_event, invalid_headers, touched_files = 0, None, [], set()
        for idx in range(1, len(parts), 3):
            kind, header = parts[idx].strip(), parts[idx + 1].strip()
            file_key: str = header.split("|", 1)[0].strip().replace("\\", "/").lower()
            if file_key in self.ignored_headers:
                SyntaxChecker._safe_print(f"[IGNORÉ] {header} (dans ignored_headers)")
                continue
            try:
                self._dispatch_parsed_block(kind, header, clean_block_lines(parts[idx + 2], self.config.strip_lang_tags))
                self._record_processed_header(header)
                updated += 1
                touched_files.add(file_key)
            except (UnsafePathError, ValueError) as exc:
                blocked_event = f"[BLOQUÉ] {exc}"
                invalid_headers.append(header)
                self._record_processed_header(header)
                push_history_event(self, blocked_event)
                GLOBAL_ACTIVITY_LOG.record("BLOCKED", str(exc))
                SyntaxChecker._safe_print(blocked_event)
        return updated, blocked_event, invalid_headers, touched_files

    def process_text(self, raw: str) -> int:
        """Découpe le texte du presse-papiers en blocs FILE/FILE_PART/DELETE_FILE."""
        clean_raw: str = raw.replace("\u00a0", " ").replace("\r\n", "\n").replace("\r", "\n")
        with self._lock:
            broken_headers: List[str] = find_broken_headers(clean_raw)
            if broken_headers:
                err_ev: str = f"[ENTÊTE CASSÉ] {broken_headers[0]}"
                self.last_header_error = {"headers": broken_headers, "message": f"En-tête malformé : '{broken_headers[0]}'"}
                push_history_event(self, err_ev)
                GLOBAL_ACTIVITY_LOG.record("ERR", err_ev)
                SyntaxChecker._safe_print(err_ev)
                return 0
            parts: List[str] = re.split(self.FILE_HEADER_PATTERN, clean_raw)
            if len(parts) < 4:
                return 0
            self.last_header_error = None
            updated, blocked_event, invalid_headers, touched = self._apply_parsed_parts(parts)
            finalize_batch_events(self, updated, blocked_event, invalid_headers, touched)
            return updated

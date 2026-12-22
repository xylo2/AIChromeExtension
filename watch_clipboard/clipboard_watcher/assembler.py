# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Analyse, validation des chemins, nettoyage, suppression et assemblage.

"""Module assembler.py."""

import os
import re
import threading
from typing import Dict, List, Optional, Set, Tuple
from clipboard_watcher.activity_log import GLOBAL_ACTIVITY_LOG
from clipboard_watcher.assembler_events import (
    collect_recent_subjects,
    extract_event_subject,
    record_assembler_event,
    record_processed_header,
)
from clipboard_watcher.assembler_paths import PathValidator
from clipboard_watcher.assembler_write_helper import (
    apply_parsed_parts,
    dispatch_parsed_block,
    write_validated_content,
)
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.file_protection import FileProtectionManager
from clipboard_watcher.file_request_resolver import RequestedFilesResolver
from clipboard_watcher.part_assembler import (
    MALFORMED_HEADER_RE,
    finalize_batch_events,
    find_broken_headers,
    purge_file_cache,
    push_history_event,
    reset_assembler_event,
)
from clipboard_watcher.syntax_checker import SyntaxChecker


class UnsafePathError(ValueError):
    "Exception levée si un chemin sort du dossier cible."


class FileAssembler:
    "Analyse les blocs, nettoie, supprime et assemble les fichiers."

    FILE_HEADER_PATTERN: str = (
        r"(?m)^[ \t]*(?:(?:#|//)\s*)?"
        r"=== (FILE|FILE_PART|DELETE_FILE):\s*(.+?)\s*===[ \t]*"
    )
    MAX_SOURCE_LINES: int = 250
    WARN_SOURCE_LINES: int = 210
    MAX_HEADER_COUNTS: int = 200

    def __init__(self, base_dir: str, config: WatcherConfig) -> None:
        "Initialise les répertoires racine et cache miroir."
        self.base_dir: str = os.path.realpath(base_dir)
        self.config: WatcherConfig = config
        raw_tmp: str = (self.config.temp_dir_name or "").strip()
        temp_sub: str = raw_tmp.strip(chr(92) + "/") or ".watch_clipboard"
        if temp_sub in (".", ".."):
            temp_sub = ".watch_clipboard"
        joined_tmp: str = os.path.join(self.base_dir, temp_sub)
        self.temp_dir: str = os.path.realpath(joined_tmp)
        self.paths = PathValidator(self.base_dir, self.temp_dir, UnsafePathError)
        self.protection = FileProtectionManager(
            self.base_dir,
            self.temp_dir,
            self._is_within_dir,
            encoding=self.config.encoding,
        )
        self._lock: threading.Lock = threading.Lock()
        self.active_project: str = ""
        self.last_event: Optional[str] = None
        self.recent_events: List[str] = []
        self.event_timestamps: Dict[str, str] = {}
        self.processed_headers: List[str] = []
        self.processed_header_counts: Dict[str, int] = {}
        self.ignored_headers: Set[str] = set()
        self.processed_seq: int = 0
        self.last_syntax_error: Optional[Dict[str, object]] = None
        self.last_path_error: Optional[Dict[str, object]] = None
        self.last_header_error: Optional[Dict[str, object]] = None

    @staticmethod
    def _is_within_dir(candidate: str, roots: List[str]) -> bool:
        "Vérifie que candidate reste confiné sous l'une des racines."
        return PathValidator.is_within_dir(candidate, roots)

    def set_active_project(self, project: str = "") -> None:
        "Mémorise le sous-projet actif sélectionné dans l'interface."
        clean: str = (project or "").strip().replace("\\", "/").strip("/")
        if not clean or clean == ".":
            self.active_project = ""
            return
        candidate: str = os.path.realpath(os.path.join(self.base_dir, clean))
        if self._is_within_dir(candidate, [self.base_dir]) and os.path.isdir(candidate):
            rel: str = os.path.relpath(candidate, self.base_dir)
            self.active_project = rel.replace(chr(92), "/")
            return
        self.active_project = ""

    def has_file_tags(self, raw: str) -> bool:
        "Indique si raw contient une balise FILE/FILE_PART/DELETE_FILE."
        norm: str = raw.replace("\u00a0", " ")
        clean_raw: str = norm.replace("\r\n", "\n").replace("\r", "\n")
        return bool(
            re.search(self.FILE_HEADER_PATTERN, clean_raw)
            or MALFORMED_HEADER_RE.search(clean_raw)
        )

    def _strip_redundant_base_prefix(self, rel_path: str) -> str:
        "Retire un éventuel préfixe redondant du dossier racine base_dir."
        clean: str = str(rel_path or "").strip().replace("\\", "/").lstrip("/")
        base_name: str = os.path.basename(self.base_dir).strip()
        prefix: str = f"{base_name}/"
        if base_name and clean.lower().startswith(prefix.lower()):
            return clean[len(prefix) :]
        return clean

    def resolve_target_path(self, rel_path: str) -> str:
        "Résout et valide le chemin final sous base_dir."
        return self.paths.resolve_target(rel_path)

    def resolve_temp_path(self, rel_path: str) -> str:
        "Résout et valide le chemin du fragment dans le cache."
        return self.paths.resolve_temp(rel_path)

    @staticmethod
    def _extract_event_subject(event_text: str) -> str:
        "Extrait le chemin de fichier d'un événement."
        return extract_event_subject(event_text)

    def list_recent_prev_files(self) -> List[str]:
        "Retourne les fichiers récents ayant une sauvegarde .prev."
        with self._lock:
            subjects: List[str] = collect_recent_subjects(self.recent_events)
            return self.protection.filter_subjects(subjects, "prev")

    def list_locked_files(self) -> List[str]:
        "Retourne la liste triée des fichiers verrouillés."
        with self._lock:
            return sorted(self.protection.load_locked_files())

    def list_recent_staged_files(self) -> List[str]:
        "Retourne les fichiers récents ayant un fichier .staged."
        with self._lock:
            subjects: List[str] = collect_recent_subjects(self.recent_events)
            return self.protection.filter_subjects(subjects, "staged")

    def _record_processed_header(self, header: str) -> None:
        "Enregistre l'en-tête et incrémente son compteur borné."
        record_processed_header(self, header)

    def _record_event(self, tag: str, target_path: str, detail: str = "") -> None:
        "Formate, mémorise et journalise un événement."
        if tag in ("OK", "COMPLET", "SUPPRIMÉ", "RESTAURÉ", "TAILLE"):
            RequestedFilesResolver.invalidate_cache()
        record_assembler_event(self, tag, target_path, detail)

    def _purge_file_cache(self, rel_display: str) -> None:
        "Supprime les fragments résiduels d'un fichier dans le cache."
        purge_file_cache(self, rel_display)

    def reset_event_entry(self, subject: str) -> None:
        "Réinitialise le statut d'un fichier et purge son cache."
        with self._lock:
            reset_assembler_event(self, subject, ignore=False)

    def ignore_event_entry(self, subject: str) -> None:
        "Marque une entrée comme ignorée et nettoie son cache."
        with self._lock:
            reset_assembler_event(self, subject, ignore=True)

    def _verify_written_syntax(
        self, target_path: str, ok_tag: str = "OK", ok_detail: str = ""
    ) -> None:
        "Contrôle la syntaxe et la taille du fichier écrit."
        SyntaxChecker.verify_written_file(
            self, target_path, ok_tag=ok_tag, ok_detail=ok_detail
        )

    def _write_validated_content(
        self,
        target_path: str,
        full_source: str,
        ok_tag: str = "OK",
        ok_detail: str = "",
    ) -> None:
        "Vérifie troncature, respecte .staged ou écrit sur disque."
        write_validated_content(
            self, target_path, full_source, ok_tag=ok_tag, ok_detail=ok_detail
        )

    def _dispatch_parsed_block(self, kind: str, header: str, clean_code: str) -> None:
        "Exécute suppression, assemblage partiel ou écriture."
        dispatch_parsed_block(self, kind, header, clean_code)

    def _apply_parsed_parts(
        self, parts: List[str]
    ) -> Tuple[int, Optional[str], List[str], Set[str]]:
        "Traite chaque bloc extrait et retourne son bilan."
        return apply_parsed_parts(self, parts, UnsafePathError)

    def process_text(self, raw: str) -> int:
        "Découpe le texte en blocs FILE/FILE_PART/DELETE_FILE."
        clean_raw: str = (
            raw.replace("\u00a0", " ").replace("\r\n", "\n").replace("\r", "\n")
        )
        with self._lock:
            broken_headers: List[str] = find_broken_headers(clean_raw)
            if broken_headers:
                first_broken: str = broken_headers[0]
                err_ev: str = f"[ENTÊTE CASSÉ] {first_broken}"
                msg: str = f"En-tête malformé : '{first_broken}'"
                self.last_header_error = {"headers": broken_headers, "message": msg}
                push_history_event(self, err_ev)
                GLOBAL_ACTIVITY_LOG.record("ERR", err_ev)
                SyntaxChecker._safe_print(err_ev)
                return 0
            parts: List[str] = re.split(self.FILE_HEADER_PATTERN, clean_raw)
            if len(parts) < 4:
                return 0
            updated, blocked_event, invalid_headers, touched_files = (
                self._apply_parsed_parts(parts)
            )
            finalize_batch_events(
                self, updated, blocked_event, invalid_headers, touched_files
            )
            return updated

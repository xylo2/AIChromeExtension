# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Analyse, validation des chemins, nettoyage, suppression et assemblage des blocs.

"""Module assembler.py."""
import os
import re
from typing import Dict, List, Optional, Set, Tuple
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.file_protection import FileProtectionManager
from clipboard_watcher.part_assembler import (
    MALFORMED_HEADER_RE,
    assemble_partial_file,
    clean_block_lines,
    cleanup_excess_parts,
    find_broken_headers,
    push_history_event,
    reset_assembler_event,
)
from clipboard_watcher.project_resolver import list_workspace_projects, validate_workspace_rel_path
from clipboard_watcher.syntax_checker import SyntaxChecker


class UnsafePathError(ValueError):
    """Exception levée lorsqu'un chemin extrait du presse-papiers sort du dossier cible."""


class FileAssembler:
    """Analyse les blocs du presse-papiers, nettoie, supprime et assemble les fichiers."""

    FILE_HEADER_PATTERN: str = r"(?m)^[ \t]*(?:(?:#|//)\s*)?=== (FILE|FILE_PART|DELETE_FILE):\s*(.+?)\s*===[ \t]*"
    MAX_SOURCE_LINES: int = 250

    def __init__(self, base_dir: str, config: WatcherConfig) -> None:
        """Initialise les répertoires racine et cache miroir de l'assembleur."""
        self.base_dir: str = os.path.realpath(base_dir)
        self.config: WatcherConfig = config
        temp_sub: str = (self.config.temp_dir_name or "").strip().strip(chr(92) + "/") or ".watch_clipboard"
        if temp_sub in (".", ".."):
            temp_sub = ".watch_clipboard"
        self.temp_dir: str = os.path.realpath(os.path.join(self.base_dir, temp_sub))
        self.protection: FileProtectionManager = FileProtectionManager(
            self.base_dir, self.temp_dir, self._is_within_dir, encoding=self.config.encoding
        )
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
        """Vérifie qu'un chemin résolu reste strictement sous l'une des racines."""
        cand_norm: str = os.path.normcase(os.path.realpath(candidate))
        for root in roots:
            root_norm: str = os.path.normcase(os.path.realpath(root))
            try:
                if os.path.commonpath([root_norm, cand_norm]) == root_norm and cand_norm != root_norm:
                    return True
            except ValueError:
                continue
        return False

    def set_active_project(self, project: str) -> None:
        """Mémorise le sous-projet actif du workspace multi-projets."""
        clean: str = (project or "").strip().replace(chr(92), "/").strip("/")
        if not clean or clean == "." or clean.startswith("/") or os.path.isabs(clean):
            self.active_project = ""
            return
        candidate: str = os.path.realpath(os.path.join(self.base_dir, clean))
        try:
            if os.path.commonpath([self.base_dir, candidate]) == self.base_dir and os.path.isdir(candidate):
                self.active_project = os.path.relpath(candidate, self.base_dir).replace(chr(92), "/")
                return
        except ValueError:
            pass
        self.active_project = ""

    def _strip_redundant_base_prefix(self, rel_clean: str) -> str:
        """Retire le préfixe redondant du dossier racine en tête de chemin relatif."""
        base_name: str = os.path.basename(self.base_dir)
        prefix: str = f"{base_name}/"
        if base_name and rel_clean.lower().startswith(prefix.lower()):
            return rel_clean[len(prefix):] or rel_clean
        return rel_clean

    def _safe_join(self, root_dir: str, rel_path: str) -> str:
        """Résout un chemin relatif sous root_dir après validation du projet cible."""
        raw_clean: str = rel_path.strip().replace(chr(92), "/")
        if not raw_clean or raw_clean.startswith("/") or os.path.isabs(raw_clean):
            raise UnsafePathError(f"Chemin interdit (absolu ou vide) : '{rel_path}'")
        raw_clean = validate_workspace_rel_path(self.base_dir, self._strip_redundant_base_prefix(raw_clean), UnsafePathError)
        candidate: str = os.path.realpath(os.path.join(root_dir, raw_clean))
        try:
            common: str = os.path.commonpath([root_dir, candidate])
        except ValueError as exc:
            raise UnsafePathError(f"Lecteur incompatible pour '{rel_path}'") from exc
        if common != root_dir or candidate == root_dir:
            raise UnsafePathError(f"Tentative de traversée de répertoire bloquée : '{rel_path}'")
        return candidate

    def has_file_tags(self, raw: str) -> bool:
        """Indique si le texte brut contient au moins une balise FILE/FILE_PART/DELETE_FILE."""
        clean_raw: str = raw.replace("\u00a0", " ").replace("\r\n", "\n").replace("\r", "\n")
        return bool(re.search(self.FILE_HEADER_PATTERN, clean_raw) or MALFORMED_HEADER_RE.search(clean_raw))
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
        """Délègue le nettoyage des marqueurs de fin et clôtures Markdown."""
        return clean_block_lines(raw_block, self.config.strip_lang_tags)

    @staticmethod
    def _extract_event_subject(event_text: str) -> str:
        """Extrait le chemin de fichier d'un événement pour dédupliquer son statut."""
        m = re.match(r"^\[[^\]]+\]\s+([^\s(]+)", event_text.strip())
        return m.group(1) if m else event_text.strip()

    def list_recent_prev_files(self) -> List[str]:
        """Retourne les fichiers récents disposant d'une sauvegarde .prev."""
        return self.protection.filter_subjects([self._extract_event_subject(e) for e in self.recent_events], "prev")

    def list_locked_files(self) -> List[str]:
        """Retourne la liste triée des fichiers verrouillés manuellement 🔒."""
        return sorted(self.protection.load_locked_files())

    def list_recent_staged_files(self) -> List[str]:
        """Retourne les fichiers récents disposant d'un contenu .staged en attente."""
        return self.protection.filter_subjects([self._extract_event_subject(e) for e in self.recent_events], "staged")

    def _record_processed_header(self, header: str) -> None:
        """Enregistre l'en-tête et incrémente son compteur monotone pour acquittement."""
        norm_hdr: str = " ".join(header.strip().replace("\\", "/").split())
        if norm_hdr:
            self.processed_seq += 1
            self.processed_header_counts[norm_hdr] = self.processed_header_counts.get(norm_hdr, 0) + 1
            self.processed_headers = [h for h in self.processed_headers if h != norm_hdr][-29:] + [norm_hdr]

    def _record_event(self, tag: str, target_path: str, detail: str = "") -> None:
        """Formate, mémorise et journalise un événement pour un fichier cible."""
        rel_display: str = os.path.relpath(target_path, self.base_dir).replace(chr(92), "/")
        raw_ev: str = f"[{tag}] {rel_display}" + (f" ({detail})" if detail else "")
        push_history_event(self, raw_ev)
        if tag not in ("OK", "COMPLET", "ATTENTE", "SYNTAXE", "TAILLE"):
            SyntaxChecker._safe_print(raw_ev)

    def _purge_file_cache(self, rel_display: str) -> None:
        """Supprime tous les fragments et métadonnées du fichier dans .watch_clipboard."""
        try:
            cleanup_excess_parts(self.resolve_temp_path(rel_display), 1, self.config.max_parts)
        except (UnsafePathError, ValueError, OSError):
            pass

    def reset_event_entry(self, subject: str) -> None:
        """Réinitialise le statut d'un fichier, purge son cache et efface ses erreurs."""
        reset_assembler_event(self, subject)

    def ignore_event_entry(self, subject: str) -> None:
        """Marque une entrée comme ignorée et nettoie son historique et son cache."""
        clean_sub: str = self._extract_event_subject(subject)
        if clean_sub:
            self.ignored_headers.add(clean_sub.replace("\\", "/").lower())
            reset_assembler_event(self, clean_sub)
    def _check_truncation_before_write(self, target_path: str, source: str) -> bool:
        """Bloque l'écriture si une troncature IA est détectée et purge le cache."""
        rel_display: str = os.path.relpath(target_path, self.base_dir).replace(chr(92), "/")
        trunc_err = SyntaxChecker.detect_truncation(rel_display, source)
        if trunc_err is None:
            return False
        self._purge_file_cache(rel_display)
        self.last_syntax_error = trunc_err
        self._record_event("TRUNC", target_path, f"ligne {trunc_err['line']} : {trunc_err['message']}")
        return True

    def _verify_written_syntax(self, target_path: str, ok_tag: str = "OK", ok_detail: str = "") -> None:
        """Contrôle la syntaxe et la taille du fichier écrit puis met à jour l'historique."""
        SyntaxChecker.verify_written_file(self, target_path, ok_tag=ok_tag, ok_detail=ok_detail)

    def _write_validated_content(self, target_path: str, full_source: str, ok_tag: str = "OK", ok_detail: str = "") -> None:
        """Vérifie troncature, respecte le verrou 🔒 (.staged) ou écrit sur disque."""
        if self._check_truncation_before_write(target_path, full_source):
            return
        rel_display: str = os.path.relpath(target_path, self.base_dir).replace(chr(92), "/")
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
            target_path: str = self.resolve_target_path(header)
            cleanup_excess_parts(self.resolve_temp_path(header), 1, self.config.max_parts)
            self._write_validated_content(target_path, clean_code, ok_tag="OK")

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
                self._dispatch_parsed_block(kind, header, self._clean_block_lines(parts[idx + 2]))
                self._record_processed_header(header)
                updated += 1
                touched_files.add(file_key)
            except (UnsafePathError, ValueError) as exc:
                blocked_event = f"[BLOQUÉ] {exc}"
                invalid_headers.append(header)
                self._record_processed_header(header)
                push_history_event(self, blocked_event)
                SyntaxChecker._safe_print(blocked_event)
        return updated, blocked_event, invalid_headers, touched_files

    def process_text(self, raw: str) -> int:
        """Découpe le texte du presse-papiers en blocs FILE/FILE_PART/DELETE_FILE."""
        clean_raw: str = raw.replace("\u00a0", " ").replace("\r\n", "\n").replace("\r", "\n")
        broken_headers: List[str] = find_broken_headers(clean_raw)
        if broken_headers:
            err_ev: str = f"[ENTÊTE CASSÉ] {broken_headers[0]}"
            self.last_header_error = {"headers": broken_headers, "message": f"En-tête malformé : '{broken_headers[0]}'"}
            push_history_event(self, err_ev)
            SyntaxChecker._safe_print(err_ev)
            return 0
        parts: List[str] = re.split(self.FILE_HEADER_PATTERN, clean_raw)
        if len(parts) < 4:
            return 0
        self.last_header_error = None
        updated, blocked_event, invalid_headers, touched = self._apply_parsed_parts(parts)
        self.last_path_error = {"headers": invalid_headers, "allowed_projects": list_workspace_projects(self.base_dir), "message": blocked_event or ""} if invalid_headers else (None if updated > 0 else self.last_path_error)
        if blocked_event is not None:
            push_history_event(self, blocked_event)
        elif len(touched) > 1 and self.last_event:
            self.last_event = f"{self.last_event} (+{len(touched) - 1})"
        return updated

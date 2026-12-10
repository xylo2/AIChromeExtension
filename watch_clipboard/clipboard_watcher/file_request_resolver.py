# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Résolution sécurisée des fichiers cités par l'IA et de leurs tests associés."""

from collections import Counter
import os
import re
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

IGNORED_DIRS: Set[str] = {
    ".git", ".venv", "venv", "env", "__pycache__", "node_modules",
    ".watch_clipboard", ".watch_clipboard_runtime", ".native_host",
    "htmlcov", ".pytest_cache", ".mypy_cache", ".ruff_cache",
    "dist", "build", ".egg-info", "site-packages",
}
TEST_FILE_RE = re.compile(r"(?:^test_.*\.py$|_test\.py$|\.(?:test|spec)\.js$)", re.IGNORECASE)


class RequestedFilesResolver:
    """Résout une liste de chemins relatifs incomplets et leurs tests liés."""

    def __init__(
        self,
        workspace_root: str,
        project_dir: str,
        is_within_roots_fn: Callable[[str, List[str]], bool],
    ) -> None:
        """Initialise le résolveur avec la racine workspace et le projet actif."""
        self.workspace_real: str = os.path.realpath(workspace_root)
        self.project_real: str = os.path.realpath(project_dir)
        self._is_within_roots = is_within_roots_fn

    def _walk_root(self, scan_root: str) -> List[Tuple[str, str]]:
        """Parcourt un répertoire cible en ignorant les caches et environnements virtuels."""
        if not os.path.isdir(scan_root):
            return []
        collected: List[Tuple[str, str]] = []
        for cur_root, dirs, files in os.walk(scan_root):
            dirs[:] = [
                d for d in sorted(dirs)
                if d not in IGNORED_DIRS and not d.endswith(".egg-info")
            ]
            for fname in sorted(files):
                abs_path: str = os.path.realpath(os.path.join(cur_root, fname))
                if not self._is_within_roots(abs_path, [self.workspace_real]):
                    continue
                rel_path: str = os.path.relpath(abs_path, self.workspace_real).replace("\\", "/")
                collected.append((rel_path, abs_path))
        return collected
    def _collect_all_files(self) -> List[Tuple[str, str]]:
        """Indexe prioritairement le projet actif pour éviter de parcourir tout le workspace."""
        if self.project_real != self.workspace_real and self._is_within_roots(
            self.project_real, [self.workspace_real]
        ):
            proj_files = self._walk_root(self.project_real)
            if proj_files:
                return proj_files
        return self._walk_root(self.workspace_real)

    def _collect_sibling_files(self) -> List[Tuple[str, str]]:
        """Indexe les autres projets du workspace lorsqu'un fichier est absent du projet actif."""
        if self.project_real == self.workspace_real or not os.path.isdir(self.workspace_real):
            return []
        collected: List[Tuple[str, str]] = []
        for entry in sorted(os.listdir(self.workspace_real)):
            if entry in IGNORED_DIRS or entry.startswith("."):
                continue
            cand_root: str = os.path.realpath(os.path.join(self.workspace_real, entry))
            if cand_root == self.project_real or not os.path.isdir(cand_root):
                continue
            if self._is_within_roots(cand_root, [self.workspace_real]):
                collected.extend(self._walk_root(cand_root))
        return collected

    def _detect_suggested_project(
        self, resolved_list: List[Tuple[str, str]], active_prefix: str
    ) -> Optional[str]:
        """Identifie le projet frère majoritaire lorsque des fichiers proviennent d'un autre dépôt."""
        if not active_prefix or self.project_real == self.workspace_real:
            return None
        active_low: str = active_prefix.lower()
        external_counts: Counter[str] = Counter()
        for rel_p, _ in resolved_list:
            parts: List[str] = rel_p.split("/")
            if len(parts) >= 2 and parts[0].lower() != active_low:
                external_counts[parts[0]] += 1
        if not external_counts:
            return None
        return external_counts.most_common(1)[0][0]

    def _resolve_workspace_direct(self, clean: str) -> List[Tuple[str, str]]:
        """Résout un chemin directement sous la racine du workspace (y compris ../Projet/...)."""
        rel_from_ws: str = clean[3:] if clean.startswith("../") else clean
        parts: List[str] = [p for p in rel_from_ws.split("/") if p]
        if len(parts) < 2 or ".." in parts:
            return []
        cand_abs: str = os.path.realpath(os.path.join(self.workspace_real, *parts))
        if not self._is_within_roots(cand_abs, [self.workspace_real]) or not os.path.isfile(cand_abs):
            return []
        rel_ws: str = os.path.relpath(cand_abs, self.workspace_real).replace("\\", "/")
        return [(rel_ws, cand_abs)]
    def _match_single_candidate(
        self, raw_cand: str, indexed: List[Tuple[str, str]], proj_prefix: str
    ) -> List[Tuple[str, str]]:
        """Résout un candidat brut par correspondance directe, multi-projet ou suffixe."""
        clean: str = raw_cand.strip().replace("\\", "/")
        clean = clean[2:] if clean.startswith("./") else clean
        if not clean:
            return []
        cross_direct: List[Tuple[str, str]] = self._resolve_workspace_direct(clean)
        if cross_direct:
            return cross_direct
        if ".." in clean.split("/"):
            return []
        direct_targets: Set[str] = {clean.lower(), f"{proj_prefix}/{clean}".lower()} if proj_prefix else {clean.lower()}
        direct: List[Tuple[str, str]] = [item for item in indexed if item[0].lower() in direct_targets]
        if direct:
            return direct
        suffix: str = f"/{clean.lower()}"
        by_suffix: List[Tuple[str, str]] = [item for item in indexed if item[0].lower().endswith(suffix)]
        if by_suffix:
            return by_suffix
        if "/" not in clean:
            return [item for item in indexed if os.path.basename(item[0]).lower() == clean.lower()]
        return []

    def _find_related_tests(
        self, resolved_files: List[Tuple[str, str]], indexed: List[Tuple[str, str]]
    ) -> List[Tuple[str, str]]:
        """Détecte les fichiers de tests associés par nommage ou import direct."""
        already_rel: Set[str] = {r for r, _ in resolved_files}
        stems: Set[str] = {
            os.path.splitext(os.path.basename(r))[0] for r, _ in resolved_files
            if not TEST_FILE_RE.search(os.path.basename(r))
            and len(os.path.splitext(os.path.basename(r))[0]) >= 3
            and os.path.splitext(os.path.basename(r))[0] != "__init__"
        }
        if not stems:
            return []
        search_pool: List[Tuple[str, str]] = list(indexed)
        seen_pool: Set[str] = {r for r, _ in search_pool}
        for rel_p, _ in resolved_files:
            parts: List[str] = rel_p.split("/")
            extra_root: str = os.path.realpath(os.path.join(self.workspace_real, parts[0])) if len(parts) >= 2 else ""
            if extra_root and extra_root != self.project_real and self._is_within_roots(extra_root, [self.workspace_real]):
                for item in self._walk_root(extra_root):
                    if item[0] not in seen_pool:
                        seen_pool.add(item[0])
                        search_pool.append(item)
        return [
            (r, a) for r, a in search_pool
            if r not in already_rel and TEST_FILE_RE.search(os.path.basename(r)) and self._test_matches_stems(r, a, stems)
        ]
    def _test_matches_stems(self, rel_p: str, abs_p: str, stems: Set[str]) -> bool:
        """Vérifie si un fichier de tests cible un des modules résolus."""
        base_low: str = os.path.basename(rel_p).lower()
        if any(s.lower() in base_low for s in stems):
            return True
        try:
            with open(abs_p, "r", encoding="utf-8", errors="replace") as f_in:
                head: str = f_in.read(4096)
        except OSError:
            return False
        return any(re.search(rf"\b{re.escape(s)}\b", head) for s in stems)

    def _build_bundle_content(self, final_files: List[Tuple[str, str]]) -> Tuple[str, List[str], List[str]]:
        """Concatène les fichiers résolus existants et signale ceux disparus du disque."""
        sections: List[str] = []
        valid_rels: List[str] = []
        missing_rels: List[str] = []
        for rel_p, abs_p in final_files:
            if not os.path.isfile(abs_p):
                missing_rels.append(rel_p)
                continue
            try:
                with open(abs_p, "r", encoding="utf-8", errors="replace") as f_in:
                    sections.append(f"--- {rel_p} ---\n{f_in.read().rstrip(chr(10))}\n")
                valid_rels.append(rel_p)
            except OSError:
                missing_rels.append(rel_p)
        return "\n".join(sections), valid_rels, missing_rels

    def _resolve_candidates_map(
        self, candidates: List[str], indexed: List[Tuple[str, str]], proj_prefix: str
    ) -> Tuple[List[Tuple[str, str]], List[str]]:
        """Apparie chaque candidat sur le projet actif puis en repli sur les projets frères."""
        sibling_indexed: Optional[List[Tuple[str, str]]] = None
        resolved_map: Dict[str, str] = {}
        missing: List[str] = []
        for cand in candidates:
            raw_str: str = str(cand)
            matches = self._match_single_candidate(raw_str, indexed, proj_prefix)
            if not matches:
                sibling_indexed = self._collect_sibling_files() if sibling_indexed is None else sibling_indexed
                matches = self._match_single_candidate(raw_str, sibling_indexed, "")
            if not matches:
                missing.append(raw_str)
            for rel_p, abs_p in matches:
                resolved_map[rel_p] = abs_p
        return list(resolved_map.items()), missing

    def resolve_and_bundle(self, candidates: List[str], include_tests: bool = False) -> Dict[str, Any]:
        """Résout les chemins demandés (avec repli inter-projets) et assemble leur contenu."""
        indexed: List[Tuple[str, str]] = self._collect_all_files()
        is_subproj: bool = self.project_real != self.workspace_real and self._is_within_roots(self.project_real, [self.workspace_real])
        proj_prefix: str = os.path.relpath(self.project_real, self.workspace_real).replace("\\", "/") if is_subproj else ""
        resolved_list, missing = self._resolve_candidates_map(candidates, indexed, proj_prefix)
        related_tests: List[Tuple[str, str]] = self._find_related_tests(resolved_list, indexed)
        final_files: List[Tuple[str, str]] = list(resolved_list) + (related_tests if include_tests else [])
        bundle_txt, valid_rels, missing_read = self._build_bundle_content(final_files)
        missing_set: Set[str] = set(missing_read)
        found_clean: List[str] = [r for r, _ in resolved_list if r not in missing_set]
        return {
            "ok": True,
            "found_paths": found_clean,
            "related_test_paths": [r for r, _ in related_tests if r not in missing_set],
            "missing_paths": missing + [r for r in missing_read if r not in missing],
            "suggested_project": self._detect_suggested_project([(r, a) for r, a in resolved_list if r not in missing_set], proj_prefix),
            "file_count": len(valid_rels),
            "content": bundle_txt,
        }

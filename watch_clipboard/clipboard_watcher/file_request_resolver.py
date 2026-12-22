# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Résolution sécurisée des fichiers cités et de leurs tests liés."""

import os
import threading
import time
from typing import Any, Callable, Dict, List, Optional, Set, Tuple
from clipboard_watcher.file_bundle_builder import (
    build_bundle_content,
    detect_suggested_project,
)
from clipboard_watcher.file_request_matcher import (
    TEST_FILE_RE,
    match_single_candidate,
    test_matches_stems,
)

IGNORED_DIRS: Set[str] = {
    ".git",
    ".venv",
    "venv",
    "env",
    "__pycache__",
    "node_modules",
    ".watch_clipboard",
    ".watch_clipboard_runtime",
    ".native_host",
    "htmlcov",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    "dist",
    "build",
    ".egg-info",
    "site-packages",
}


class RequestedFilesResolver:
    """Résout une liste de chemins relatifs et leurs tests liés."""

    CACHE_TTL_SEC: float = 5.0
    _CACHE_LOCK: threading.Lock = threading.Lock()
    _INDEX_CACHE: Dict[Tuple[str, str], Tuple[float, List[Tuple[str, str]]]] = {}

    def __init__(
        self,
        workspace_root: str,
        project_dir: str,
        is_within_roots_fn: Callable[[str, List[str]], bool],
    ) -> None:
        """Initialise les racines workspace et projet actif."""
        self.workspace_real: str = os.path.realpath(workspace_root)
        self.project_real: str = os.path.realpath(project_dir)
        self._is_within_roots = is_within_roots_fn

    @classmethod
    def invalidate_cache(cls) -> None:
        """Vide le cache d'indexation après modification disque."""
        with cls._CACHE_LOCK:
            cls._INDEX_CACHE.clear()

    def _walk_root(self, scan_root: str) -> List[Tuple[str, str]]:
        """Parcourt un dossier en ignorant les caches et venv."""
        if not os.path.isdir(scan_root):
            return []
        collected: List[Tuple[str, str]] = []
        for cur_root, dirs, files in os.walk(scan_root):
            dirs[:] = [
                d
                for d in sorted(dirs)
                if d not in IGNORED_DIRS and not d.endswith(".egg-info")
            ]
            for fname in sorted(files):
                abs_p: str = os.path.realpath(os.path.join(cur_root, fname))
                if not self._is_within_roots(abs_p, [self.workspace_real]):
                    continue
                rel_p: str = os.path.relpath(abs_p, self.workspace_real).replace(
                    "\\", "/"
                )
                collected.append((rel_p, abs_p))
        return collected

    def _get_cached_index(
        self,
        cache_key: Tuple[str, str],
        builder_fn: Callable[[], List[Tuple[str, str]]],
    ) -> List[Tuple[str, str]]:
        """Retourne l'index en cache (< 5 s) ou le recalcule."""
        now: float = time.monotonic()
        with self._CACHE_LOCK:
            cached = self._INDEX_CACHE.get(cache_key)
            if cached and (now - cached[0]) < self.CACHE_TTL_SEC:
                return list(cached[1])
        fresh: List[Tuple[str, str]] = builder_fn()
        with self._CACHE_LOCK:
            self._INDEX_CACHE[cache_key] = (time.monotonic(), list(fresh))
        return fresh

    def _collect_all_files(self) -> List[Tuple[str, str]]:
        """Indexe prioritairement le projet actif (avec cache 5 s)."""

        def _scan() -> List[Tuple[str, str]]:
            """Parcourt le projet actif ou le workspace complet."""
            in_ws: bool = (
                self.project_real != self.workspace_real
                and self._is_within_roots(self.project_real, [self.workspace_real])
            )
            if in_ws:
                proj_files = self._walk_root(self.project_real)
                if proj_files:
                    return proj_files
            return self._walk_root(self.workspace_real)

        return self._get_cached_index(("primary", self.project_real), _scan)

    def _collect_workspace_files(self) -> List[Tuple[str, str]]:
        """Indexe le workspace global avec cache partagé (5 s)."""
        return self._get_cached_index(
            ("workspace", self.workspace_real),
            lambda: self._walk_root(self.workspace_real),
        )

    def _ensure_resolved_roots_in_pool(
        self,
        resolved_files: List[Tuple[str, str]],
        pool: List[Tuple[str, str]],
    ) -> List[Tuple[str, str]]:
        """Garantit que les projets des fichiers résolus sont dans le pool."""
        indexed_tops: Set[str] = {
            rel_p.split("/")[0].lower() for rel_p, _ in pool if "/" in rel_p
        }
        missing_root: bool = False
        for rel_p, _ in resolved_files:
            top: str = rel_p.split("/")[0].lower() if "/" in rel_p else ""
            if top and top not in indexed_tops:
                missing_root = True
                break
        if not missing_root:
            return pool
        return self._collect_workspace_files()

    def _find_related_tests(
        self,
        resolved_files: List[Tuple[str, str]],
        pool: List[Tuple[str, str]],
    ) -> List[Tuple[str, str]]:
        """Détecte les fichiers de tests associés dans les projets résolus."""
        already_rel: Set[str] = {rel_p for rel_p, _ in resolved_files}
        stems: Set[str] = set()
        allowed_roots: Set[str] = set()
        for rel_p, _ in resolved_files:
            top: str = rel_p.split("/")[0].lower() if "/" in rel_p else ""
            if top:
                allowed_roots.add(top)
            base_name: str = os.path.basename(rel_p)
            stem: str = os.path.splitext(base_name)[0]
            is_test: bool = bool(TEST_FILE_RE.search(base_name))
            if not is_test and len(stem) >= 3 and stem != "__init__":
                stems.add(stem)
        if not stems:
            return []
        search_pool = self._ensure_resolved_roots_in_pool(resolved_files, pool)
        seen: Set[str] = set()
        matched: List[Tuple[str, str]] = []
        for rel_p, abs_p in search_pool:
            rel_top: str = rel_p.split("/")[0].lower() if "/" in rel_p else ""
            if allowed_roots and rel_top and rel_top not in allowed_roots:
                continue
            if (
                rel_p not in already_rel
                and rel_p not in seen
                and TEST_FILE_RE.search(os.path.basename(rel_p))
                and test_matches_stems(rel_p, abs_p, stems)
            ):
                seen.add(rel_p)
                matched.append((rel_p, abs_p))
        return matched

    def _resolve_candidates_map(
        self,
        candidates: List[str],
        indexed: List[Tuple[str, str]],
        proj_prefix: str,
    ) -> Tuple[List[Tuple[str, str]], List[str], List[Tuple[str, str]]]:
        """Apparie chaque candidat sur le projet puis le workspace."""
        ws_indexed: Optional[List[Tuple[str, str]]] = None
        resolved_map: Dict[str, str] = {}
        missing: List[str] = []
        for cand in candidates:
            raw_str: str = str(cand)
            matches = match_single_candidate(
                self.workspace_real,
                raw_str,
                indexed,
                proj_prefix,
                self._is_within_roots,
            )
            if not matches:
                if ws_indexed is None:
                    ws_indexed = self._collect_workspace_files()
                matches = match_single_candidate(
                    self.workspace_real,
                    raw_str,
                    ws_indexed,
                    "",
                    self._is_within_roots,
                )
            if not matches:
                missing.append(raw_str)
            for rel_p, abs_p in matches:
                resolved_map[rel_p] = abs_p
        full_pool: List[Tuple[str, str]] = (
            ws_indexed if ws_indexed is not None else indexed
        )
        return list(resolved_map.items()), missing, full_pool

    def _partition_resolved(
        self,
        resolved_list: List[Tuple[str, str]],
        related_tests: List[Tuple[str, str]],
        missing: List[str],
        missing_read: List[str],
    ) -> Tuple[List[str], List[Tuple[str, str]], List[str], List[str]]:
        """Sépare les fichiers lisibles, tests liés et absents."""
        miss_set: Set[str] = set(missing_read)
        found_clean = [r for r, _ in resolved_list if r not in miss_set]
        found_pairs = [p for p in resolved_list if p[0] not in miss_set]
        related_clean = [r for r, _ in related_tests if r not in miss_set]
        all_missing = list(missing) + [r for r in missing_read if r not in missing]
        return found_clean, found_pairs, related_clean, all_missing

    def resolve_and_bundle(
        self, candidates: List[str], include_tests: bool = False
    ) -> Dict[str, Any]:
        """Résout les chemins demandés et assemble leur contenu."""
        indexed: List[Tuple[str, str]] = self._collect_all_files()
        is_sub: bool = (
            self.project_real != self.workspace_real
            and self._is_within_roots(self.project_real, [self.workspace_real])
        )
        proj_prefix: str = (
            os.path.relpath(self.project_real, self.workspace_real).replace("\\", "/")
            if is_sub
            else ""
        )
        resolved_list, missing, full_pool = self._resolve_candidates_map(
            candidates, indexed, proj_prefix
        )
        related_tests = self._find_related_tests(resolved_list, full_pool)
        chosen = list(resolved_list) + (related_tests if include_tests else [])
        bundle_txt, valid_rels, missing_read = build_bundle_content(chosen)
        found_clean, found_pairs, related_clean, all_missing = self._partition_resolved(
            resolved_list, related_tests, missing, missing_read
        )
        return {
            "ok": True,
            "found_paths": found_clean,
            "related_test_paths": related_clean,
            "missing_paths": all_missing,
            "suggested_project": detect_suggested_project(
                found_pairs,
                proj_prefix,
                self.project_real,
                self.workspace_real,
            ),
            "file_count": len(valid_rels),
            "content": bundle_txt,
        }

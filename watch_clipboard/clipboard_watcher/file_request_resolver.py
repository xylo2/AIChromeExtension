# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Résolution sécurisée des fichiers cités par l'IA et de leurs tests associés.

"""Module file_request_resolver.py."""
import os
import re
from typing import Any, Callable, Dict, List, Set, Tuple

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
        if clean.startswith("./"):
            clean = clean[2:]
        if not clean:
            return []
        cross_direct: List[Tuple[str, str]] = self._resolve_workspace_direct(clean)
        if cross_direct:
            return cross_direct
        if ".." in clean.split("/"):
            return []
        direct_targets: Set[str] = {clean.lower()}
        if proj_prefix:
            direct_targets.add(f"{proj_prefix}/{clean}".lower())
        direct: List[Tuple[str, str]] = [
            item for item in indexed if item[0].lower() in direct_targets
        ]
        if direct:
            return direct
        suffix: str = f"/{clean.lower()}"
        by_suffix: List[Tuple[str, str]] = [
            item for item in indexed if item[0].lower().endswith(suffix)
        ]
        if by_suffix:
            return by_suffix
        if "/" not in clean:
            base_low: str = clean.lower()
            return [item for item in indexed if os.path.basename(item[0]).lower() == base_low]
        return []
    def _find_related_tests(
        self, resolved_files: List[Tuple[str, str]], indexed: List[Tuple[str, str]]
    ) -> List[Tuple[str, str]]:
        """Détecte les fichiers de tests associés par nommage ou import direct."""
        already_rel: Set[str] = {r for r, _ in resolved_files}
        stems: Set[str] = set()
        for rel_p, _ in resolved_files:
            bname: str = os.path.basename(rel_p)
            if TEST_FILE_RE.search(bname):
                continue
            stem: str = os.path.splitext(bname)[0]
            if len(stem) >= 3 and stem != "__init__":
                stems.add(stem)
        if not stems:
            return []
        search_pool: List[Tuple[str, str]] = list(indexed)
        seen_pool: Set[str] = {r for r, _ in search_pool}
        for rel_p, _abs_p in resolved_files:
            parts = rel_p.split("/")
            if len(parts) >= 2:
                extra_root = os.path.realpath(os.path.join(self.workspace_real, parts[0]))
                if extra_root != self.project_real and self._is_within_roots(extra_root, [self.workspace_real]):
                    for item in self._walk_root(extra_root):
                        if item[0] not in seen_pool:
                            seen_pool.add(item[0])
                            search_pool.append(item)
        related: List[Tuple[str, str]] = []
        for rel_p, abs_p in search_pool:
            if rel_p in already_rel or not TEST_FILE_RE.search(os.path.basename(rel_p)):
                continue
            if self._test_matches_stems(rel_p, abs_p, stems):
                related.append((rel_p, abs_p))
        return related

    def _test_matches_stems(self, rel_p: str, abs_p: str, stems: Set[str]) -> bool:
        """Vérifie si un fichier de tests cible un des modules résolus."""
        base_low: str = os.path.basename(rel_p).lower()
        for stem in stems:
            if stem.lower() in base_low:
                return True
        try:
            with open(abs_p, "r", encoding="utf-8", errors="replace") as f_in:
                head: str = f_in.read(4096)
        except OSError:
            return False
        for stem in stems:
            if re.search(rf"\b{re.escape(stem)}\b", head):
                return True
        return False
    def _build_bundle_content(self, final_files: List[Tuple[str, str]]) -> str:
        """Concatène les fichiers résolus au format d'export consolidé."""
        sections: List[str] = []
        for rel_p, abs_p in final_files:
            with open(abs_p, "r", encoding="utf-8", errors="replace") as f_in:
                body: str = f_in.read().rstrip("\n")
            sections.append(f"--- {rel_p} ---\n{body}\n")
        return "\n".join(sections)

    def resolve_and_bundle(
        self, candidates: List[str], include_tests: bool = False
    ) -> Dict[str, Any]:
        """Résout les chemins demandés et assemble leur contenu au format d'export."""
        indexed: List[Tuple[str, str]] = self._collect_all_files()
        proj_prefix: str = ""
        if self.project_real != self.workspace_real and self._is_within_roots(
            self.project_real, [self.workspace_real]
        ):
            proj_prefix = os.path.relpath(self.project_real, self.workspace_real).replace("\\", "/")
        resolved_map: Dict[str, str] = {}
        missing: List[str] = []
        for cand in candidates:
            matches = self._match_single_candidate(str(cand), indexed, proj_prefix)
            if not matches:
                missing.append(str(cand))
                continue
            for rel_p, abs_p in matches:
                resolved_map[rel_p] = abs_p
        resolved_list: List[Tuple[str, str]] = list(resolved_map.items())
        related_tests: List[Tuple[str, str]] = self._find_related_tests(resolved_list, indexed)
        final_files: List[Tuple[str, str]] = list(resolved_list)
        if include_tests:
            final_files.extend(related_tests)
        return {
            "ok": True,
            "found_paths": [r for r, _ in resolved_list],
            "related_test_paths": [r for r, _ in related_tests],
            "missing_paths": missing,
            "file_count": len(final_files),
            "content": self._build_bundle_content(final_files),
        }

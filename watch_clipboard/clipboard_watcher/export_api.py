# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Exécution et prévisualisation des exports via project_exporter."""

import importlib.util
import json
import logging
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from typing import Any, Callable, Dict, List, Optional, Tuple
from clipboard_watcher.export_scripts import PREVIEW_SCRIPT, RUN_SCRIPT
from clipboard_watcher.todo_api import discover_project_todo_files


class ProjectExportRunner:
    """Résout et exécute l'export du projet cible via project_exporter."""

    VALID_MODES: Tuple[str, ...] = ("full", "code", "tests", "skeleton")
    PREVIEW_SCRIPT: str = PREVIEW_SCRIPT
    RUN_SCRIPT: str = RUN_SCRIPT

    def __init__(self, target_dir: str, run_fn: Callable[..., Any] = subprocess.run) -> None:
        """Initialise l'exécuteur d'export pour le répertoire cible."""
        self.target_dir: str = target_dir
        self._run = run_fn

    def resolve_exporter_dir(self) -> Optional[str]:
        """Localise le dossier contenant project_exporter (dépôt frère, venv ou local)."""
        base_real: str = os.path.realpath(self.target_dir)
        parent_real: str = os.path.dirname(base_real)
        watcher_dir: str = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        watcher_parent: str = os.path.dirname(watcher_dir)
        ws_parent: str = os.path.dirname(watcher_parent)
        for root_cand in (base_real, parent_real, watcher_parent, ws_parent):
            if not root_cand:
                continue
            for rel_pkg in (os.path.join("ProjectExporter", "src"), "export"):
                cand: str = os.path.join(root_cand, rel_pkg)
                if os.path.isdir(os.path.join(cand, "project_exporter")):
                    return cand
        try:
            spec = importlib.util.find_spec("project_exporter")
            if spec and spec.submodule_search_locations:
                pkg_loc: str = next(iter(spec.submodule_search_locations))
                return os.path.dirname(os.path.realpath(pkg_loc))
        except Exception:
            pass
        return None

    def _resolve_config_file(self, exporter_root: str) -> str:
        """Résout config.ini à la racine de ProjectExporter ou dans exporter_root."""
        if os.path.basename(exporter_root).lower() == "src":
            repo_ini: str = os.path.join(os.path.dirname(exporter_root), "config.ini")
            if os.path.isfile(repo_ini):
                return repo_ini
        return os.path.join(exporter_root, "config.ini")
    def list_top_folders(self) -> List[str]:
        """Liste les sous-dossiers exportables selon config.ini et .gitignore."""
        base_path: Path = Path(os.path.realpath(self.target_dir))
        ignored = {
            ".git", ".venv", "venv", "env", "__pycache__", "node_modules",
            ".watch_clipboard", ".native_host", ".idea", ".vscode",
        }
        try:
            entries = sorted(
                d for d in base_path.iterdir()
                if d.is_dir() and d.name not in ignored and not d.name.endswith(".egg-info")
            )
        except OSError:
            return []
        exporter_root: Optional[str] = self.resolve_exporter_dir()
        if not exporter_root:
            return [d.name for d in entries]
        added: bool = exporter_root not in sys.path
        if added:
            sys.path.insert(0, exporter_root)
        try:
            from project_exporter.config import ExporterConfig
            from project_exporter.exporter import ProjectExporter
            logger = logging.getLogger("export")
            logger.addHandler(logging.NullHandler())
            cfg = ExporterConfig(Path(self._resolve_config_file(exporter_root)), logger)
            exp = ProjectExporter(base_path, cfg, base_path / "_prev.tmp", Path(sys.executable), logger)
            exp.gitignore_mgr.register_directory(base_path)
            return [d.name for d in entries if not exp.should_exclude_dir(d)]
        except Exception:
            return [d.name for d in entries]
        finally:
            if added and exporter_root in sys.path:
                sys.path.remove(exporter_root)

    def list_export_extras(self) -> List[Dict[str, Any]]:
        """Liste les fichiers TODO du projet actif et contrats d'interface frères."""
        base_real: str = os.path.realpath(self.target_dir)
        extras: List[Dict[str, Any]] = []
        todo_items = discover_project_todo_files(
            base_real,
            lambda cand, roots: os.path.commonpath([roots[0], cand]) == roots[0] and cand != roots[0],
        )
        if todo_items:
            lbl = "TODO.md" if len(todo_items) == 1 else f"TODO ({len(todo_items)} fichiers)"
            extras.append({"id": "TODO.md", "label": lbl, "kind": "todo", "default_checked": False})
        exporter_root: Optional[str] = self.resolve_exporter_dir()
        added: bool = bool(exporter_root) and exporter_root not in sys.path
        if added and exporter_root:
            sys.path.insert(0, exporter_root)
        try:
            from project_exporter.config import ExporterConfig
            from project_exporter.skeleton import find_sibling_interface_paths
            logger = logging.getLogger("export")
            logger.addHandler(logging.NullHandler())
            excluded = (
                ExporterConfig(Path(self._resolve_config_file(exporter_root)), logger).excluded_dirs
                if exporter_root else set()
            )
            for raw_id, md_path in find_sibling_interface_paths(Path(base_real), excluded):
                proj_name = md_path.parent.parent.name
                extras.append({"id": raw_id, "project": proj_name, "label": proj_name, "kind": "interface", "default_checked": True})
        except Exception:
            pass
        finally:
            if added and exporter_root and exporter_root in sys.path:
                sys.path.remove(exporter_root)
        return extras
    def _extract_explicit_subpath(self) -> str:
        """Retourne le sous-chemin relatif explicite (ex. 'tools/ChromeAI')."""
        raw_val: str = self.target_dir.strip().replace("\\", "/")
        if not raw_val or raw_val == "." or raw_val.startswith("/") or os.path.isabs(raw_val):
            return ""
        parts: List[str] = [p for p in raw_val.strip("/").split("/") if p and p != "."]
        return "/".join(parts) if len(parts) >= 2 and ".." not in parts else ""

    def compute_project_label(self, target_real: str, _exporter_root: str = "") -> str:
        """Calcule le nom court du projet utilisé pour nommer le fichier d'export."""
        return self._extract_explicit_subpath() or os.path.basename(target_real) or "project"

    def compute_path_prefix(self, target_real: str, exporter_root: str = "") -> str:
        """Retourne le préfixe projet (vide si l'on exporte la racine du workspace)."""
        explicit: str = self._extract_explicit_subpath()
        if explicit:
            return explicit
        if exporter_root:
            exp_parent: str = os.path.dirname(os.path.realpath(exporter_root))
            if os.path.basename(exporter_root).lower() == "src":
                exp_parent = os.path.dirname(exp_parent)
            if os.path.normcase(target_real) == os.path.normcase(exp_parent):
                return ""
        return os.path.basename(target_real)

    @staticmethod
    def estimate_tokens(text: str) -> int:
        """Estime le volume en tokens d'une chaîne (~4 caractères par token)."""
        return max(1, (len(text) + 3) // 4) if text else 0

    @classmethod
    def normalize_mode(cls, mode: str) -> str:
        """Valide et normalise le mode d'export demandé (full par défaut)."""
        clean: str = (mode or "full").strip().lower()
        return clean if clean in cls.VALID_MODES else "full"

    def preview_all_modes(self, subpaths: Optional[List[str]] = None, extras: Optional[List[str]] = None) -> Tuple[bool, Dict[str, Dict[str, int]], str]:
        """Calcule le nombre de fichiers et de tokens estimés pour chaque mode."""
        exporter_root: Optional[str] = self.resolve_exporter_dir()
        if not exporter_root:
            return False, {}, "Package project_exporter introuvable dans le workspace."
        clean_sub = [str(s).strip() for s in (subpaths or []) if str(s).strip()]
        clean_ext = [str(x).strip() for x in extras if str(x).strip()] if extras is not None else None
        target_real, cfg_file = os.path.realpath(self.target_dir), self._resolve_config_file(exporter_root)
        env = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8", "PYTHONPATH": exporter_root}
        try:
            proc = self._run([sys.executable, "-c", self.PREVIEW_SCRIPT, cfg_file, target_real, json.dumps(clean_sub), json.dumps(clean_ext)], cwd=target_real, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=20, check=False)
            if proc.returncode != 0:
                return False, {}, (proc.stderr or proc.stdout or "Erreur aperçu export").strip()
            raw_line: str = next((ln for ln in reversed((proc.stdout or "").splitlines()) if ln.strip()), "{}")
            parsed = json.loads(raw_line)
            return (True, parsed, "") if isinstance(parsed, dict) else (False, {}, "Réponse preview invalide.")
        except Exception as exc:
            return False, {}, str(exc)

    def run_export(self, mode: str = "full", subpaths: Optional[List[str]] = None, extras: Optional[List[str]] = None) -> Tuple[bool, str, str, int]:
        """Génère l'archive texte consolidée dans un répertoire temporaire."""
        exporter_root: Optional[str] = self.resolve_exporter_dir()
        if not exporter_root:
            return False, "", "Package project_exporter introuvable dans le workspace.", 0
        clean_mode = self.normalize_mode(mode)
        clean_sub = [str(s).strip() for s in (subpaths or []) if str(s).strip()]
        clean_ext = [str(x).strip() for x in extras if str(x).strip()] if extras is not None else None
        target_real = os.path.realpath(self.target_dir)
        lbl, pfx, cfg_file = self.compute_project_label(target_real, exporter_root), self.compute_path_prefix(target_real, exporter_root), self._resolve_config_file(exporter_root)
        with tempfile.TemporaryDirectory(prefix="watch_clip_export_") as tmp_dir:
            env = {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8", "PYTHONPATH": exporter_root}
            proc = self._run([sys.executable, "-c", self.RUN_SCRIPT, cfg_file, target_real, tmp_dir, lbl, pfx, clean_mode, json.dumps(clean_sub), json.dumps(clean_ext)], cwd=target_real, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60, check=False)
            if proc.returncode != 0:
                return False, "", (proc.stderr or proc.stdout or "Erreur export").strip(), 0
            fname_out, cnt_str = (proc.stdout or "").strip().splitlines()[-1].split("|", 1)
            out_path: str = os.path.join(tmp_dir, fname_out)
            if not os.path.isfile(out_path):
                return False, "", "Fichier d'export non généré.", 0
            with open(out_path, "r", encoding="utf-8", errors="replace") as f_out:
                return True, fname_out, f_out.read(), int(cnt_str)

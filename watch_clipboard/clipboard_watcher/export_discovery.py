# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Découverte de project_exporter, des dossiers et des extras d'export."""

import importlib.resources
import importlib.util
import logging
import os
from pathlib import Path
import sys
from typing import Any, Dict, List, Optional
from clipboard_watcher.todo_api import discover_project_todo_files


def _is_valid_exporter_root(candidate_root: str) -> bool:
    """Vérifie que candidate_root contient un package project_exporter complet."""
    pkg_dir: str = os.path.join(candidate_root, "project_exporter")
    return os.path.isfile(os.path.join(pkg_dir, "config.py")) and os.path.isfile(
        os.path.join(pkg_dir, "exporter.py")
    )


def resolve_exporter_dir(target_dir: str) -> Optional[str]:
    """Localise le dossier contenant project_exporter (dépôt frère, venv ou local)."""
    base_real: str = os.path.realpath(target_dir)
    parent_real: str = os.path.dirname(base_real)
    grandparent_real: str = os.path.dirname(parent_real)
    watcher_dir: str = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    watcher_parent: str = os.path.dirname(watcher_dir)
    ws_parent: str = os.path.dirname(watcher_parent)
    seen: set[str] = set()
    roots = (base_real, parent_real, grandparent_real, watcher_parent, ws_parent)
    for root_cand in roots:
        if not root_cand or root_cand in seen:
            continue
        seen.add(root_cand)
        for rel_pkg in (os.path.join("ProjectExporter", "src"), "export"):
            cand: str = os.path.realpath(os.path.join(root_cand, rel_pkg))
            if _is_valid_exporter_root(cand):
                return cand
    try:
        spec = importlib.util.find_spec("project_exporter")
        if spec and spec.submodule_search_locations:
            for pkg_loc in spec.submodule_search_locations:
                cand_root: str = os.path.dirname(os.path.realpath(pkg_loc))
                if _is_valid_exporter_root(cand_root):
                    return cand_root
    except Exception:
        pass
    return None


def resolve_config_file(exporter_root: str) -> str:
    """Résout config.ini à la racine de ProjectExporter ou dans le paquet."""
    candidates: List[str] = [os.path.join(exporter_root, "config.ini")]
    if os.path.basename(exporter_root).lower() == "src":
        candidates.insert(0, os.path.join(os.path.dirname(exporter_root), "config.ini"))
    candidates.append(os.path.join(exporter_root, "project_exporter", "config.ini"))
    for cand in candidates:
        if os.path.isfile(cand):
            return cand
    try:
        res_ini = importlib.resources.files("project_exporter").joinpath("config.ini")
        if res_ini.is_file():
            return str(res_ini)
    except Exception:
        pass
    return candidates[0]


def list_top_folders(target_dir: str, exporter_root: Optional[str]) -> List[str]:
    """Liste les sous-dossiers exportables selon config.ini et .gitignore."""
    base_path: Path = Path(os.path.realpath(target_dir))
    ignored = {
        ".git",
        ".venv",
        "venv",
        "env",
        "__pycache__",
        "node_modules",
        ".watch_clipboard",
        ".native_host",
        ".idea",
        ".vscode",
    }
    try:
        entries = sorted(
            d
            for d in base_path.iterdir()
            if d.is_dir() and d.name not in ignored and not d.name.endswith(".egg-info")
        )
    except OSError:
        return []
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
        cfg = ExporterConfig(Path(resolve_config_file(exporter_root)), logger)
        exp = ProjectExporter(
            base_path, cfg, base_path / "_prev.tmp", Path(sys.executable), logger
        )
        exp.gitignore_mgr.register_directory(base_path)
        return [d.name for d in entries if not exp.should_exclude_dir(d)]
    except Exception:
        return [d.name for d in entries]
    finally:
        if added and exporter_root in sys.path:
            sys.path.remove(exporter_root)


def _collect_sibling_interfaces(
    base_real: str, exporter_root: Optional[str]
) -> List[Dict[str, Any]]:
    """Collecte les contrats d'interface des projets frères."""
    items: List[Dict[str, Any]] = []
    added: bool = bool(exporter_root) and exporter_root not in sys.path
    if added and exporter_root:
        sys.path.insert(0, exporter_root)
    try:
        from project_exporter.config import ExporterConfig
        from project_exporter.skeleton import find_sibling_interface_paths

        logger = logging.getLogger("export")
        logger.addHandler(logging.NullHandler())
        excluded = (
            ExporterConfig(
                Path(resolve_config_file(exporter_root)), logger
            ).excluded_dirs
            if exporter_root
            else set()
        )
        for raw_id, md_path in find_sibling_interface_paths(Path(base_real), excluded):
            proj_name = md_path.parent.parent.name
            items.append(
                {
                    "id": raw_id,
                    "project": proj_name,
                    "label": proj_name,
                    "kind": "interface",
                    "default_checked": True,
                }
            )
    except Exception:
        pass
    finally:
        if added and exporter_root and exporter_root in sys.path:
            sys.path.remove(exporter_root)
    return items


def list_export_extras(
    target_dir: str, exporter_root: Optional[str]
) -> List[Dict[str, Any]]:
    """Liste les fichiers TODO du projet actif et contrats d'interface frères."""
    base_real: str = os.path.realpath(target_dir)
    extras: List[Dict[str, Any]] = []
    todo_items = discover_project_todo_files(
        base_real,
        lambda cand, roots: (
            os.path.commonpath([roots[0], cand]) == roots[0] and cand != roots[0]
        ),
    )
    if todo_items:
        lbl = (
            "TODO.md" if len(todo_items) == 1 else f"TODO ({len(todo_items)} fichiers)"
        )
        extras.append(
            {
                "id": "TODO.md",
                "label": lbl,
                "kind": "todo",
                "default_checked": False,
            }
        )
    extras.extend(_collect_sibling_interfaces(base_real, exporter_root))
    return extras

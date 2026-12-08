# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Exécution et prévisualisation des exports via project_exporter."""

import json
import os
import subprocess
import sys
import tempfile
import time
from typing import Any, Callable, Dict, List, Optional, Tuple
from clipboard_watcher.export_discovery import (
    list_export_extras,
    list_top_folders,
    resolve_config_file,
    resolve_exporter_dir,
)
from clipboard_watcher.export_scripts import PREVIEW_SCRIPT, RUN_SCRIPT


class ProjectExportRunner:
    """Résout et exécute l'export du projet cible via project_exporter."""

    VALID_MODES: Tuple[str, ...] = ("full", "code", "tests", "skeleton")
    PREVIEW_SCRIPT: str = PREVIEW_SCRIPT
    RUN_SCRIPT: str = RUN_SCRIPT
    PREVIEW_CACHE_TTL_SEC: float = 10.0
    _PREVIEW_CACHE: Dict[str, Tuple[float, Dict[str, Dict[str, int]]]] = {}

    def __init__(self, target_dir: str, run_fn: Callable[..., Any] = subprocess.run) -> None:
        """Initialise l'exécuteur d'export pour le répertoire cible."""
        self.target_dir: str = target_dir
        self._run = run_fn

    def resolve_exporter_dir(self) -> Optional[str]:
        """Localise le dossier contenant project_exporter."""
        return resolve_exporter_dir(self.target_dir)

    def _resolve_config_file(self, exporter_root: str) -> str:
        """Résout config.ini à la racine de ProjectExporter ou dans le paquet."""
        return resolve_config_file(exporter_root)

    def list_top_folders(self) -> List[str]:
        """Liste les sous-dossiers exportables selon config.ini et .gitignore."""
        return list_top_folders(self.target_dir, self.resolve_exporter_dir())

    def list_export_extras(self) -> List[Dict[str, Any]]:
        """Liste les fichiers TODO du projet actif et contrats d'interface frères."""
        return list_export_extras(self.target_dir, self.resolve_exporter_dir())
    def _extract_explicit_subpath(self) -> str:
        """Retourne le sous-chemin relatif explicite (ex. 'MonOutil/ChromeAI')."""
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
    def _build_subprocess_env(exporter_root: str) -> Dict[str, str]:
        """Construit l'environnement avec exporter_root en tête de PYTHONPATH."""
        existing_py: str = os.environ.get("PYTHONPATH", "").strip()
        py_path: str = f"{exporter_root}{os.pathsep}{existing_py}" if existing_py else exporter_root
        return {**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8", "PYTHONPATH": py_path}

    @staticmethod
    def _resolve_python_bin(target_real: str, exporter_root: str) -> str:
        """Résout l'exécutable Python d'un éventuel .venv local ou parent."""
        repo_dir: str = os.path.dirname(exporter_root) if os.path.basename(exporter_root).lower() == "src" else exporter_root
        for base in (target_real, os.path.dirname(target_real), repo_dir, os.path.dirname(repo_dir)):
            if not base:
                continue
            for vname in (".venv", "venv"):
                cand: str = os.path.join(base, vname, "Scripts" if os.name == "nt" else "bin", "python.exe" if os.name == "nt" else "python")
                if os.path.isfile(cand):
                    return cand
        return sys.executable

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
        cache_key: str = f"{target_real}|{json.dumps(clean_sub)}|{json.dumps(clean_ext)}"
        cached = self._PREVIEW_CACHE.get(cache_key)
        if cached and (time.monotonic() - cached[0]) < self.PREVIEW_CACHE_TTL_SEC:
            return True, dict(cached[1]), ""
        env, py_bin = self._build_subprocess_env(exporter_root), self._resolve_python_bin(target_real, exporter_root)
        try:
            proc = self._run([py_bin, "-c", self.PREVIEW_SCRIPT, cfg_file, target_real, json.dumps(clean_sub), json.dumps(clean_ext)], cwd=target_real, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=20, check=False)
            if proc.returncode != 0:
                return False, {}, (proc.stderr or proc.stdout or "Erreur aperçu export").strip()
            raw_line: str = next((ln for ln in reversed((proc.stdout or "").splitlines()) if ln.strip()), "{}")
            parsed = json.loads(raw_line)
            if not isinstance(parsed, dict):
                return False, {}, "Réponse preview invalide."
            self._PREVIEW_CACHE[cache_key] = (time.monotonic(), dict(parsed))
            return True, parsed, ""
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
        env, py_bin = self._build_subprocess_env(exporter_root), self._resolve_python_bin(target_real, exporter_root)
        try:
            with tempfile.TemporaryDirectory(prefix="watch_clip_export_") as tmp_dir:
                proc = self._run([py_bin, "-c", self.RUN_SCRIPT, cfg_file, target_real, tmp_dir, lbl, pfx, clean_mode, json.dumps(clean_sub), json.dumps(clean_ext)], cwd=target_real, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60, check=False)
                if proc.returncode != 0:
                    detail = "\n".join(p.strip() for p in (proc.stderr, proc.stdout) if p and p.strip())
                    return False, "", detail or f"Erreur export (code {proc.returncode}).", 0
                lines = [ln.strip() for ln in (proc.stdout or "").splitlines() if "|" in ln]
                if not lines:
                    raw_out = "\n".join(p.strip() for p in (proc.stdout, proc.stderr) if p and p.strip())
                    return False, "", f"Sortie export invalide : {raw_out or '(sortie vide)'}", 0
                fname_out, cnt_str = lines[-1].split("|", 1)
                out_path: str = os.path.join(tmp_dir, fname_out)
                if not os.path.isfile(out_path):
                    return False, "", f"Fichier d'export non généré ({fname_out}).", 0
                with open(out_path, "r", encoding="utf-8", errors="replace") as f_out:
                    return True, fname_out, f_out.read(), int(cnt_str)
        except subprocess.TimeoutExpired:
            return False, "", "Délai dépassé (60s) pendant la génération de l'export.", 0
        except Exception as exc:
            return False, "", str(exc), 0

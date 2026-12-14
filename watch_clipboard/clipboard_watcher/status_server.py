# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Serveur HTTP local multi-thread exposant statut, tests, export et Git.

"""Module status_server.py."""
import hmac
import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional, Tuple
from clipboard_watcher.export_api import ProjectExportRunner
from clipboard_watcher.file_reader_api import SavedFileReader
from clipboard_watcher.git_api import GitOperations
from clipboard_watcher.project_resolver import resolve_project_dir
from clipboard_watcher.status_server_http import StatusHttpMixin
from clipboard_watcher.test_runner_api import LiveTestManager


class _QuietThreadingHTTPServer(ThreadingHTTPServer):
    """Serveur HTTP multi-thread ignorant les coupures réseau client."""

    daemon_threads: bool = True
    allow_reuse_address: bool = True

    def handle_error(self, request: Any, client_address: Any) -> None:
        """Filtre les erreurs de déconnexion socket sans polluer stdout."""
        exc_val = next(iter(sys.exc_info()[1:2]), None)
        if isinstance(
            exc_val, (BrokenPipeError, ConnectionAbortedError, ConnectionResetError)
        ):
            return
        super().handle_error(request, client_address)


class _StatusRequestHandler(StatusHttpMixin, BaseHTTPRequestHandler):
    """Gestionnaire HTTP local pour statut, relecture, tests, export et Git."""

    target_dir: str = "."
    default_test_runner: str = "tools/run_tests_clip.py"
    api_token: str = ""
    allowed_origin: str = ""
    assembler_ref: Any = None
    _test_mgr: LiveTestManager = LiveTestManager()
    _test_lock: threading.Lock = _test_mgr._lock
    _live_test_state: Dict[str, Any] = _test_mgr._state

    def _is_authorized(self) -> bool:
        """Vérifie le jeton X-Watcher-Token en temps constant."""
        if not self.api_token:
            return True
        tok: str = self.headers.get("X-Watcher-Token", "")
        return hmac.compare_digest(tok, self.api_token)

    def _drain_unread_body(self, max_bytes: int = 65536) -> None:
        """Consomme le corps d'une requête POST non lue."""
        try:
            content_len: int = int(self.headers.get("Content-Length", "0") or "0")
            if 0 < content_len <= max_bytes:
                self.rfile.read(content_len)
        except Exception:
            pass
    def _read_json_body(self) -> Dict[str, Any]:
        """Lit et désérialise le corps JSON d'une requête POST."""
        try:
            content_len: int = int(self.headers.get("Content-Length", "0") or "0")
            if content_len > 0:
                parsed = json.loads(self.rfile.read(content_len).decode("utf-8"))
                if isinstance(parsed, dict):
                    return parsed
        except Exception:
            pass
        return {}

    def _is_within_allowed_roots(self, candidate: str, roots: List[str]) -> bool:
        """Vérifie qu'un chemin résolu reste à l'intérieur des racines."""
        cand_norm: str = os.path.normcase(os.path.realpath(candidate))
        for root in roots:
            root_norm: str = os.path.normcase(os.path.realpath(root))
            try:
                is_sub: bool = (
                    os.path.commonpath([root_norm, cand_norm]) == root_norm
                )
                if is_sub and cand_norm != root_norm:
                    return True
            except ValueError:
                continue
        return False

    def _resolve_project_dir(self, project: str = "") -> str:
        """Résout le répertoire du projet actif sous target_dir."""
        return resolve_project_dir(
            self.target_dir, project, self._is_within_allowed_roots
        )

    def _file_reader(self) -> SavedFileReader:
        """Instancie le lecteur de fichiers sauvegardés."""
        return SavedFileReader(
            self.target_dir, self.assembler_ref, self._is_within_allowed_roots
        )

    def _normalize_header_rel_path(self, raw_rel: str, base_real: str) -> str:
        """Normalise le chemin relatif extrait d'un en-tête FILE."""
        return self._file_reader().normalize_rel_path(raw_rel, base_real)

    def _read_saved_file_from_header(self, header: str) -> Tuple[bool, str, str]:
        """Relit le fichier ou fragment désigné par une balise FILE."""
        return self._file_reader().read_from_header(header)

    def _git_ops(self, project: str = "") -> GitOperations:
        """Instancie le contrôleur des opérations Git locales."""
        proj_dir: str = self._resolve_project_dir(project)
        override_fn = None if project else self._find_git_root
        return GitOperations(
            proj_dir, self._is_within_allowed_roots, override_fn, subprocess.run
        )

    def _find_git_root(self, project: str = "") -> Optional[str]:
        """Retourne la racine du dépôt Git associé au projet actif."""
        proj_dir: str = self._resolve_project_dir(project)
        ops = GitOperations(
            proj_dir, self._is_within_allowed_roots, None, subprocess.run
        )
        return ops.find_git_root()
    def _git_status_entries(
        self, project: str = ""
    ) -> Tuple[bool, List[Dict[str, str]], str]:
        """Récupère les entrées git status du projet actif."""
        return self._git_ops(project).status_entries()

    def _git_diff_selected(
        self, files: List[str], project: str = ""
    ) -> Tuple[bool, str, str]:
        """Construit le diff compact des fichiers sélectionnés."""
        return self._git_ops(project).diff_selected(files)

    def _git_repair_and_read(
        self, files: List[str], project: str = ""
    ) -> Tuple[bool, str, List[str], str]:
        """Répare les URLs sur les fichiers et retourne le bundle relu."""
        return self._git_ops(project).repair_files_and_read_bundle(files)

    @staticmethod
    def _format_git_push_error(raw_output: str) -> str:
        """Formate le message d'erreur retourné lors d'un échec push."""
        return GitOperations.format_push_error(raw_output)

    def _git_commit_and_push(
        self,
        action: str,
        message: str = "",
        files: Optional[List[str]] = None,
        remote: str = "origin",
        branch: str = "",
        project: str = "",
    ) -> Tuple[bool, str]:
        """Exécute un commit ou un push Git sur le dépôt du projet actif."""
        return self._git_ops(project).commit_and_push(
            action, message, files, remote, branch
        )

    def _exporter(self, project: str = "") -> ProjectExportRunner:
        """Instancie l'exécuteur d'export pour le projet actif."""
        return ProjectExportRunner(
            self._resolve_project_dir(project), subprocess.run
        )

    def _resolve_exporter_package_dir(self, project: str = "") -> Optional[str]:
        """Localise le dossier contenant le package project_exporter."""
        return self._exporter(project).resolve_exporter_dir()

    def _compute_export_project_label(
        self, target_real: str, exporter_root: str
    ) -> str:
        """Calcule le nom logique du projet utilisé pour l'export."""
        return self._exporter().compute_project_label(
            target_real, exporter_root
        )

    def _run_project_export(
        self,
        mode: str = "full",
        subpaths: Optional[List[str]] = None,
        project: str = "",
        extras: Optional[List[str]] = None,
    ) -> Tuple[bool, str, str, int]:
        """Exécute l'export consolidé du projet actif avec ses extras."""
        return self._exporter(project).run_export(
            mode=mode, subpaths=subpaths, extras=extras
        )
    def _resolve_test_runner_path(
        self, custom_path: str = "", project: str = ""
    ) -> Optional[str]:
        """Résout et valide le chemin sécurisé vers le lanceur de tests."""
        raw_custom: str = custom_path.strip()
        is_custom: bool = bool(raw_custom) and raw_custom != self.default_test_runner
        rel_path: str = (raw_custom or self.default_test_runner).replace("\\", "/")
        invalid: bool = (
            not rel_path
            or rel_path.startswith("/")
            or os.path.isabs(rel_path)
            or not rel_path.endswith(".py")
        )
        if invalid:
            return None
        base_real: str = self._resolve_project_dir(project)
        parent_real: str = os.path.dirname(base_real)
        extra_roots: List[str] = (
            [parent_real] if parent_real and parent_real != base_real else []
        )
        allowed_roots: List[str] = [base_real] + extra_roots
        direct_cand: str = os.path.realpath(os.path.join(base_real, rel_path))
        if not self._is_within_allowed_roots(direct_cand, allowed_roots):
            return None
        if os.path.isfile(direct_cand):
            return direct_cand
        if is_custom:
            if extra_roots:
                parent_cand: str = os.path.realpath(
                    os.path.join(parent_real, rel_path)
                )
                if self._is_within_allowed_roots(
                    parent_cand, allowed_roots
                ) and os.path.isfile(parent_cand):
                    return parent_cand
            return None
        dirs = [base_real, os.path.join(base_real, "watch_clipboard")] + extra_roots
        for search_dir in dirs:
            candidate: str = os.path.realpath(os.path.join(search_dir, rel_path))
            if self._is_within_allowed_roots(
                candidate, allowed_roots
            ) and os.path.isfile(candidate):
                return candidate
        return None


class StatusServer:
    """Serveur HTTP léger exécuté dans un thread démon."""

    def __init__(
        self,
        host: str = "127.0.0.1",
        port: int = 18765,
        target_dir: str = ".",
        test_runner_path: str = "tools/run_tests_clip.py",
        api_token: str = "",
        allowed_origin: str = "",
        assembler: Any = None,
    ) -> None:
        """Configure l'adresse d'écoute, le dossier cible et la sécurité."""
        self.host: str = host
        self.port: int = port
        self.target_dir: str = os.path.realpath(target_dir)
        self.test_runner_path: str = test_runner_path
        self.api_token: str = api_token
        self.allowed_origin: str = allowed_origin
        self.assembler: Any = assembler
        self._httpd: Optional[_QuietThreadingHTTPServer] = None
        self._thread: Optional[threading.Thread] = None

    def start(self) -> bool:
        """Démarre l'écoute HTTP dans un thread démon en arrière-plan."""
        attrs = {
            "target_dir": self.target_dir,
            "default_test_runner": self.test_runner_path,
            "api_token": self.api_token,
            "allowed_origin": self.allowed_origin,
            "assembler_ref": self.assembler,
        }
        handler_cls = type("_BoundStatusHandler", (_StatusRequestHandler,), attrs)
        try:
            self._httpd = _QuietThreadingHTTPServer(
                (self.host, self.port), handler_cls
            )
        except OSError as exc:
            print(
                f"[AVERTISSEMENT] Serveur de statut impossible sur "
                f"{self.host}:{self.port} ({exc})"
            )
            return False
        self._thread = threading.Thread(
            target=self._httpd.serve_forever, daemon=True
        )
        self._thread.start()
        print(f"API de statut active : http://{self.host}:{self.port}/status")
        return True

    def stop(self) -> None:
        """Arrête proprement le serveur HTTP et libère le socket d'écoute."""
        httpd = self._httpd
        self._httpd = None
        if httpd is not None:
            try:
                httpd.shutdown()
            except Exception:
                pass
            try:
                httpd.server_close()
            except Exception:
                pass
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=2.0)
            self._thread = None

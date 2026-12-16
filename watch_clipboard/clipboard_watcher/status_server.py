# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Serveur HTTP local multi-thread exposant statut, wakeup, tests, export et Git.

"""Module status_server.py."""
import hmac
import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional, Tuple
from clipboard_watcher.activity_log import GLOBAL_ACTIVITY_LOG
from clipboard_watcher.file_reader_api import SavedFileReader
from clipboard_watcher.project_resolver import resolve_project_dir
from clipboard_watcher.status_server_git import StatusGitExportMixin
from clipboard_watcher.status_server_http import StatusHttpMixin
from clipboard_watcher.status_server_paths import (
    is_within_allowed_roots,
    resolve_test_runner_path,
)
from clipboard_watcher.test_runner_api import LiveTestManager

MAX_HTTP_BODY_BYTES: int = 15 * 1024 * 1024
PORT_SCAN_SPAN: int = 6


class PayloadTooLargeError(ValueError):
    """Exception levée lorsqu'une requête HTTP dépasse MAX_HTTP_BODY_BYTES."""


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
class _StatusRequestHandler(
    StatusGitExportMixin, StatusHttpMixin, BaseHTTPRequestHandler
):
    """Gestionnaire HTTP local pour statut, wakeup, tests, export et Git."""

    target_dir: str = "."
    default_test_runner: str = "tools/run_tests_clip.py"
    api_token: str = ""
    allowed_origin: str = ""
    assembler_ref: Any = None
    server_port: int = 18765
    touch_activity_fn: Any = None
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
        """Consomme le corps d'une requête POST non lue par morceaux bornés."""
        try:
            remaining: int = min(
                int(self.headers.get("Content-Length", "0") or "0"),
                max_bytes,
            )
            while remaining > 0:
                chunk: bytes = self.rfile.read(min(remaining, 65536))
                if not chunk:
                    break
                remaining -= len(chunk)
        except Exception:
            pass

    def _read_json_body(self) -> Dict[str, Any]:
        """Lit le corps JSON POST ou lève PayloadTooLargeError au-delà de 15 Mo."""
        try:
            content_len: int = int(self.headers.get("Content-Length", "0") or "0")
        except (TypeError, ValueError):
            content_len = 0
        if content_len > MAX_HTTP_BODY_BYTES:
            self._drain_unread_body(max_bytes=content_len)
            size_mb: float = content_len / (1024 * 1024)
            err_msg: str = (
                f"Requête HTTP ignorée : taille excessive "
                f"({size_mb:.1f} Mo > 15 Mo)."
            )
            GLOBAL_ACTIVITY_LOG.record("ERR", err_msg)
            raise PayloadTooLargeError(err_msg)
        try:
            if content_len > 0:
                parsed = json.loads(self.rfile.read(content_len).decode("utf-8"))
                if isinstance(parsed, dict):
                    return parsed
        except Exception:
            pass
        return {}
    def _is_within_allowed_roots(self, candidate: str, roots: List[str]) -> bool:
        """Vérifie qu'un chemin résolu reste à l'intérieur des racines."""
        return is_within_allowed_roots(candidate, roots)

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

    def _resolve_exporter_package_dir(self, project: str = "") -> Optional[str]:
        """Localise le dossier contenant le package project_exporter."""
        return self._exporter(project).resolve_exporter_dir()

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
        return resolve_test_runner_path(
            self._resolve_project_dir(project),
            self.default_test_runner,
            custom_path,
            self._is_within_allowed_roots,
        )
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
        self.last_activity_at: float = time.monotonic()
        self._httpd: Optional[_QuietThreadingHTTPServer] = None
        self._thread: Optional[threading.Thread] = None

    def touch_activity(self) -> None:
        """Enregistre une activité HTTP récente pour repousser l'extinction."""
        self.last_activity_at = time.monotonic()

    def _bind_sequential_port(self, handler_cls: type) -> Optional[int]:
        """Tente d'ouvrir self.port puis port+1..port+5 si occupé."""
        last_exc: Optional[OSError] = None
        for offset in range(PORT_SCAN_SPAN):
            cand_port: int = self.port + offset
            handler_cls.server_port = cand_port  # type: ignore[attr-defined]
            try:
                self._httpd = _QuietThreadingHTTPServer(
                    (self.host, cand_port), handler_cls
                )
                self.port = cand_port
                return cand_port
            except OSError as exc:
                last_exc = exc
        print(
            f"[AVERTISSEMENT] Serveur de statut impossible sur "
            f"{self.host}:{self.port}..{self.port + PORT_SCAN_SPAN - 1} ({last_exc})"
        )
        return None

    def start(self) -> bool:
        """Démarre l'écoute HTTP dans un thread démon en arrière-plan."""
        attrs = {
            "target_dir": self.target_dir,
            "default_test_runner": self.test_runner_path,
            "api_token": self.api_token,
            "allowed_origin": self.allowed_origin,
            "assembler_ref": self.assembler,
            "server_port": self.port,
            "touch_activity_fn": self.touch_activity,
        }
        handler_cls = type("_BoundStatusHandler", (_StatusRequestHandler,), attrs)
        bound_port = self._bind_sequential_port(handler_cls)
        if bound_port is None:
            return False
        self.touch_activity()
        self._thread = threading.Thread(
            target=self._httpd.serve_forever, daemon=True  # type: ignore[union-attr]
        )
        self._thread.start()
        print(f"API de statut active : http://{self.host}:{bound_port}/status")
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

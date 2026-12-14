# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Méthodes bas niveau HTTP (CORS, réponses JSON et exécution des tests).

"""Module status_server_http.py."""
import json
import subprocess
from typing import Any, List, Optional, Tuple
from clipboard_watcher.http_routes import handle_get_request, handle_post_request
from clipboard_watcher.http_routes_tests import compute_tests_passed


class StatusHttpMixin:
    """Méthodes bas niveau HTTP (CORS, JSON, streaming tests en arrière-plan)."""

    def _send_cors_headers(self: Any) -> None:
        """Écrit les en-têtes CORS et Private Network Access sur la réponse."""
        origin: str = self.headers.get("Origin", "")
        default_cors: str = (
            origin if origin.startswith("chrome-extension://") else "null"
        )
        cors_val: str = self.allowed_origin or default_cors
        self.send_header("Access-Control-Allow-Origin", cors_val)
        self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header(
            "Access-Control-Allow-Headers", "Content-Type, X-Watcher-Token"
        )
        self.send_header("Access-Control-Allow-Private-Network", "true")

    def _send_json(self: Any, status_code: int, data: dict) -> None:
        """Sérialise data en JSON UTF-8 et l'envoie avec status_code."""
        payload: bytes = json.dumps(data, ensure_ascii=False).encode("utf-8")
        try:
            self.send_response(status_code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(payload)
        except (
            BrokenPipeError,
            ConnectionAbortedError,
            ConnectionResetError,
            OSError,
        ):
            return

    def do_OPTIONS(self: Any) -> None:
        """Répond aux requêtes de pré-vérification CORS (HTTP OPTIONS)."""
        try:
            self.send_response(204)
            self._send_cors_headers()
            self.end_headers()
        except (
            BrokenPipeError,
            ConnectionAbortedError,
            ConnectionResetError,
            OSError,
        ):
            return

    def do_GET(self: Any) -> None:
        """Délègue le routage des requêtes HTTP GET."""
        handle_get_request(self)

    def do_POST(self: Any) -> None:
        """Délègue le routage des requêtes HTTP POST."""
        handle_post_request(self)
    def _execute_tests_streaming(
        self: Any,
        test_script: str,
        failed_tests: Optional[List[str]] = None,
        extra_args: Optional[List[str]] = None,
        project: str = "",
    ) -> Tuple[int, str, str]:
        """Lance l'exécution en streaming d'un script de tests."""
        run_dir: str = self._resolve_project_dir(project)
        return self._test_mgr.execute_streaming(
            test_script,
            run_dir,
            failed_tests=failed_tests,
            extra_args=extra_args,
            project=project,
        )

    def _run_tests_background(
        self: Any,
        test_script: str,
        failed_tests: Optional[List[str]] = None,
        extra_args: Optional[List[str]] = None,
        project: str = "",
    ) -> None:
        """Exécute les tests en thread dédié et met à jour l'état partagé."""
        st = self._test_mgr._state_for(project)
        try:
            rc, clean_out, uncovered_out = self._execute_tests_streaming(
                test_script,
                failed_tests=failed_tests,
                extra_args=extra_args,
                project=project,
            )
            with self._test_lock:
                was_stopped: bool = bool(st.get("stopped"))
                raw_out: str = str(st.get("raw_output", "") or clean_out)
            if was_stopped:
                with self._test_lock:
                    st.update(
                        {
                            "running": False,
                            "passed": False,
                            "output": clean_out,
                            "raw_output": raw_out,
                            "uncovered": "",
                            "error": "",
                        }
                    )
                return
            passed: bool = compute_tests_passed(rc, clean_out, test_script)
            with self._test_lock:
                st.update(
                    {
                        "running": False,
                        "passed": passed,
                        "output": clean_out,
                        "raw_output": raw_out,
                        "uncovered": uncovered_out if passed else "",
                        "error": "",
                    }
                )
        except subprocess.TimeoutExpired:
            with self._test_lock:
                st.update(
                    {
                        "running": False,
                        "passed": False,
                        "error": "Délai dépassé (180s) pendant les tests.",
                    }
                )
        except Exception as exc:
            with self._test_lock:
                was_stopped_exc: bool = bool(st.get("stopped"))
                st.update(
                    {
                        "running": False,
                        "passed": False,
                        "error": "" if was_stopped_exc else str(exc),
                    }
                )

    def log_message(self: Any, format: str, *args: object) -> None:
        """Désactive la journalisation HTTP standard sur stderr."""
        return

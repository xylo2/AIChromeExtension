# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour repair_files_and_read_bundle et le nettoyage silencieux dans /git-diff."""

import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from clipboard_watcher.git_api import GitOperations
from clipboard_watcher.status_server import _StatusRequestHandler


class _DiffRepairHandler(_StatusRequestHandler):
    """Gestionnaire HTTP minimal en mémoire pour tester POST /git-diff avec nettoyage."""

    def __init__(self, target_dir: str, body: bytes) -> None:
        """Initialise la requête POST sur /git-diff."""
        self.target_dir = target_dir
        self.assembler_ref = None
        self.api_token = ""
        self.allowed_origin = ""
        self.path = "/git-diff"
        self.headers = {"Content-Length": str(len(body))}
        self.rfile = io.BytesIO(body)
        self.wfile = io.BytesIO()
        self.status_code = 0

    def send_response(self, code: int, message: str | None = None) -> None:
        """Capture le code HTTP."""
        self.status_code = code

    def send_header(self, keyword: str, value: str) -> None:
        """Ignore les en-têtes HTTP."""

    def end_headers(self) -> None:
        """Ignore la fin des en-têtes."""

    def json_body(self) -> dict:
        """Décode le corps JSON retourné."""
        return json.loads(self.wfile.getvalue().decode("utf-8"))


class TestGitRepairAndRead(unittest.TestCase):
    """Vérifie le nettoyage pré-commit ciblé et son exécution silencieuse dans /git-diff."""

    def test_repair_files_and_read_bundle_normalizes_and_blocks_traversal(self) -> None:
        """Nettoie les fins de ligne/espaces des fichiers valides et rejette les chemins hors racine."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            doc_path = Path(tmp_dir) / "docs" / "GUIDE.md"
            doc_path.parent.mkdir(parents=True)
            doc_path.write_bytes(b"# Titre   \r\nLigne 2\t\r\n")
            is_within = lambda cand, roots: any(
                os.path.commonpath([os.path.realpath(r), os.path.realpath(cand)])
                == os.path.realpath(r)
                and os.path.realpath(cand) != os.path.realpath(r)
                for r in roots
            )
            ops = GitOperations(
                tmp_dir, is_within, find_git_root_fn=lambda: os.path.realpath(tmp_dir)
            )
            ok, bundle, read_paths, err = ops.repair_files_and_read_bundle(
                ["docs/GUIDE.md", "../secret.txt"]
            )
            self.assertTrue(ok)
            self.assertEqual(err, "")
            self.assertEqual(read_paths, ["docs/GUIDE.md"])
            self.assertIn("--- docs/GUIDE.md ---", bundle)
            self.assertEqual(doc_path.read_bytes(), b"# Titre\nLigne 2\n")

    def test_post_git_diff_repairs_selected_files_silently_before_diff(self) -> None:
        """Exécute la réparation d'URLs et fins de ligne silencieusement lors d'un POST /git-diff."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            todo_path = Path(tmp_dir) / "TODO.md"
            todo_path.write_bytes(b"- [x] Fait   \r\n")
            handler = _DiffRepairHandler(tmp_dir, b'{"files": ["TODO.md"]}')
            handler.do_POST()
            payload = handler.json_body()
            self.assertEqual(handler.status_code, 400)
            self.assertIn("Aucun dépôt Git", payload["error"])
            self.assertEqual(todo_path.read_bytes(), b"- [x] Fait\n")

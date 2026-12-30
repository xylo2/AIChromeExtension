# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires sur le rejet des chemins hors workspace, les en-têtes cassés et la purge du cache."""

import json
import os
import tempfile
import unittest
import urllib.request

from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.status_server import StatusServer


class WorkspaceRootGuardTests(unittest.TestCase):
    """Vérifie le rejet des répertoires racines inconnus, des en-têtes cassés et la purge du cache."""

    def test_rejects_unknown_root_and_does_not_create_subproject_folder(self) -> None:
        """Un chemin débutant par un dossier absent du workspace est bloqué même avec active_project."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            os.makedirs(os.path.join(tmp_dir, "ProjetA"), exist_ok=True)
            os.makedirs(os.path.join(tmp_dir, "tools"), exist_ok=True)
            asm = FileAssembler(
                base_dir=tmp_dir, config=WatcherConfig(config_path="absent.ini")
            )
            asm.set_active_project("ProjetA")

            raw_clip = (
                "=== FILE: Inconnu/src/app.py ===\nprint('hello')\n=== END_FILE ===\n"
            )
            written: int = asm.process_text(raw_clip)

            self.assertEqual(written, 0)
            self.assertFalse(os.path.exists(os.path.join(tmp_dir, "Inconnu")))
            self.assertFalse(
                os.path.exists(os.path.join(tmp_dir, "ProjetA", "Inconnu"))
            )
            self.assertIsNotNone(asm.last_path_error)
            assert asm.last_path_error is not None
            self.assertEqual(asm.last_path_error["headers"], ["Inconnu/src/app.py"])
            self.assertEqual(
                asm.last_path_error["allowed_projects"], ["ProjetA", "tools"]
            )

    def test_rejects_orphan_file_without_root_project_folder(self) -> None:
        """Un fichier sans dossier projet racine (ex. foo.py) est rejeté."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            os.makedirs(os.path.join(tmp_dir, "ProjetA"), exist_ok=True)
            asm = FileAssembler(
                base_dir=tmp_dir, config=WatcherConfig(config_path="absent.ini")
            )
            asm.set_active_project("ProjetA")

            written: int = asm.process_text(
                "=== FILE: orphan.py ===\nx = 1\n=== END_FILE ===\n"
            )

            self.assertEqual(written, 0)
            self.assertFalse(os.path.exists(os.path.join(tmp_dir, "orphan.py")))
            self.assertFalse(
                os.path.exists(os.path.join(tmp_dir, "ProjetA", "orphan.py"))
            )
            self.assertIsNotNone(asm.last_path_error)

    def test_purges_all_cached_parts_on_syntax_error(self) -> None:
        """Une erreur de syntaxe après assemblage purge .part1, .part2 et .meta du fichier."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            os.makedirs(os.path.join(tmp_dir, "ProjetA"), exist_ok=True)
            asm = FileAssembler(
                base_dir=tmp_dir, config=WatcherConfig(config_path="absent.ini")
            )

            raw_parts = (
                "=== FILE_PART: ProjetA/broken.py | 1/2 ===\n"
                "def broken_fn(:\n"
                "=== END_FILE ===\n"
                "=== FILE_PART: ProjetA/broken.py | 2/2 ===\n"
                "    return 42\n"
                "=== END_FILE ===\n"
            )
            written: int = asm.process_text(raw_parts)

            self.assertEqual(written, 2)
            self.assertIsNotNone(asm.last_syntax_error)
            cache_base: str = os.path.join(
                tmp_dir, ".watch_clipboard", "ProjetA", "broken.py"
            )
            self.assertFalse(os.path.exists(f"{cache_base}.part1"))
            self.assertFalse(os.path.exists(f"{cache_base}.part2"))
            self.assertFalse(os.path.exists(f"{cache_base}.meta"))

    def test_status_and_last_path_and_header_error_endpoints(self) -> None:
        """/status signale has_path_error/has_header_error et expose /last-header-error."""
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with tempfile.TemporaryDirectory() as tmp_dir:
            os.makedirs(os.path.join(tmp_dir, "MonProjet"), exist_ok=True)
            asm = FileAssembler(
                base_dir=tmp_dir, config=WatcherConfig(config_path="absent.ini")
            )
            asm.process_text(
                "=== FILE: MauvaisDossier/main.py ===\npass\n=== END_FILE ===\n"
            )

            srv = StatusServer(
                host="127.0.0.1", port=0, target_dir=tmp_dir, assembler=asm
            )
            self.assertTrue(srv.start())
            assert srv._httpd is not None
            port: int = srv._httpd.server_address[1]
            try:
                req_st = urllib.request.Request(
                    f"http://127.0.0.1:{port}/status", headers={"Connection": "close"}
                )
                with opener.open(req_st, timeout=3) as r_st:
                    st_data = json.loads(r_st.read().decode("utf-8"))
                self.assertTrue(st_data["has_path_error"])
                self.assertFalse(st_data["has_header_error"])

                req_err = urllib.request.Request(
                    f"http://127.0.0.1:{port}/last-path-error",
                    headers={"Connection": "close"},
                )
                with opener.open(req_err, timeout=3) as r_err:
                    err_data = json.loads(r_err.read().decode("utf-8"))
                self.assertTrue(err_data["ok"])
                self.assertEqual(
                    err_data["path_error"]["allowed_projects"], ["MonProjet"]
                )

                bad_raw = "=== FILE_PART: MonProjet/app.py\npass\n=== END_FILE ===\n"
                self.assertTrue(asm.has_file_tags(bad_raw))
                self.assertEqual(asm.process_text(bad_raw), 0)
                self.assertIsNotNone(asm.last_event)
                assert asm.last_event is not None
                self.assertTrue(asm.last_event.startswith("[ENTÊTE CASSÉ]"))

                req_hdr = urllib.request.Request(
                    f"http://127.0.0.1:{port}/last-header-error",
                    headers={"Connection": "close"},
                )
                with opener.open(req_hdr, timeout=3) as r_hdr:
                    hdr_data = json.loads(r_hdr.read().decode("utf-8"))
                self.assertTrue(hdr_data["ok"])
                self.assertEqual(
                    hdr_data["header_error"]["headers"],
                    ["=== FILE_PART: MonProjet/app.py"],
                )
            finally:
                srv.stop()


if __name__ == "__main__":
    unittest.main()

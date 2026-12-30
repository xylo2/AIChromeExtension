# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests complémentaires pour watch_clipboard, StatusServer, NativeHost et FileAssembler."""

import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch
import urllib.error
import urllib.request

from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.native_host import NativeMessagingHost
from clipboard_watcher.status_server import StatusServer
from clipboard_watcher.watcher import ClipboardWatcher
from install_native_host import NativeHostInstaller
import watch_clipboard as wc_main


class TestCoverageBoost(unittest.TestCase):
    """Couvre les branches secondaires de watch_clipboard et StatusServer."""

    def test_application_runner_and_main(self) -> None:
        """Vérifie le démarrage et l'arrêt d'ApplicationRunner et main."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            calls: list[str] = []
            with (
                patch.object(
                    ClipboardWatcher, "start", side_effect=lambda: calls.append("watch")
                ),
                patch.object(
                    StatusServer,
                    "start",
                    side_effect=lambda: calls.append("srv_start") or True,
                ),
                patch.object(
                    StatusServer, "stop", side_effect=lambda: calls.append("srv_stop")
                ),
            ):
                app = wc_main.ApplicationRunner(
                    target_dir=tmp_dir, config_file="missing.ini"
                )
                app.run()
            self.assertEqual(calls[0], "srv_start")
            self.assertEqual(calls[1], "watch")
            self.assertEqual(calls[2], "srv_stop")

            with (
                patch.object(sys, "argv", ["watch_clipboard.py", tmp_dir]),
                patch.object(
                    wc_main.ApplicationRunner,
                    "run",
                    side_effect=lambda: calls.append("main_run"),
                ),
            ):
                wc_main.main()
            self.assertEqual(calls[-1], "main_run")
            self.assertEqual(len(calls), 4)

    def test_native_host_installer_wrapper_manifest_and_cli(self) -> None:
        """Vérifie la génération du wrapper et du manifeste Native Messaging."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            inst = NativeHostInstaller(extension_id="abcdefghijklmnopabcdefghijklmnop")
            inst.project_dir = Path(tmp_dir)
            inst.native_dir = Path(tmp_dir) / ".native_host"
            inst.host_script = Path(tmp_dir) / "host.py"
            inst.host_script.write_text("# stub\n", encoding="utf-8")

            wrapper = inst._create_wrapper()
            self.assertTrue(wrapper.is_file())
            manifest = inst._write_manifest(wrapper)
            self.assertIn(
                "abcdefghijklmnopabcdefghijklmnop", manifest.read_text(encoding="utf-8")
            )

            with patch("pathlib.Path.home", return_value=Path(tmp_dir) / "home"):
                (Path(tmp_dir) / "home" / ".config" / "google-chrome").mkdir(
                    parents=True
                )
                inst._install_unix(manifest, "Linux")
                self.assertTrue(
                    (
                        Path(tmp_dir)
                        / "home"
                        / ".config"
                        / "google-chrome"
                        / "NativeMessagingHosts"
                        / f"{inst.HOST_NAME}.json"
                    ).is_file()
                )

            with (
                patch.object(sys, "argv", ["install_native_host.py"]),
                self.assertRaises(SystemExit),
            ):
                import install_native_host

                install_native_host.main()

    def test_native_messaging_host_actions(self) -> None:
        """Vérifie ping, unknown et start dans NativeMessagingHost."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            script_p = os.path.join(tmp_dir, "watch_clipboard.py")
            with open(script_p, "w", encoding="utf-8") as f_s:
                f_s.write("# stub\n")
            host = NativeMessagingHost(script_path=script_p)
            host._stop_existing_instance = lambda _port=18765: None  # type: ignore[method-assign]
            sent: list[dict] = []
            host.send_message = sent.append  # type: ignore[method-assign]

            host.read_message = lambda: {"action": "ping"}  # type: ignore[method-assign]
            host.run_once()
            self.assertEqual(sent[-1]["service"], "watch_clipboard_host")

            host.read_message = lambda: {"action": "unknown"}  # type: ignore[method-assign]
            host.run_once()
            self.assertFalse(sent[-1]["ok"])

            host.read_message = lambda: {
                "action": "start",
                "target_dir": tmp_dir,
                "api_token": "tok",
            }  # type: ignore[method-assign]
            with patch("subprocess.Popen", return_value=type("P", (), {"pid": 4321})()):
                host.run_once()
            self.assertEqual(sent[-1]["pid"], 4321)
            self.assertEqual(len(sent), 3)

    def test_watcher_loop_and_status_server_404(self) -> None:
        """Vérifie la boucle ClipboardWatcher et la réponse 404 de StatusServer."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="missing.ini")
            cfg.poll_interval = 0.001
            asm = FileAssembler(base_dir=tmp_dir, config=cfg)
            self.assertTrue(asm.has_file_tags("=== FILE: a.py ==="))
            self.assertEqual(asm.process_text("sans balise"), 0)
            asm.process_text("=== FILE_PART: seq.py | 1 ===\na = 1\n")
            asm.process_text("=== FILE_PART: seq.py | 2 ===\nb = 2\n")
            self.assertTrue(os.path.isfile(os.path.join(tmp_dir, "seq.py")))

            watcher = ClipboardWatcher(base_dir=tmp_dir, assembler=asm, config=cfg)
            mock_root = MagicMock()
            mock_root.clipboard_get.side_effect = [
                "=== FILE: startup.py ===\nx = 1",
                "=== FILE: loop.py ===\ny = 2",
                KeyboardInterrupt(),
            ]
            with (
                patch("tkinter.Tk", return_value=mock_root),
                patch.object(watcher, "_clear_clipboard_once"),
                patch.object(watcher, "_get_win32_sequence_number", return_value=None),
            ):
                watcher.start()
            self.assertTrue(os.path.isfile(os.path.join(tmp_dir, "loop.py")))

            srv = StatusServer(host="127.0.0.1", port=0, target_dir=tmp_dir)
            self.assertTrue(srv.start())
            assert srv._httpd is not None
            _, port = srv._httpd.server_address
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            try:
                with self.assertRaises(urllib.error.HTTPError) as ctx:
                    opener.open(f"http://127.0.0.1:{port}/unknown-route", timeout=2.0)
                self.assertEqual(ctx.exception.code, 404)
            finally:
                srv.stop()

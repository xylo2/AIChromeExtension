# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A

import io
import json
import os
import shutil
import tempfile
import unittest
from clipboard_watcher.assembler import FileAssembler, UnsafePathError
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.status_server import _StatusRequestHandler
from clipboard_watcher.watcher import ClipboardWatcher


class TestFileAssembler(unittest.TestCase):
    """Tests unitaires de FileAssembler : sécurité, assemblage et historique dédupliqué."""

    def setUp(self) -> None:
        self.test_dir: tempfile.TemporaryDirectory[str] = tempfile.TemporaryDirectory()
        self.base_dir: str = self.test_dir.name
        self.config: WatcherConfig = WatcherConfig(
            config_path="non_existent_config.ini"
        )
        self.assembler: FileAssembler = FileAssembler(
            base_dir=self.base_dir, config=self.config
        )

    def tearDown(self) -> None:
        self.test_dir.cleanup()

    def test_single_file_creation_and_end_file_stripping(self) -> None:
        payload: str = "  \u00a0=== FILE: src/hello.py ===\nprint('Bonjour')\n=== END_FILE ===\nNote ignorée\n"
        self.assertEqual(self.assembler.process_text(payload), 1)
        self.assertEqual(self.assembler.last_event, "[OK] src/hello.py")
        self.assertRegex(
            self.assembler.event_timestamps.get("src/hello.py", ""),
            r"^\d{2}:\d{2}:\d{2}$",
        )
        with open(
            os.path.join(self.base_dir, "src", "hello.py"), "r", encoding="utf-8"
        ) as f:
            self.assertEqual(f.read(), "print('Bonjour')\n")

    def test_merged_blocks_in_single_payload_split_cleanly(self) -> None:
        payload: str = (
            "// === FILE_PART: app/merged.js | 1/2 ===\n"
            "function run() {\n"
            "// === END_FILE ===\n"
            "// === FILE_PART: app/merged.js | 2/2 ===\n"
            "  return 42;\n"
            "}\n"
            "// === END_FILE ===\n"
        )
        self.assertEqual(self.assembler.process_text(payload), 2)
        self.assertEqual(
            self.assembler.last_event,
            "[COMPLET] app/merged.js (partie 2/2 reçue -> 2/2)",
        )
        with open(
            os.path.join(self.base_dir, "app", "merged.js"), "r", encoding="utf-8"
        ) as f_js:
            self.assertEqual(f_js.read(), "function run() {\n  return 42;\n}\n")

    def test_strip_redundant_base_prefix_even_if_duplicate_dir_exists(self) -> None:
        tools_base: str = os.path.join(self.base_dir, "tools")
        os.makedirs(os.path.join(tools_base, "tools"), exist_ok=True)
        asm = FileAssembler(base_dir=tools_base, config=self.config)
        asm.process_text("=== FILE: tools/ChromeAI/demo.js ===\nconst x = 1;\n")
        self.assertTrue(os.path.exists(os.path.join(tools_base, "ChromeAI", "demo.js")))
        self.assertFalse(
            os.path.exists(os.path.join(tools_base, "tools", "ChromeAI", "demo.js"))
        )

    def test_partial_assembly_and_excess_cleanup(self) -> None:
        for i in range(1, 5):
            self.assembler.process_text(
                f"=== FILE_PART: app/mod.py | {i}/4 ===\nline_{i} = {i}\n"
            )
        self.assembler.process_text(
            "=== FILE_PART: app/mod.py | 1/2 ===\ndef a(): return 1\n"
        )
        self.assembler.process_text(
            "=== FILE_PART: app/mod.py | 2/2 ===\ndef b(): return 42\n"
        )
        part3_cache: str = os.path.join(
            self.base_dir, ".watch_clipboard", "app", "mod.py.part3"
        )
        self.assertFalse(os.path.exists(part3_cache))
        with open(
            os.path.join(self.base_dir, "app", "mod.py"), "r", encoding="utf-8"
        ) as f:
            content: str = f.read()
        self.assertIn("return 1", content)
        self.assertIn("return 42", content)

    def test_safe_join_and_part_bounds_validation(self) -> None:
        with self.assertRaises(UnsafePathError):
            self.assembler.resolve_target_path("/etc/passwd")
        with self.assertRaises(UnsafePathError):
            self.assembler.resolve_target_path("../../outside.py")
        self.assertEqual(
            self.assembler.process_text("=== FILE_PART: app/x.py | 0/2 ===\nx = 1\n"), 0
        )
        assert self.assembler.last_event is not None
        self.assertTrue(self.assembler.last_event.startswith("[BLOQUÉ]"))

    def test_reset_and_ignore_event_entries_purge_cache(self) -> None:
        self.assembler.process_text("=== FILE_PART: app/wip.py | 1/2 ===\nx = 1\n")
        part1_cache: str = os.path.join(
            self.base_dir, ".watch_clipboard", "app", "wip.py.part1"
        )
        self.assertTrue(os.path.exists(part1_cache))
        self.assembler.reset_event_entry("app/wip.py")
        self.assertFalse(os.path.exists(part1_cache))
        self.assertEqual(self.assembler.recent_events, [])
        self.assertIsNone(self.assembler.last_event)

        self.assembler.process_text("=== FILE: fake/not_a_file.txt ===\nhello\n")
        self.assertEqual(len(self.assembler.recent_events), 1)
        self.assembler.ignore_event_entry("fake/not_a_file.txt")
        self.assertEqual(self.assembler.recent_events, [])
        self.assertEqual(
            self.assembler.process_text("=== FILE: fake/not_a_file.txt ===\nagain\n"), 0
        )

    def test_history_deduplicates_per_file_and_caps_ten_distinct_files(self) -> None:
        self.assembler.process_text("=== FILE_PART: multi.py | 1/2 ===\nx = 1\n")
        self.assembler.process_text("=== FILE_PART: multi.py | 2/2 ===\ny = 2\n")
        self.assertEqual(
            self.assembler.recent_events,
            ["[COMPLET] multi.py (partie 2/2 reçue -> 2/2)"],
        )

        for idx in range(12):
            self.assembler.process_text(f"=== FILE: hist_{idx}.py ===\nv = {idx}\n")
        self.assertEqual(len(self.assembler.recent_events), 10)
        self.assertEqual(self.assembler.recent_events[0], "[OK] hist_2.py")
        self.assertEqual(self.assembler.recent_events[-1], "[OK] hist_11.py")

        self.assembler.process_text("=== FILE: hist_5.py ===\nv = 500\n")
        self.assertEqual(len(self.assembler.recent_events), 10)
        self.assertEqual(self.assembler.recent_events[-1], "[OK] hist_5.py")

        watch_clip_dir: str = os.path.dirname(
            os.path.dirname(os.path.abspath(__file__))
        )
        tools_dir: str = os.path.dirname(watch_clip_dir)
        nested_tools: str = os.path.join(tools_dir, "tools")
        if os.path.basename(tools_dir).lower() == "tools" and os.path.isdir(
            nested_tools
        ):
            shutil.rmtree(nested_tools, ignore_errors=True)
        self.assertFalse(os.path.exists(nested_tools))

    def test_processed_headers_and_direct_process_endpoint(self) -> None:
        """Vérifie processed_header_counts monotone, watcher et POST /process-clipboard."""
        watcher = ClipboardWatcher(
            base_dir=self.base_dir, assembler=self.assembler, config=self.config
        )
        block_a: str = "=== FILE: ack_demo.py ===\nVAL = 1\n"
        last_seen, saved_clip = watcher._handle_clipboard_text(
            block_a, block_a, block_a
        )
        self.assertEqual(last_seen, "")
        self.assertEqual(saved_clip, "")
        self.assertEqual(self.assembler.processed_header_counts.get("ack_demo.py"), 1)

        handler = object.__new__(_StatusRequestHandler)
        handler.target_dir = self.base_dir
        handler.assembler_ref = self.assembler
        handler.api_token = ""
        handler.allowed_origin = ""
        body = json.dumps({"text": "=== FILE: ack_demo.py ===\nVAL = 7\n"}).encode(
            "utf-8"
        )
        handler.headers = {
            "Origin": "chrome-extension://abc",
            "Content-Length": str(len(body)),
        }  # type: ignore[assignment]
        handler.rfile = io.BytesIO(body)
        handler.wfile = io.BytesIO()
        handler.send_response = lambda *_a, **_kw: None  # type: ignore[method-assign]
        handler.send_header = lambda *_a, **_kw: None  # type: ignore[method-assign]
        handler.end_headers = lambda: None  # type: ignore[method-assign]
        handler.path = "/process-clipboard"
        handler.do_POST()
        resp = json.loads(handler.wfile.getvalue().decode("utf-8"))
        self.assertTrue(resp["ok"])
        self.assertEqual(resp["updated"], 1)
        self.assertEqual(resp["processed_seq"], 2)
        self.assertEqual(resp["processed_header_counts"]["ack_demo.py"], 2)


if __name__ == "__main__":
    unittest.main()

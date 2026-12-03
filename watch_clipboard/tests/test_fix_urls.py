# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour la détection du binaire Node.js dans clipboard_watcher.test_runner."""

from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.test_runner import find_node_binary


class TestNodeDiscovery(unittest.TestCase):
    """Vérifie la résolution de Node.js dans .venv et PATH."""

    def test_find_node_binary_prefers_venv_when_present(self) -> None:
        """Vérifie que find_node_binary détecte node.exe dans .venv/Scripts."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            scripts = root / ".venv" / "Scripts"
            scripts.mkdir(parents=True)
            fake_node = scripts / "node.exe"
            fake_node.write_bytes(b"MZ")
            fake_py = root / "isolated_py" / "python.exe"
            with patch.object(sys, "executable", str(fake_py)), patch("shutil.which", return_value=None):
                found = find_node_binary(root)
            self.assertEqual(found, str(fake_node))


if __name__ == "__main__":
    unittest.main()

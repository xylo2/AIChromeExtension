# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A

from pathlib import Path
import tempfile
import unittest
from tools.code_size_checker import check_directory_sizes


class TestCodeSizeChecker(unittest.TestCase):
    """Vérifie la détection des fichiers (> 250 lignes) et fonctions (> 35 lignes)."""

    def test_detects_oversized_files_and_functions_while_skipping_tests(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            (root / "ok.py").write_text("def short_fn():\n    return 1\n", encoding="utf-8")

            long_py_lines = ["def huge_py():"] + ["    x = 1" for _ in range(40)] + ["    return x"]
            (root / "big_fn.py").write_text("\n".join(long_py_lines) + "\n", encoding="utf-8")

            huge_file = ["x = 1" for _ in range(260)]
            (root / "huge_file.py").write_text("\n".join(huge_file) + "\n", encoding="utf-8")

            js_lines = ["function hugeJs() {"] + ["  const a = 1;" for _ in range(38)] + ["}"]
            (root / "app.js").write_text("\n".join(js_lines) + "\n", encoding="utf-8")

            tests_dir = root / "tests"
            tests_dir.mkdir()
            (tests_dir / "test_huge.py").write_text("\n".join(huge_file) + "\n", encoding="utf-8")

            f_errs, fn_errs = check_directory_sizes(tmp_dir)
            self.assertEqual(len(f_errs), 1)
            self.assertIn("huge_file.py: 260 lignes > 250", f_errs[0])
            self.assertTrue(any("big_fn.py::huge_py" in e for e in fn_errs))
            self.assertTrue(any("app.js::hugeJs" in e for e in fn_errs))


if __name__ == "__main__":
    unittest.main()

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Alias de rétrocompatibilité déléguant à tools/run_tests_clip.py."""

import os
import sys

TOOLS_DIR: str = os.path.dirname(os.path.abspath(__file__))
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

from run_tests_clip import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main())

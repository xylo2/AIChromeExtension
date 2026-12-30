# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Point d'entrée unifié des tests de tools déléguant à tests_runner."""

import os
import sys

ROOT_DIR: str = os.path.dirname(os.path.abspath(__file__))
SIBLING_SRC: str = os.path.join(os.path.dirname(ROOT_DIR), "TestsRunner", "src")
if os.path.isdir(SIBLING_SRC) and SIBLING_SRC not in sys.path:
    sys.path.insert(0, SIBLING_SRC)

from tests_runner.runner import run_cli  # noqa: E402


def main() -> int:
    """Exécute toutes les suites de tools avec un résumé unique."""
    return run_cli(project_root=ROOT_DIR, argv=sys.argv[1:])


if __name__ == "__main__":
    sys.exit(main())

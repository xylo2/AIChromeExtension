# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Point d'entrée du lanceur de tests de tools déléguant à tests_runner."""

import os
import sys

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

try:
    from tests_runner import run_cli
except ModuleNotFoundError:
    sibling_src: str = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "..", "TestsRunner", "src")
    )
    if os.path.isdir(sibling_src) and sibling_src not in sys.path:
        sys.path.insert(0, sibling_src)
    from tests_runner import run_cli


def main() -> int:
    """Exécute le lanceur de tests sur la racine du dossier tools."""
    tools_root: str = os.path.dirname(os.path.abspath(__file__))
    return run_cli(project_root=tools_root, argv=sys.argv[1:])


if __name__ == "__main__":
    sys.exit(main())

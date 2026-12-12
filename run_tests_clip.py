# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Lanceur de tests de tools déléguant intégralement à tests_runner."""

import os
import sys

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

TOOLS_ROOT: str = os.path.dirname(os.path.abspath(__file__))
if TOOLS_ROOT not in sys.path:
    sys.path.insert(0, TOOLS_ROOT)

try:
    from tests_runner import run_cli
except ModuleNotFoundError:
    sibling_src: str = os.path.abspath(
        os.path.join(TOOLS_ROOT, "..", "TestsRunner", "src")
    )
    if os.path.isdir(sibling_src) and sibling_src not in sys.path:
        sys.path.insert(0, sibling_src)
    from tests_runner import run_cli


def main() -> int:
    """Délègue l'exécution (Python, Node.js, E2E et log) à tests_runner."""
    return run_cli(project_root=TOOLS_ROOT, argv=sys.argv[1:])


if __name__ == "__main__":
    sys.exit(main())

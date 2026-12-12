# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Lanceur de tests de tools (coloré, mode direct sur --e2e)."""

import os
from pathlib import Path
import sys

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

if sys.stdout.isatty():
    os.environ.pop("NO_COLOR", None)
    os.environ["FORCE_COLOR"] = "1"
    os.environ["NODE_DISABLE_COLORS"] = "0"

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
    """Exécute Python puis Node.js (même si Python échoue), puis E2E."""
    argv = list(sys.argv[1:])
    run_e2e: bool = "--e2e" in argv
    strict_e2e: bool = "--e2e-strict" in argv
    clean_argv = [a for a in argv if a not in ("--e2e", "--e2e-strict")]
    if not (run_e2e or strict_e2e):
        return run_cli(project_root=TOOLS_ROOT, argv=clean_argv)
    from live_test_stream import (
        run_e2e_tests_live,
        run_node_tests_live,
        run_python_tests_live,
    )

    root_path: Path = Path(TOOLS_ROOT)
    rc_py: int = run_python_tests_live(root_path)
    rc_node: int = run_node_tests_live(root_path)
    if rc_py != 0 or rc_node != 0:
        return 1
    rc_e2e: int = run_e2e_tests_live(root_path, strict=strict_e2e)
    if rc_e2e != 0:
        return rc_e2e
    if "--skip-audit" in clean_argv:
        return 0
    return run_cli(
        project_root=TOOLS_ROOT,
        argv=["--no-clipboard", "--audit-only"],
    )

if __name__ == "__main__":
    sys.exit(main())

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Lanceur de tests autonome de watch_clipboard déléguant à tests_runner."""

import os
import sys
from typing import List

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

WATCH_CLIP_DIR: str = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS_ROOT: str = os.path.dirname(WATCH_CLIP_DIR)

try:
    from tests_runner.runner import run_cli
except ModuleNotFoundError:
    _SIBLING_SRC: str = os.path.join(os.path.dirname(TOOLS_ROOT), "TestsRunner", "src")
    if os.path.isdir(_SIBLING_SRC) and _SIBLING_SRC not in sys.path:
        sys.path.insert(0, _SIBLING_SRC)
    from tests_runner.runner import run_cli


def _resolve_dynamic_log_path(project_dir: str) -> str:
    """Calcule dynamiquement <rel_path>_tests.log depuis le dossier appelant."""
    cwd: str = os.path.abspath(os.getcwd())
    proj: str = os.path.abspath(project_dir)
    rel: str = os.path.relpath(proj, cwd)
    if rel == "." or rel.startswith(".."):
        stem: str = os.path.basename(proj)
    else:
        parts: List[str] = [p for p in rel.replace("\\", "/").split("/") if p]
        stem = "_".join(parts) if parts else os.path.basename(proj)
    return os.path.join(cwd, f"{stem}_tests.log")


def _with_dynamic_log(argv: List[str]) -> List[str]:
    """Résout le chemin dynamique du log uniquement si --console-log est sans valeur."""
    out: List[str] = []
    idx: int = 0
    while idx < len(argv):
        tok: str = argv[idx]
        if tok in ("--console-log", "--console-log-file"):
            nxt: str = argv[idx + 1] if idx + 1 < len(argv) else ""
            if not nxt or nxt.startswith("-"):
                out.extend([tok, _resolve_dynamic_log_path(WATCH_CLIP_DIR)])
                idx += 1
                continue
        out.append(tok)
        idx += 1
    return out


def main() -> int:
    """Exécute les audits et tests unitaires sur watch_clipboard."""
    return run_cli(project_root=WATCH_CLIP_DIR, argv=_with_dynamic_log(sys.argv[1:]))


if __name__ == "__main__":
    sys.exit(main())

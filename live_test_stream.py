# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Exécution en direct (Python 1/N, Node 1/N, puis E2E)."""

import os
from pathlib import Path
import shutil
import subprocess
import sys
from typing import Dict, List, Optional

_PY_LIVE_RUNNER: str = "\n".join([
    "import sys, unittest",
    "loader = unittest.TestLoader()",
    "suite = loader.discover(sys.argv[1], top_level_dir=sys.argv[2])",
    "def _flat(s):",
    "    for item in s:",
    "        if isinstance(item, unittest.TestSuite):",
    "            yield from _flat(item)",
    "        else:",
    "            yield item",
    "cases = list(_flat(suite))",
    "total = len(cases)",
    "print(f'[PYTHON] {total} test(s) détecté(s)', flush=True)",
    "class _LiveResult(unittest.TestResult):",
    "    def __init__(self):",
    "        super().__init__()",
    "        self.idx = 0",
    "    def startTest(self, test):",
    "        super().startTest(test)",
    "        self.idx += 1",
    "        self._cur = test.id()",
    "    def addSuccess(self, test):",
    "        super().addSuccess(test)",
    "        print(f'[PYTHON {self.idx}/{total}] {self._cur} ... ok', flush=True)",
    "    def addSkip(self, test, reason):",
    "        super().addSkip(test, reason)",
    "        print(f'[PYTHON {self.idx}/{total}] {self._cur} ... SKIP ({reason})', flush=True)",
    "    def addFailure(self, test, err):",
    "        super().addFailure(test, err)",
    "        print(f'[PYTHON {self.idx}/{total}] {self._cur} ... FAIL', flush=True)",
    "    def addError(self, test, err):",
    "        super().addError(test, err)",
    "        print(f'[PYTHON {self.idx}/{total}] {self._cur} ... ERROR', flush=True)",
    "res = _LiveResult()",
    "unittest.TestSuite(cases).run(res)",
    "for label, items in (('FAIL', res.failures), ('ERROR', res.errors)):",
    "    for t, tb in items:",
    "        print(f'=== {label}: {t.id()} ===\\n{tb}', flush=True)",
    "print(f'[PYTHON] Bilan : {res.testsRun}/{total} exécuté(s)', flush=True)",
    "sys.exit(0 if res.wasSuccessful() else 1)",
])
def _build_env(tools_root: Path) -> Dict[str, str]:
    """Construit l'environnement UTF-8 non tamponné et coloré."""
    env: Dict[str, str] = dict(os.environ)
    env["PYTHONUTF8"] = "1"
    env["PYTHONIOENCODING"] = "utf-8"
    env["PYTHONUNBUFFERED"] = "1"
    env.pop("NODE_DISABLE_COLORS", None)
    if sys.stdout.isatty():
        env.pop("NO_COLOR", None)
        env["FORCE_COLOR"] = "1"
    extra: List[str] = [
        str(tools_root),
        str(tools_root / "watch_clipboard"),
        str(tools_root / "ChromeAI" / "tests" / "e2e"),
    ]
    prev: str = env.get("PYTHONPATH", "")
    joined: str = os.pathsep.join(extra)
    env["PYTHONPATH"] = f"{joined}{os.pathsep}{prev}" if prev else joined
    return env

def _kill_tree(proc: subprocess.Popen[str]) -> None:
    """Termine le processus et ses enfants en cas de blocage."""
    if proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(
            ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
            capture_output=True,
            check=False,
        )
        return
    proc.kill()

def _stream(cmd: List[str], cwd: Path, env: Dict[str, str]) -> int:
    """Exécute cmd et affiche chaque ligne immédiatement."""
    proc = subprocess.Popen(
        cmd,
        cwd=str(cwd),
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        bufsize=1,
    )
    try:
        assert proc.stdout is not None
        for line in iter(proc.stdout.readline, ""):
            sys.stdout.write(line)
            sys.stdout.flush()
    except KeyboardInterrupt:
        _kill_tree(proc)
        raise
    finally:
        if proc.stdout is not None:
            proc.stdout.close()
    return int(proc.wait())
def _find_node_bin(tools_root: Path) -> Optional[str]:
    """Localise un binaire Node.js natif (venv ou PATH)."""
    py_dir: Path = Path(sys.executable).resolve().parent
    cands: List[Path] = [py_dir / "node.exe", py_dir / "node"]
    for base in (tools_root, tools_root.parent):
        for vname in (".venv", "venv"):
            cands.append(base / vname / "Scripts" / "node.exe")
            cands.append(base / vname / "bin" / "node")
    for cand in cands:
        if cand.is_file():
            return str(cand)
    return shutil.which("node.exe") or shutil.which("node")

def run_python_tests_live(tools_root: Path) -> int:
    """Affiche chaque test Python [i/N] en direct."""
    tests_dir: str = str(tools_root / "watch_clipboard" / "tests")
    top_dir: str = str(tools_root / "watch_clipboard")
    cmd: List[str] = [
        sys.executable,
        "-u",
        "-c",
        _PY_LIVE_RUNNER,
        tests_dir,
        top_dir,
    ]
    return _stream(cmd, tools_root, _build_env(tools_root))

def run_node_tests_live(tools_root: Path) -> int:
    """Affiche chaque suite Node.js [i/N] en direct."""
    js_files: List[Path] = sorted(
        (tools_root / "ChromeAI" / "tests").glob("*.test.js")
    )
    node_bin: Optional[str] = _find_node_bin(tools_root)
    if not js_files or not node_bin:
        return 0
    env: Dict[str, str] = _build_env(tools_root)
    total: int = len(js_files)
    failed: int = 0
    for idx, js_path in enumerate(js_files, start=1):
        print(f"[NODE {idx}/{total}] {js_path.name}", flush=True)
        cmd: List[str] = [
            node_bin,
            "--test",
            "--test-timeout=15000",
            "--test-reporter=spec",
            str(js_path),
        ]
        if _stream(cmd, tools_root, env) != 0:
            failed += 1
    return 1 if failed > 0 else 0

def run_e2e_tests_live(tools_root: Path, strict: bool = False) -> int:
    """Exécute run_e2e_chromium.py en direct."""
    print("[E2E] Démarrage Chromium réel...", flush=True)
    script: Path = tools_root / "run_e2e_chromium.py"
    cmd: List[str] = [sys.executable, "-u", str(script)]
    if strict:
        cmd.append("--strict")
    return _stream(cmd, tools_root, _build_env(tools_root))

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Lanceur de vérification E2E de ChromeAI dans un vrai navigateur Chromium."""

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from typing import Any, Dict, List

TOOLS_ROOT: Path = Path(__file__).resolve().parent
EXTENSION_DIR: Path = TOOLS_ROOT / "ChromeAI"
E2E_DIR: Path = EXTENSION_DIR / "tests" / "e2e"
STAMP_PATH: Path = TOOLS_ROOT / ".watch_clipboard" / "e2e_chromium_ok.json"

if str(E2E_DIR) not in sys.path:
    sys.path.insert(0, str(E2E_DIR))

from e2e_assertions import run_all_e2e_assertions  # noqa: E402
from e2e_mock_server import PAGE_HTML, start_e2e_mock_server  # noqa: E402


def write_e2e_stamp(passed: bool, detail: str = "") -> None:
    """Enregistre le marqueur horodaté de validation E2E dans .watch_clipboard."""
    STAMP_PATH.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "passed": bool(passed),
        "timestamp": datetime.now(timezone.utc).timestamp(),
        "detail": detail,
    }
    STAMP_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def _install_sw_port_proxy(ctx: Any, port: int) -> None:
    """Redirige fetch(:18765) dans le Service Worker vers le serveur mock E2E."""
    workers = ctx.service_workers or [ctx.wait_for_event("serviceworker", timeout=5000)]
    sw = workers[0]
    sw.evaluate(
        """(realPort) => {
            if (globalThis.__e2eFetchProxied) return;
            globalThis.__e2eFetchProxied = true;
            const origFetch = globalThis.fetch.bind(globalThis);
            const fromBase = 'http://' + ['127', '0', '0', '1'].join('.') + ':18765';
            const toBase = 'http://' + ['127', '0', '0', '1'].join('.') + ':' + String(realPort);
            globalThis.fetch = (input, init) => {
                const rawUrl = typeof input === 'string' ? input : String(input?.url || '');
                if (rawUrl.startsWith(fromBase)) {
                    const nextUrl = rawUrl.replace(fromBase, toBase);
                    return origFetch(nextUrl, init);
                }
                return origFetch(input, init);
            };
        }""",
        int(port),
    )


def _build_chromium_args() -> List[str]:
    """Construit les arguments de lancement Chromium adaptés à l'OS."""
    args = [
        f"--disable-extensions-except={EXTENSION_DIR}",
        f"--load-extension={EXTENSION_DIR}",
        "--no-first-run",
        "--no-sandbox",
        "--disable-dev-shm-usage",
    ]
    if sys.platform.startswith("linux"):
        args.extend(["--headless=new", "--disable-gpu", "--disable-software-rasterizer"])
    return args


def _execute_browser_scenario(sync_playwright: Any, port: int, state: Dict[str, Any]) -> None:
    """Charge ChromeAI dans Chromium et exécute les 35 scénarios E2E."""
    state["mock_port"] = int(port)
    user_dir = tempfile.mkdtemp(prefix="gmc_chromium_e2e_")
    ds_origin = "https://" + ".".join(("chat", "deepseek", "com"))
    local_base = "http://" + ".".join(("127", "0", "0", "1"))
    try:
        with sync_playwright() as pw:
            ctx = pw.chromium.launch_persistent_context(
                user_dir,
                headless=False,
                args=_build_chromium_args(),
            )
            try:
                ctx.route(
                    f"{ds_origin}/**",
                    lambda r: r.fulfill(
                        status=200, content_type="text/html; charset=utf-8", body=PAGE_HTML
                    ),
                )
                ctx.route(
                    f"{local_base}:18765/**",
                    lambda r: r.continue_(
                        url=r.request.url.replace(f"{local_base}:18765", f"{local_base}:{port}")
                    ),
                )
                _install_sw_port_proxy(ctx, port)
                page = ctx.new_page()
                page.goto(f"{ds_origin}/", wait_until="domcontentloaded")
                run_all_e2e_assertions(ctx, page, state)
            finally:
                ctx.close()
    finally:
        shutil.rmtree(user_dir, ignore_errors=True)


def _install_chromium_browser() -> bool:
    """Télécharge automatiquement le binaire Chromium de Playwright si absent."""
    print("[E2E] Téléchargement automatique de Chromium via Playwright...", flush=True)
    proc = subprocess.run([sys.executable, "-m", "playwright", "install", "chromium"], check=False)
    return proc.returncode == 0


def _has_linux_display() -> bool:
    """Vérifie la présence d'un serveur graphique X11/Wayland sous Linux."""
    if sys.platform.startswith("linux"):
        return bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))
    return True


def run_chromium_e2e(strict: bool = False) -> int:
    """Exécute la suite E2E Chromium via Playwright Python et met à jour le marqueur."""
    if not _has_linux_display():
        msg = "Aucun serveur graphique Linux (DISPLAY/WAYLAND_DISPLAY) : lance avec `xvfb-run -a`."
        print(f"[E2E][{'KO' if strict else 'SKIP'}] {msg}", flush=True)
        return 1 if strict else 0
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        msg = "Playwright Python absent : exécute `python -u -m pip install -v -r tools/requirements.txt`."
        print(f"[E2E][{'KO' if strict else 'SKIP'}] {msg}", flush=True)
        return 1 if strict else 0

    srv, port, state = start_e2e_mock_server()
    try:
        try:
            _execute_browser_scenario(sync_playwright, port, state)
        except Exception as first_exc:
            if "Executable doesn't exist" in str(first_exc) and _install_chromium_browser():
                _execute_browser_scenario(sync_playwright, port, state)
            else:
                raise
        write_e2e_stamp(True, "Validation Chromium E2E OK")
        print("[E2E][OK] Extension ChromeAI validée dans Chromium réel (35 scénarios).", flush=True)
        return 0
    except Exception as exc:
        write_e2e_stamp(False, str(exc))
        print(f"[E2E][KO] {exc}", flush=True)
        return 1
    finally:
        srv.shutdown()
        srv.server_close()


if __name__ == "__main__":
    sys.exit(run_chromium_e2e(strict="--strict" in sys.argv))

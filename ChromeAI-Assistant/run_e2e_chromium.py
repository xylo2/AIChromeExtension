# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Lanceur E2E Chromium dédié à ChromeAI-Assistant."""

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from typing import Any, List

from tests_runner.playwright_diag import (
    attach_page_diagnostics,
    ensure_e2e_diagnostic,
    format_playwright_failure,
)

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

ASSISTANT_DIR: Path = Path(__file__).resolve().parent
TOOLS_ROOT: Path = ASSISTANT_DIR.parent
ASSISTANT_E2E_DIR: Path = ASSISTANT_DIR / "tests" / "e2e"
STAMP_PATH: Path = TOOLS_ROOT / ".watch_clipboard" / "e2e_chromium_ok.json"

if str(ASSISTANT_E2E_DIR) not in sys.path:
    sys.path.insert(0, str(ASSISTANT_E2E_DIR))

from assistant_e2e_scenarios import (  # noqa: E402
    ASSISTANT_PAGE_HTML,
    GOOGLE_AI_HOME_HTML,
    run_assistant_e2e_assertions,
    run_google_ai_home_assertions,
)


def write_e2e_stamp(passed: bool, detail: str = "") -> None:
    """Enregistre le marqueur horodaté de validation E2E."""
    STAMP_PATH.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "passed": bool(passed),
        "timestamp": datetime.now(timezone.utc).timestamp(),
        "detail": detail,
    }
    STAMP_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def _get_extension_id(ctx: Any) -> str:
    """Retourne l'identifiant de l'extension depuis son Service Worker."""
    workers = ctx.service_workers or [ctx.wait_for_event("serviceworker", timeout=5000)]
    worker = next(iter(workers), None)
    parts = str(getattr(worker, "url", "")).split("/")
    return parts[2] if len(parts) > 2 else ""


def _build_chromium_args(ext_dir: Path) -> List[str]:
    """Construit les arguments de lancement Chromium adaptés à l'OS."""
    args = [
        f"--disable-extensions-except={ext_dir}",
        f"--load-extension={ext_dir}",
        "--no-first-run",
        "--no-sandbox",
        "--disable-dev-shm-usage",
    ]
    if sys.platform.startswith("linux"):
        args.extend(
            ["--headless=new", "--disable-gpu", "--disable-software-rasterizer"]
        )
    return args


def _run_assistant_browser(sync_playwright: Any) -> None:
    """Charge ChromeAI-Assistant dans Chromium et exécute DeepSeek + Google AI."""
    dist_js = ASSISTANT_DIR / "dist" / "content.js"
    if not dist_js.is_file():
        raise FileNotFoundError(f"Bundle manquant : {dist_js}")
    user_dir = tempfile.mkdtemp(prefix="gmc_assistant_e2e_")
    ds_origin = "https://" + ".".join(("chat", "deepseek", "com"))
    gg_origin = "https://" + ".".join(("www", "google", "com"))
    logs: List[str] = []
    page: Any = None
    try:
        print("[E2E][TRACE] Lancement Chromium (Assistant)...", flush=True)
        with sync_playwright() as pw:
            ctx = pw.chromium.launch_persistent_context(
                user_dir, headless=False, args=_build_chromium_args(ASSISTANT_DIR)
            )
            try:
                ext_id = _get_extension_id(ctx)
                ctx.route(
                    f"{ds_origin}/**",
                    lambda r: r.fulfill(
                        status=200,
                        content_type="text/html; charset=utf-8",
                        body=ASSISTANT_PAGE_HTML,
                    ),
                )
                ctx.route(
                    f"{gg_origin}/**",
                    lambda r: r.fulfill(
                        status=200,
                        content_type="text/html; charset=utf-8",
                        body=GOOGLE_AI_HOME_HTML,
                    ),
                )
                page = ctx.new_page()
                attach_page_diagnostics(page, logs, live=True)
                page.goto(f"{ds_origin}/", wait_until="domcontentloaded")
                run_assistant_e2e_assertions(ctx, page, ext_id)
                run_google_ai_home_assertions(page, gg_origin)
            except Exception as exc:
                diag = format_playwright_failure(
                    exc, logs, page, init_expr="window.__gmcAssistantInit"
                )
                raise RuntimeError(diag) from exc
            finally:
                ctx.close()
    finally:
        shutil.rmtree(user_dir, ignore_errors=True)


def _has_linux_display() -> bool:
    """Vérifie la présence d'un serveur graphique X11/Wayland sous Linux."""
    if sys.platform.startswith("linux"):
        return bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))
    return True


def _install_chromium_browser() -> bool:
    """Télécharge automatiquement le binaire Chromium de Playwright si absent."""
    proc = subprocess.run(
        [sys.executable, "-m", "playwright", "install", "chromium"], check=False
    )
    return proc.returncode == 0


def run_chromium_e2e(strict: bool = False) -> int:
    """Exécute la suite E2E Chromium de ChromeAI-Assistant."""
    if not _has_linux_display():
        print(f"[E2E][{'KO' if strict else 'SKIP'}] Écran Linux absent.", flush=True)
        return 1 if strict else 0
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print(f"[E2E][{'KO' if strict else 'SKIP'}] Playwright absent.", flush=True)
        return 1 if strict else 0

    try:
        _run_assistant_browser(sync_playwright)
        write_e2e_stamp(True, "Validation Chromium E2E ChromeAI-Assistant OK")
        print("[E2E][OK] ChromeAI-Assistant validé.", flush=True)
        return 0
    except Exception as exc:
        if "Executable doesn't exist" in str(exc) and _install_chromium_browser():
            return run_chromium_e2e(strict)
        detail = ensure_e2e_diagnostic(exc)
        write_e2e_stamp(False, detail)
        print(f"[E2E][KO]\n{detail}", flush=True)
        return 1


if __name__ == "__main__":
    sys.exit(run_chromium_e2e(strict="--strict" in sys.argv))

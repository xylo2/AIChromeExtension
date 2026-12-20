# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Lanceur E2E Chromium pour ChromeAI et ChromeAI-Assistant."""

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from typing import Any, Dict, List

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

TOOLS_ROOT: Path = Path(__file__).resolve().parent
CHROME_AI_DIR: Path = TOOLS_ROOT / "ChromeAI"
ASSISTANT_DIR: Path = TOOLS_ROOT / "ChromeAI-Assistant"
E2E_DIR: Path = CHROME_AI_DIR / "tests" / "e2e"
ASSISTANT_E2E_DIR: Path = ASSISTANT_DIR / "tests" / "e2e"
STAMP_PATH: Path = TOOLS_ROOT / ".watch_clipboard" / "e2e_chromium_ok.json"

for _p in (E2E_DIR, ASSISTANT_E2E_DIR):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))

from assistant_e2e_scenarios import (  # noqa: E402
    ASSISTANT_PAGE_HTML,
    run_assistant_e2e_assertions,
)
from e2e_assertions import run_all_e2e_assertions  # noqa: E402
from e2e_mock_server import PAGE_HTML, start_e2e_mock_server  # noqa: E402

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
    workers = ctx.service_workers or [
        ctx.wait_for_event("serviceworker", timeout=5000)
    ]
    worker = next(iter(workers), None)
    parts = str(getattr(worker, "url", "")).split("/")
    return parts[2] if len(parts) > 2 else ""
def _install_sw_port_proxy(ctx: Any, port: int) -> None:
    """Redirige fetch(:18765) dans le Service Worker vers le mock E2E."""
    workers = ctx.service_workers or [
        ctx.wait_for_event("serviceworker", timeout=5000)
    ]
    sw = next(iter(workers), None)
    if sw is None:
        raise RuntimeError("Service Worker introuvable pour le proxy E2E.")
    sw.evaluate(
        """(realPort) => {
            if (globalThis.__e2eFetchProxied) return;
            globalThis.__e2eFetchProxied = true;
            const orig = globalThis.fetch.bind(globalThis);
            const h = ['127', '0', '0', '1'].join('.');
            const fromB = 'http://' + h + ':18765';
            const toB = 'http://' + h + ':' + String(realPort);
            globalThis.fetch = (inp, init) => {
                const u = typeof inp === 'string' ? inp : String(inp?.url || '');
                return orig(u.startsWith(fromB) ? u.replace(fromB, toB) : u, init);
            };
        }""",
        int(port),
    )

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

def _attach_page_diagnostics(
    page: Any, logs: List[str], live: bool = False
) -> None:
    """Collecte les erreurs JS et messages console de la page."""
    page.set_default_timeout(10000)

    def _on_err(err: Any) -> None:
        """Enregistre et affiche une exception JS non interceptée."""
        line = f"[pageerror] {err}"
        logs.append(line)
        if live:
            print(f"[E2E][JS] {line}", flush=True)

    def _on_msg(msg: Any) -> None:
        """Enregistre et affiche un message console du navigateur."""
        if not live and msg.type not in ("error", "warning"):
            return
        line = f"[console.{msg.type}] {msg.text}"
        logs.append(line)
        if live:
            print(f"[E2E][JS] {line}", flush=True)

    page.on("pageerror", _on_err)
    page.on("console", _on_msg)
def _run_chrome_ai_browser(
    sync_playwright: Any, port: int, state: Dict[str, Any]
) -> None:
    """Charge ChromeAI dans Chromium et exécute ses 35 scénarios E2E."""
    state["mock_port"] = int(port)
    user_dir = tempfile.mkdtemp(prefix="gmc_chromium_e2e_")
    ds_origin = "https://" + ".".join(("chat", "deepseek", "com"))
    local_base = "http://" + ".".join(("127", "0", "0", "1"))
    logs: List[str] = []
    try:
        with sync_playwright() as pw:
            ctx = pw.chromium.launch_persistent_context(
                user_dir, headless=False, args=_build_chromium_args(CHROME_AI_DIR)
            )
            try:
                ctx.route(
                    f"{ds_origin}/**",
                    lambda r: r.fulfill(
                        status=200,
                        content_type="text/html; charset=utf-8",
                        body=PAGE_HTML,
                    ),
                )
                ctx.route(
                    f"{local_base}:18765/**",
                    lambda r: r.continue_(
                        url=r.request.url.replace(
                            f"{local_base}:18765", f"{local_base}:{port}"
                        )
                    ),
                )
                _install_sw_port_proxy(ctx, port)
                page = ctx.new_page()
                _attach_page_diagnostics(page, logs)
                page.goto(f"{ds_origin}/", wait_until="domcontentloaded")
                run_all_e2e_assertions(ctx, page, state)
            except Exception as exc:
                diag = "\n".join(logs[-10:]) or "aucun log console"
                raise RuntimeError(f"{exc}\n--- Console ---\n{diag}") from exc
            finally:
                ctx.close()
    finally:
        shutil.rmtree(user_dir, ignore_errors=True)
def _collect_page_state(page: Any) -> str:
    """Capture l'URL, le drapeau d'init et un extrait DOM en cas d'échec."""
    try:
        js = (
            "() => ({url: location.href,"
            " init: Boolean(window.__gmcAssistantInit),"
            " body: (document.body?.innerHTML || '').slice(0, 350)})"
        )
        info = page.evaluate(js)
        u, ok = info.get("url"), info.get("init")
        return f"URL={u} | init={ok}\nDOM={info.get('body')}"
    except Exception as err:
        return f"État DOM indisponible : {err}"

def _run_assistant_browser(sync_playwright: Any) -> None:
    """Charge ChromeAI-Assistant dans Chromium et exécute ses scénarios E2E."""
    dist_js = ASSISTANT_DIR / "dist" / "content.js"
    if not dist_js.is_file():
        raise FileNotFoundError(f"Bundle manquant : {dist_js}")
    user_dir = tempfile.mkdtemp(prefix="gmc_assistant_e2e_")
    ds_origin = "https://" + ".".join(("chat", "deepseek", "com"))
    logs: List[str] = []
    try:
        print("[E2E][TRACE] Lancement Chromium (Assistant)...", flush=True)
        with sync_playwright() as pw:
            ctx = pw.chromium.launch_persistent_context(
                user_dir, headless=False, args=_build_chromium_args(ASSISTANT_DIR)
            )
            try:
                print("[E2E][TRACE] Récupération Service Worker...", flush=True)
                ext_id = _get_extension_id(ctx)
                print(f"[E2E][TRACE] ext_id={ext_id!r}", flush=True)
                ctx.route(
                    f"{ds_origin}/**",
                    lambda r: r.fulfill(
                        status=200,
                        content_type="text/html; charset=utf-8",
                        body=ASSISTANT_PAGE_HTML,
                    ),
                )
                page = ctx.new_page()
                _attach_page_diagnostics(page, logs, live=True)
                page.goto(f"{ds_origin}/", wait_until="domcontentloaded")
                print("[E2E][TRACE] Page chargée, assertions...", flush=True)
                run_assistant_e2e_assertions(ctx, page, ext_id)
            except Exception as exc:
                diag = "\n".join(logs[-10:]) or "aucun log console"
                dom = _collect_page_state(page) if "page" in locals() else ""
                hdr = f"{exc}\n--- État Page ---\n{dom}"
                out = f"{hdr}\n--- Console ---\n{diag}"
                raise RuntimeError(out) from exc
            finally:
                print("[E2E][TRACE] Fermeture contexte Chromium...", flush=True)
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

def run_chromium_e2e(
    strict: bool = False, run_chrome_ai: bool = True, run_assistant: bool = True
) -> int:
    """Exécute les suites E2E Chromium sélectionnées."""
    if not _has_linux_display():
        print(f"[E2E][{'KO' if strict else 'SKIP'}] Écran Linux absent.", flush=True)
        return 1 if strict else 0
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print(f"[E2E][{'KO' if strict else 'SKIP'}] Playwright absent.", flush=True)
        return 1 if strict else 0

    try:
        if run_assistant:
            _run_assistant_browser(sync_playwright)
            print("[E2E][OK] ChromeAI-Assistant validé.", flush=True)
        if run_chrome_ai:
            srv, port, state = start_e2e_mock_server()
            try:
                _run_chrome_ai_browser(sync_playwright, port, state)
            finally:
                srv.shutdown()
                srv.server_close()
            write_e2e_stamp(True, "Validation Chromium E2E OK")
            print("[E2E][OK] ChromeAI validé (35 scénarios).", flush=True)
        return 0
    except Exception as exc:
        if "Executable doesn't exist" in str(exc) and _install_chromium_browser():
            return run_chromium_e2e(strict, run_chrome_ai, run_assistant)
        if run_chrome_ai:
            write_e2e_stamp(False, str(exc))
        print(f"[E2E][KO] {exc}", flush=True)
        return 1

if __name__ == "__main__":
    only_ai = "--chrome-ai" in sys.argv
    only_ass = "--assistant" in sys.argv
    both = not only_ai and not only_ass
    sys.exit(
        run_chromium_e2e(
            strict="--strict" in sys.argv,
            run_chrome_ai=both or only_ai,
            run_assistant=both or only_ass,
        )
    )

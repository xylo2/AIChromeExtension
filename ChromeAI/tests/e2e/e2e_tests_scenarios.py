# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scénario E2E 21 : options CLI des tests, streaming console et relance KO."""

import json
from typing import Any, Dict
import urllib.request


def _clear_assembler_errors(state: Dict[str, Any]) -> None:
    """Envoie un fichier sain au serveur réel pour effacer [BLOQUÉ]/[SYNTAXE]."""
    state["has_syntax_error"] = False
    state["last_event"] = None
    state["recent_events"] = []
    host_ip = ".".join(("127", "0", "0", "1"))
    url = f"http://{host_ip}:{state['real_port']}/process-clipboard"
    payload = "=== FILE: tools/e2e_clear_state.py ===\nREADY = True\n=== END_FILE ==="
    req = urllib.request.Request(
        url,
        data=json.dumps({"text": payload}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=5.0) as resp:
        resp.read()


def _open_and_verify_cli_options(page: Any) -> Any:
    """Ouvre la popin d'options CLI et vérifie le verrouillage de --no-clipboard."""
    page.bring_to_front()
    tests_btn = page.locator(".gmc-tests-btn")
    tests_btn.wait_for(timeout=6000)
    page.wait_for_function(
        "() => !document.querySelector('.gmc-tests-btn')?.disabled",
        timeout=6000,
    )
    tests_btn.click()
    panel = page.locator(".gmc-test-args-panel")
    panel.wait_for(timeout=5000)
    no_clip_cb = panel.locator("input[type='checkbox']").first
    if not no_clip_cb.is_checked() or not no_clip_cb.is_disabled():
        raise AssertionError("Option --no-clipboard attendue cochée et verrouillée.")
    return panel
def _assert_ko_run_and_rerun_button(page: Any, state: Dict[str, Any]) -> None:
    """Exécute un run KO en streaming et vérifie l'apparition du bouton Relancer KO."""
    _clear_assembler_errors(state)
    state["test_run_mode"] = "ko"
    page.evaluate("() => window.dispatchEvent(new Event('focus'))")
    panel = _open_and_verify_cli_options(page)
    panel.locator(".gmc-git-btn-validate").click()
    rerun_btn = page.locator(".gmc-rerun-failed-btn")
    rerun_btn.wait_for(timeout=6000)
    page.wait_for_function(
        "() => (document.querySelector('.gmc-rerun-failed-btn')?.textContent || '').includes('(1)')",
        timeout=6000,
    )


def assert_test_runner_cli_and_rerun(page: Any, state: Dict[str, Any]) -> None:
    """Scénario 21 : options CLI, exécution KO en streaming puis relance KO au vert."""
    _assert_ko_run_and_rerun_button(page, state)
    state["test_run_mode"] = "ok"
    rerun_btn = page.locator(".gmc-rerun-failed-btn")
    rerun_btn.click()
    rerun_panel = page.locator(".gmc-test-args-panel")
    rerun_panel.wait_for(timeout=5000)
    rerun_panel.locator(".gmc-git-btn-validate").click()
    out_panel = page.locator(".gmc-test-output-panel")
    out_panel.wait_for(timeout=6000)
    page.wait_for_function(
        "() => (document.querySelector('.gmc-test-output-pre')?.textContent || '').includes('100.0%')",
        timeout=6000,
    )
    page.evaluate(
        "() => document.querySelector('.gmc-test-output-panel .gmc-git-btn-close')?.click()"
    )
    out_panel.wait_for(state="hidden", timeout=6000)
    rerun_btn.wait_for(state="hidden", timeout=6000)

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scénario E2E 21 : options CLI des tests, streaming console et relance KO."""

from typing import Any, Dict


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
    state["test_run_mode"] = "ko"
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
    page.wait_for_function(
        "() => !document.querySelector('.gmc-rerun-failed-btn')?.disabled",
        timeout=6000,
    )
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

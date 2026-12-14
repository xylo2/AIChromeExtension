# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scénarios E2E 22-23 : réinjection à chaud et isolation multi-onglets."""

from typing import Any, Dict


def assert_hot_reinject_no_duplicates(page: Any, sw: Any) -> None:
    """Scénario 22 : réinjection à chaud sans double barre ni erreur lexicale."""
    page.bring_to_front()
    sw.evaluate(
        """async () => {
            const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
            const tabId = tabs?.[0]?.id;
            if (!tabId) return;
            await chrome.scripting.executeScript({
                target: { tabId },
                world: 'ISOLATED',
                func: () => {
                    window.__gmcRuntimeId = 'stale_runtime_id_before_reload';
                    const bar = document.querySelector('.gmc-floating-bar');
                    if (bar) bar.setAttribute('data-gmc-stale-marker', '1');
                },
            });
            if (globalThis.GmcBgTabReinjector) {
                await globalThis.GmcBgTabReinjector.reinjectAll();
            }
        }"""
    )
    page.wait_for_function(
        "() => document.querySelector('.gmc-floating-bar') && !document.querySelector('.gmc-floating-bar[data-gmc-stale-marker]')",
        timeout=6000,
    )
    bar_count = page.locator(".gmc-floating-bar").count()
    if bar_count != 1:
        raise AssertionError(
            f"Une seule barre flottante attendue après réinjection, obtenu : {bar_count}"
        )
    quick_count = page.locator(".gmc-composer-quick-group").count()
    if quick_count > 1:
        raise AssertionError(
            f"Doublon .gmc-composer-quick-group détecté : {quick_count}"
        )


def assert_multi_tab_project_isolation(
    ctx: Any, page1: Any, state: Dict[str, Any]
) -> None:
    """Scénario 23 : deux onglets IA conservent chacun leur sous-projet actif."""
    state["workspace_projects"] = ["AnonVault", "tools"]
    page1.bring_to_front()
    page1.evaluate("() => window.dispatchEvent(new Event('focus'))")
    sel1 = page1.locator(".gmc-project-select")
    sel1.wait_for(timeout=5000)
    page1.wait_for_function(
        "() => Array.from(document.querySelectorAll('.gmc-project-select option')).some((o) => o.value === 'tools')",
        timeout=5000,
    )
    sel1.select_option("tools")
    ds_origin = "https://" + ".".join(("chat", "deepseek", "com"))
    page2 = ctx.new_page()
    try:
        page2.goto(f"{ds_origin}/", wait_until="domcontentloaded")
        page2.locator(".gmc-global-status-pill.online").wait_for(timeout=8000)
        sel2 = page2.locator(".gmc-project-select")
        page2.wait_for_function(
            "() => Array.from(document.querySelectorAll('.gmc-project-select option')).some((o) => o.value === 'AnonVault')",
            timeout=5000,
        )
        sel2.select_option("AnonVault")
        page1.bring_to_front()
        page1.evaluate("() => window.dispatchEvent(new Event('focus'))")
        page1.wait_for_timeout(300)
        if sel1.input_value() != "tools":
            raise AssertionError(f"Onglet 1 écrasé par onglet 2 : {sel1.input_value()}")
        if sel2.input_value() != "AnonVault":
            raise AssertionError(f"Onglet 2 non isolé : {sel2.input_value()}")
    finally:
        page2.close()


def assert_reinject_and_multitab(
    ctx: Any, page: Any, state: Dict[str, Any]
) -> None:
    """Exécute les scénarios E2E 22 et 23."""
    workers = ctx.service_workers or [ctx.wait_for_event("serviceworker", timeout=5000)]
    assert_hot_reinject_no_duplicates(page, workers[0])
    assert_multi_tab_project_isolation(ctx, page, state)

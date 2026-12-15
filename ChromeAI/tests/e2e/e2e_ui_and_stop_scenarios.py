# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scénarios E2E 30-33 : barre OFF bas-droite, <select>, arrêt franc et popup < 600px."""

from typing import Any, Dict


def assert_offline_bar_bottom_right_anchor(
    ctx: Any, page: Any, state: Dict[str, Any]
) -> None:
    """Scénario 30 : vérifie l'ancrage bas-droite (right ~ 16 px) de 🔴 Watcher OFF."""
    state["watcher_stopped"] = True
    off_page = ctx.new_page()
    try:
        off_page.goto(page.url, wait_until="domcontentloaded")
        bar = off_page.locator(".gmc-floating-bar.gmc-offline-bar")
        bar.wait_for(state="visible", timeout=8000)
        box = bar.bounding_box() or {}
        vw = off_page.evaluate("() => window.innerWidth")
        right_margin = vw - (float(box.get("x", 0)) + float(box.get("width", 0)))
        if abs(right_margin - 16.0) > 8.0:
            raise AssertionError(
                f"Barre OFF décalée horizontalement (marge droite={right_margin:.1f}px)"
            )
    finally:
        off_page.close()
        state["watcher_stopped"] = False


def assert_project_select_opens_without_drag_block(
    page: Any, state: Dict[str, Any]
) -> None:
    """Scénario 31 : vérifie que .gmc-project-select ouvre et change sans blocage drag."""
    state["workspace_projects"] = ["AnonVault", "tools"]
    page.bring_to_front()
    page.evaluate("() => window.dispatchEvent(new Event('focus'))")
    sel = page.locator(".gmc-project-select")
    sel.wait_for(state="visible", timeout=6000)
    page.wait_for_function(
        "() => Array.from(document.querySelectorAll('.gmc-project-select option')).some((o) => o.value === 'AnonVault')",
        timeout=5000,
    )
    prevented = sel.evaluate(
        """(el) => {
            const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 });
            el.dispatchEvent(ev);
            return ev.defaultPrevented;
        }"""
    )
    if prevented:
        raise AssertionError("mousedown sur .gmc-project-select bloqué par PanelDragHelper.")
    sel.select_option("AnonVault")
    page.wait_for_function(
        "() => sessionStorage.getItem('gmcTabActiveProject') === 'AnonVault'",
        timeout=5000,
    )
def _install_stop_spy_in_sw(sw: Any) -> None:
    """Espionne connectNative/sendNativeMessage dans le Service Worker."""
    sw.evaluate(
        """() => {
            globalThis.__e2eConnectCalls = [];
            globalThis.__e2eStartCalls = 0;
            if (!chrome?.runtime) return;
            chrome.runtime.connectNative = (name) => {
                globalThis.__e2eConnectCalls.push(String(name));
                return { postMessage() {}, disconnect() {}, onDisconnect: { addListener() {} } };
            };
            chrome.runtime.sendNativeMessage = (_host, msg, cb) => {
                if (String(msg?.action || '') === 'start') globalThis.__e2eStartCalls += 1;
                cb?.({ ok: true });
            };
        }"""
    )


def assert_hard_stop_and_popup_height(
    ctx: Any, page: Any, sw: Any, state: Dict[str, Any]
) -> None:
    """Scénarios 32-33 : arrêt franc sans auto-relance et hauteur popup <= 600 px."""
    _install_stop_spy_in_sw(sw)
    ext_id = sw.url.split("/")[2]
    popup_page = ctx.new_page()
    try:
        popup_page.set_viewport_size({"width": 540, "height": 600})
        popup_page.goto(
            f"chrome-extension://{ext_id}/popup.html", wait_until="domcontentloaded"
        )
        popup_page.locator("#badge").wait_for(timeout=5000)
        scroll_h = popup_page.evaluate("() => document.documentElement.scrollHeight")
        if int(scroll_h) > 600:
            raise AssertionError(f"Hauteur popup excessive ({scroll_h}px > 600px).")
        stop_btn = popup_page.locator("#stopBtn")
        stop_btn.wait_for(timeout=5000)
        stop_btn.click()
        popup_page.wait_for_function(
            "() => (document.querySelector('#badge')?.textContent || '').includes('Arrêté')",
            timeout=6000,
        )
        popup_page.wait_for_timeout(3000)
        if not state.get("watcher_stopped"):
            raise AssertionError("Le serveur E2E n'a pas reçu /shutdown lors de l'arrêt.")
        spy = sw.evaluate(
            "() => ({ connects: globalThis.__e2eConnectCalls || [], starts: globalThis.__e2eStartCalls || 0 })"
        )
        if spy["connects"] or spy["starts"] > 0:
            raise AssertionError(f"Auto-relance ou port watch_lifecycle détecté : {spy}")
    finally:
        popup_page.close()
        state["watcher_stopped"] = False
def assert_ui_anchors_and_hard_stop(
    ctx: Any, page: Any, state: Dict[str, Any]
) -> None:
    """Exécute les scénarios E2E 30 à 33."""
    workers = ctx.service_workers or [ctx.wait_for_event("serviceworker", timeout=5000)]
    sw = workers[0]
    assert_offline_bar_bottom_right_anchor(ctx, page, state)
    page.bring_to_front()
    page.reload(wait_until="domcontentloaded")
    page.locator(".gmc-global-status-pill.online").wait_for(timeout=8000)
    assert_project_select_opens_without_drag_block(page, state)
    assert_hard_stop_and_popup_height(ctx, page, sw, state)

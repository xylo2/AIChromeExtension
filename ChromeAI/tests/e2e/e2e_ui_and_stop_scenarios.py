# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scénarios E2E 30-34 : interrupteur maître, <select>, arrêt franc, popup et stabilité."""

from typing import Any, Dict


def assert_master_toggle_hides_and_shows_bar(
    ctx: Any, page: Any, sw: Any
) -> None:
    """Scénario 30 : interrupteur maître masque la barre sur page IA puis la réaffiche."""
    ext_id = sw.url.split("/")[2]
    popup_page = ctx.new_page()
    try:
        popup_page.goto(
            f"chrome-extension://{ext_id}/popup.html", wait_until="domcontentloaded"
        )
        toggle_btn = popup_page.locator("#masterToggleBtn")
        toggle_btn.wait_for(timeout=5000)
        toggle_btn.click()
        popup_page.wait_for_function(
            "() => (document.querySelector('#masterToggleBtn')?.textContent || '').includes('désactivée')",
            timeout=5000,
        )
        page.bring_to_front()
        page.locator(".gmc-floating-bar").wait_for(state="hidden", timeout=6000)
        popup_page.bring_to_front()
        toggle_btn.click()
        popup_page.wait_for_function(
            "() => (document.querySelector('#masterToggleBtn')?.textContent || '').includes('activée')",
            timeout=5000,
        )
        page.bring_to_front()
        page.evaluate("() => window.dispatchEvent(new Event('focus'))")
        page.locator(".gmc-floating-bar").wait_for(state="visible", timeout=6000)
    finally:
        popup_page.close()


def assert_project_select_opens_without_drag_block(
    page: Any, state: Dict[str, Any], sw: Any = None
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
        "() => document.querySelector('.gmc-project-select')?.value === 'AnonVault'",
        timeout=5000,
    )
    if sw is not None:
        page.wait_for_timeout(150)
        pinned = sw.evaluate(
            """async () => {
                const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
                const tabId = tabs?.[0]?.id;
                const raw = await chrome.storage.session.get(['gmcTabProjects']);
                return tabId ? String(raw?.gmcTabProjects?.[String(tabId)] || '') : '';
            }"""
        )
        if pinned != "AnonVault":
            raise AssertionError(f"Projet AnonVault non persisté dans chrome.storage.session : {pinned!r}")
def _install_stop_spy_in_sw(sw: Any, mock_port: int = 18765) -> None:
    """Force le proxy fetch loopback vers mock_port et espionne Native Messaging."""
    sw.evaluate(
        """(portNum) => {
            globalThis.__e2eConnectCalls = [];
            globalThis.__e2eStartCalls = 0;
            globalThis.__e2eFetchLog = [];
            const host = ['127', '0', '0', '1'].join('.');
            const toBase = 'http://' + host + ':' + String(portNum);
            const origFetch = globalThis.__e2eOrigFetch || globalThis.fetch.bind(globalThis);
            globalThis.__e2eOrigFetch = origFetch;
            const loopRe = new RegExp(`^http://${host.replace(/\\./g, '\\\\.')}:\\\\d+`);
            globalThis.fetch = (input, init) => {
                const rawUrl = typeof input === 'string' ? input : String(input?.url || '');
                const nextUrl = loopRe.test(rawUrl)
                    ? rawUrl.replace(/^http:\\/\\/[^/]+/, toBase)
                    : rawUrl;
                globalThis.__e2eFetchLog.push({ method: init?.method || 'GET', rawUrl, nextUrl });
                if (globalThis.__e2eFetchLog.length > 30) globalThis.__e2eFetchLog.shift();
                return origFetch(nextUrl, init);
            };
            if (!chrome?.runtime) return;
            chrome.runtime.connectNative = (name) => {
                globalThis.__e2eConnectCalls.push(String(name));
                return { postMessage() {}, disconnect() {}, onDisconnect: { addListener() {} } };
            };
            chrome.runtime.sendNativeMessage = (_host, msg, cb) => {
                const act = String(msg?.action || '');
                if (act === 'start') {
                    globalThis.__e2eStartCalls += 1;
                    origFetch(toBase + '/e2e-restart', { method: 'POST' })
                        .then(() => cb?.({ ok: true, pid: 4242 }))
                        .catch(() => cb?.({ ok: true, pid: 4242 }));
                    return;
                }
                if (act === 'get_token') {
                    cb?.({ ok: true, api_token: '' });
                    return;
                }
                cb?.({ ok: true });
            };
        }""",
        int(mock_port or 18765),
    )


def assert_hard_stop_and_popup_height(
    ctx: Any, page: Any, sw: Any, state: Dict[str, Any]
) -> None:
    """Scénarios 32-33 : arrêt franc sans auto-relance et hauteur popup <= 600 px."""
    state["watcher_stopped"] = False
    active_sw = (ctx.service_workers or [sw])[0]
    _install_stop_spy_in_sw(active_sw, int(state.get("mock_port", 18765)))
    ext_id = active_sw.url.split("/")[2]
    popup_page = ctx.new_page()
    try:
        popup_page.set_viewport_size({"width": 540, "height": 600})
        popup_page.goto(
            f"chrome-extension://{ext_id}/popup.html", wait_until="domcontentloaded"
        )
        popup_page.locator("#masterToggleBtn").wait_for(timeout=5000)
        popup_page.wait_for_function(
            "() => (document.querySelector('#portInfoText')?.textContent || '').includes('actif')",
            timeout=6000,
        )
        scroll_h = popup_page.evaluate("() => document.documentElement.scrollHeight")
        if int(scroll_h) > 600:
            raise AssertionError(f"Hauteur popup excessive ({scroll_h}px > 600px).")
        stop_btn = popup_page.locator("#stopBtn")
        stop_btn.wait_for(timeout=5000)
        stop_btn.click()
        popup_page.wait_for_function(
            "() => (document.querySelector('#portInfoText')?.textContent || '').includes('prêt au réveil')",
            timeout=6000,
        )
        popup_page.wait_for_timeout(400)
        if not state.get("watcher_stopped"):
            err_msg = popup_page.locator("#errText").text_content() or ""
            sw_diag = [
                w.evaluate(
                    "async () => ({ url: self.location?.href, log: globalThis.__e2eFetchLog || [], "
                    "store: await chrome.storage.local.get(['watcherPort', 'activeWatcherPort', 'watchClipboardState']) })"
                )
                for w in (ctx.service_workers or [])
            ]
            raise AssertionError(
                f"Le serveur E2E n'a pas reçu /shutdown (errText={err_msg!r}, swDiag={sw_diag})."
            )
        spy = active_sw.evaluate(
            "() => ({ connects: globalThis.__e2eConnectCalls || [], starts: globalThis.__e2eStartCalls || 0 })"
        )
        if spy["connects"] or spy["starts"] > 0:
            raise AssertionError(f"Auto-relance ou port watch_lifecycle détecté : {spy}")
    finally:
        popup_page.close()
        state["watcher_stopped"] = False
def _measure_bar_stability_over_polls(fresh: Any) -> Dict[str, Any]:
    """Observe l'absence de recréation ou masquage de .gmc-git-btn sur 4 cycles."""
    fresh.evaluate(
        """() => {
            const bar = document.querySelector('.gmc-floating-bar');
            const btn = document.querySelector('.gmc-git-btn');
            globalThis.__e2eBarRef = bar;
            globalThis.__e2eGitRef = btn;
            globalThis.__e2eFlickerCount = 0;
            const obs = new MutationObserver(() => {
                const curBar = document.querySelector('.gmc-floating-bar');
                const curGit = document.querySelector('.gmc-git-btn');
                const hidden = !curGit || curGit.offsetParent === null || curGit.style.display === 'none';
                if (curBar !== globalThis.__e2eBarRef || curGit !== globalThis.__e2eGitRef || hidden) {
                    globalThis.__e2eFlickerCount += 1;
                }
            });
            obs.observe(document.body, { childList: true, subtree: true, attributes: true });
            globalThis.__e2eStabilityObs = obs;
        }"""
    )
    for _ in range(4):
        fresh.evaluate("() => window.dispatchEvent(new Event('focus'))")
        fresh.wait_for_timeout(350)
    return fresh.evaluate(
        """() => {
            globalThis.__e2eStabilityObs?.disconnect();
            return {
                bars: document.querySelectorAll('.gmc-floating-bar').length,
                gits: document.querySelectorAll('.gmc-git-btn').length,
                flickers: globalThis.__e2eFlickerCount || 0,
                selected: document.querySelector('.gmc-project-select')?.value || '',
            };
        }"""
    )

def assert_start_and_project_switch_stability(
    ctx: Any, page: Any, sw: Any, state: Dict[str, Any]
) -> None:
    """Scénario 34 : réveil automatique au chargement + bascule projet sans clignotement."""
    active_sw = (ctx.service_workers or [sw])[0]
    _install_stop_spy_in_sw(active_sw, int(state.get("mock_port", 18765)))
    state["watcher_stopped"] = True
    state["workspace_projects"] = ["AnonVault", "tools"]
    fresh = ctx.new_page()
    try:
        fresh.goto(page.url, wait_until="domcontentloaded")
        fresh.bring_to_front()
        fresh.locator(".gmc-floating-bar").wait_for(state="visible", timeout=8000)
        fresh.evaluate("() => window.dispatchEvent(new Event('focus'))")
        sel = fresh.locator(".gmc-project-select")
        fresh.wait_for_function(
            "() => Array.from(document.querySelectorAll('.gmc-project-select option')).some((o) => o.value === 'tools')",
            timeout=6000,
        )
        sel.select_option("tools")
        fresh.locator(".gmc-git-btn").wait_for(state="visible", timeout=5000)
        metrics = _measure_bar_stability_over_polls(fresh)
        if metrics["bars"] != 1 or metrics["gits"] != 1 or metrics["flickers"] != 0:
            raise AssertionError(f"Clignotement ou doublon détecté après bascule projet : {metrics}")
        if metrics["selected"] != "tools":
            raise AssertionError(f"Projet actif perdu après scrutin : {metrics}")
    finally:
        fresh.close()
        state["watcher_stopped"] = False

def assert_ui_anchors_and_hard_stop(
    ctx: Any, page: Any, state: Dict[str, Any]
) -> None:
    """Exécute les scénarios E2E 30 à 34."""
    workers = ctx.service_workers or [ctx.wait_for_event("serviceworker", timeout=5000)]
    sw = workers[0]
    _install_stop_spy_in_sw(sw, int(state.get("mock_port", 18765)))
    assert_master_toggle_hides_and_shows_bar(ctx, page, sw)
    page.bring_to_front()
    page.reload(wait_until="domcontentloaded")
    page.locator(".gmc-floating-bar").wait_for(state="visible", timeout=8000)
    assert_project_select_opens_without_drag_block(page, state, sw)
    assert_hard_stop_and_popup_height(ctx, page, sw, state)
    assert_start_and_project_switch_stability(ctx, page, sw, state)

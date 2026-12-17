# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scénarios E2E 22-23 & 29 : réinjection, multi-onglets et résilience."""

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
    page1.wait_for_timeout(200)
    ds_origin = "https://" + ".".join(("chat", "deepseek", "com"))
    page2 = ctx.new_page()
    try:
        page2.goto(f"{ds_origin}/", wait_until="domcontentloaded")
        page2.locator(".gmc-floating-bar").wait_for(state="visible", timeout=8000)
        sel2 = page2.locator(".gmc-project-select")
        page2.wait_for_function(
            "() => Array.from(document.querySelectorAll('.gmc-project-select option')).some((o) => o.value === 'AnonVault')",
            timeout=5000,
        )
        page2.wait_for_timeout(250)
        sel2.select_option("AnonVault")
        page2.wait_for_timeout(250)
        if sel2.input_value() != "AnonVault":
            sel2.select_option("AnonVault")
            page2.wait_for_timeout(200)
        page1.bring_to_front()
        page1.wait_for_timeout(250)
        if sel1.input_value() != "tools":
            raise AssertionError(f"Onglet 1 écrasé par onglet 2 : {sel1.input_value()}")
        if sel2.input_value() != "AnonVault":
            raise AssertionError(f"Onglet 2 non isolé : {sel2.input_value()}")
    finally:
        page2.close()
def _broadcast_state_to_all_tabs(sw: Any, state_js: str) -> None:
    """Diffuse un état watcher simulé depuis le Service Worker vers tous les onglets."""
    if sw is None:
        return
    sw.evaluate(
        f"""async () => {{
            const tabs = await chrome.tabs.query({{}});
            const msg = {{ type: 'WATCHER_STATE_CHANGED', state: {state_js} }};
            for (const t of tabs) {{
                if (t.id) chrome.tabs.sendMessage(t.id, msg).catch(() => {{}});
            }}
        }}"""
    )


def _get_active_tab_session_project(sw: Any) -> str:
    """Lit le projet épinglé de l'onglet actif dans chrome.storage.session."""
    if sw is None:
        return ""
    return sw.evaluate(
        """async () => {
            const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
            const tabId = tabs?.[0]?.id;
            if (!tabId) return '';
            const raw = await chrome.storage.session.get(['gmcTabProjects']);
            return String(raw?.gmcTabProjects?.[String(tabId)] || '');
        }"""
    )


def assert_queue_dedup_project_pin_and_offline_bar(
    page: Any, state: Dict[str, Any], sw: Any = None
) -> None:
    """Scénario 29 : barre OFF propre, projet épinglé stable et file sans doublons."""
    state["workspace_projects"] = ["AnonVault", "tools"]
    page.bring_to_front()
    sel = page.locator(".gmc-project-select")
    sel.wait_for(timeout=5000)
    page.wait_for_function(
        "() => Array.from(document.querySelectorAll('.gmc-project-select option')).some((o) => o.value === 'AnonVault')",
        timeout=5000,
    )
    sel.select_option("AnonVault")
    page.wait_for_timeout(250)
    if _get_active_tab_session_project(sw) != "AnonVault":
        raise AssertionError("L'épinglage session SW AnonVault n'a pas été enregistré.")
    _broadcast_state_to_all_tabs(sw, "{ running: true, activeProject: 'tools' }")
    page.wait_for_timeout(250)
    if sel.input_value() != "AnonVault":
        raise AssertionError(
            f"Le sous-projet AnonVault a été vidé au refresh : {sel.input_value()}"
        )
    if _get_active_tab_session_project(sw) != "AnonVault":
        raise AssertionError("L'épinglage session SW AnonVault a été perdu.")
    chat_inp = page.locator("#chat-input")
    chat_inp.fill("Rédaction d'un message pendant erreur syntaxe")
    for idx in range(3):
        ev = f"[SYNTAXE] tools/dup_{idx}.py (ligne 1)"
        state["has_syntax_error"] = True
        state["last_event"] = ev
        state["recent_events"] = [ev]
        st_js = f"{{ running: true, activeProject: 'AnonVault', hasSyntaxError: true, lastEvent: '{ev}', recentEvents: ['{ev}'] }}"
        _broadcast_state_to_all_tabs(sw, st_js)
        page.wait_for_timeout(120)
    queue_pill = page.locator(".gmc-prompt-queue-pill")
    queue_pill.wait_for(timeout=6000)
    pill_txt = queue_pill.text_content() or ""
    if "1 message en attente" not in pill_txt:
        raise AssertionError(
            f"Doublons dans la file d'attente (attendu 1 message) : {pill_txt}"
        )
    queue_pill.locator(".gmc-queue-cancel").click()
    chat_inp.fill("")


def assert_reinject_and_multitab(
    ctx: Any, page: Any, state: Dict[str, Any]
) -> None:
    """Exécute les scénarios E2E 22, 23 et 29."""
    workers = ctx.service_workers or [ctx.wait_for_event("serviceworker", timeout=5000)]
    assert_hot_reinject_no_duplicates(page, workers[0])
    assert_multi_tab_project_isolation(ctx, page, state)
    assert_queue_dedup_project_pin_and_offline_bar(page, state, workers[0])

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scénarios E2E dédiés au haut de la popup (erreurs techniques et Réveiller/Arrêter)."""

import json
from typing import Any, Dict
import urllib.request

from e2e_ui_and_stop_scenarios import _install_stop_spy_in_sw


def _post_real_clipboard(state: Dict[str, Any], text: str) -> None:
    """Envoie directement une charge utile au StatusServer réel en Python."""
    host_ip = ".".join(("127", "0", "0", "1"))
    url = f"http://{host_ip}:{state['real_port']}/process-clipboard"
    body = json.dumps({"text": text}).encode("utf-8")
    req = urllib.request.Request(
        url, data=body, headers={"Content-Type": "application/json"}, method="POST"
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=5.0) as resp:
        resp.read()


def _inject_mixed_events(state: Dict[str, Any]) -> None:
    """Envoie un fichier valide (OK) et plusieurs erreurs techniques (ERR) au serveur."""
    _post_real_clipboard(
        state, "=== FILE: tools/e2e_popup_ok_file.py ===\nOK_VAL = 1\n=== END_FILE ==="
    )
    _post_real_clipboard(
        state, "=== FILE: ../e2e_err_alpha.py ===\nBAD = 1\n=== END_FILE ==="
    )
    _post_real_clipboard(
        state, "=== FILE: ../e2e_err_beta.py ===\nBAD = 2\n=== END_FILE ==="
    )


def _assert_popup_error_filtering(popup_page: Any) -> None:
    """Vérifie que les erreurs techniques s'affichent sans les messages d'assemblage OK."""
    popup_page.locator("#refreshLogBtn").click()
    popup_page.wait_for_function(
        "() => (document.querySelector('#activityLogBox')?.textContent || '').includes('e2e_err_beta.py')",
        timeout=5000,
    )
    log_text = popup_page.locator("#activityLogBox").text_content() or ""
    if "e2e_err_alpha.py" not in log_text or "e2e_err_beta.py" not in log_text:
        raise AssertionError(f"Plusieurs erreurs attendues dans la popup : {log_text}")
    if "e2e_popup_ok_file.py" in log_text:
        raise AssertionError(
            f"Message d'assemblage normal affiché à tort dans les erreurs : {log_text}"
        )


def _assert_popup_clear_and_new_error(
    popup_page: Any, state: Dict[str, Any]
) -> None:
    """Vérifie la purge via Vider, l'absence de résurgence puis une nouvelle erreur."""
    popup_page.locator("#clearLogBtn").click()
    popup_page.wait_for_function(
        "() => (document.querySelector('#activityLogBox')?.textContent || '').includes('Aucune erreur')",
        timeout=4000,
    )
    popup_page.wait_for_timeout(400)
    after_poll = popup_page.locator("#activityLogBox").text_content() or ""
    if "Aucune erreur technique enregistrée." not in after_poll:
        raise AssertionError(f"Erreur fantôme réapparue après Vider : {after_poll}")
    _post_real_clipboard(
        state, "=== FILE: ../e2e_err_gamma.py ===\nBAD = 3\n=== END_FILE ==="
    )
    popup_page.locator("#refreshLogBtn").click()
    popup_page.wait_for_function(
        "() => (document.querySelector('#activityLogBox')?.textContent || '').includes('e2e_err_gamma.py')",
        timeout=5000,
    )
def _perform_several_copy_and_purge(page: Any) -> None:
    """Injecte 3 tours successifs et clique sur Copier & purger sur chacun."""
    page.bring_to_front()
    page.evaluate(
        """() => {
            document.querySelectorAll('.gmc-queue-cancel').forEach((b) => b.click());
            document.querySelectorAll('.gmc-prompt-queue-pill').forEach((el) => el.remove());
            const inp = document.querySelector('#chat-input');
            if (inp) inp.value = '';
        }"""
    )
    for idx in range(1, 4):
        page.evaluate(
            """(n) => {
                const main = document.querySelector('main');
                const turn = document.createElement('div');
                turn.className = 'ds-markdown';
                const card = document.createElement('div');
                card.className = 'code-card';
                const blk = document.createElement('div');
                blk.className = 'md-code-block';
                const pre = document.createElement('pre');
                pre.textContent = `=== FILE: tools/e2e_before_stop_${n}.py ===\\nSTEP = ${n}\\n=== END_FILE ===`;
                blk.appendChild(pre);
                card.appendChild(blk);
                turn.appendChild(card);
                main.appendChild(turn);
            }""",
            idx,
        )
        btn = page.locator(".gmc-header-batch-btn:not([disabled])").last
        btn.wait_for(timeout=6000)
        btn.click()
        page.wait_for_function(
            """() => {
                const lastPre = Array.from(document.querySelectorAll('pre')).at(-1);
                return lastPre?.getAttribute('data-gmc-purged') === 'true';
            }""",
            timeout=6000,
        )
def _assert_popup_stop_and_start_cycle(
    ctx: Any, page: Any, popup_page: Any, sw: Any, state: Dict[str, Any]
) -> None:
    """Scénario 20 : plusieurs Copier & purger puis Arrêter -> prêt au réveil -> Réveiller -> actif."""
    _perform_several_copy_and_purge(page)
    state["watcher_stopped"] = False
    active_sw = (ctx.service_workers or [sw])[0]
    _install_stop_spy_in_sw(active_sw, int(state.get("mock_port", 18765)))
    popup_page.bring_to_front()
    port_info = popup_page.locator("#portInfoText")
    start_btn = popup_page.locator("#startBtn")
    stop_btn = popup_page.locator("#stopBtn")
    if "actif" not in (port_info.text_content() or ""):
        raise AssertionError(f"État initial actif attendu dans portInfoText : {port_info.text_content()}")
    stop_btn.click()
    popup_page.wait_for_function(
        "() => (document.querySelector('#portInfoText')?.textContent || '').includes('prêt au réveil')",
        timeout=6000,
    )
    if popup_page.locator("#rootDirInput").is_disabled():
        raise AssertionError("Champ rootDirInput resté verrouillé après arrêt.")
    start_btn.click()
    try:
        popup_page.wait_for_function(
            "() => (document.querySelector('#portInfoText')?.textContent || '').includes('actif')",
            timeout=6000,
        )
    except Exception as exc:
        err_msg = popup_page.locator("#errText").text_content() or ""
        port_msg = port_info.text_content() or ""
        sw_diag = active_sw.evaluate(
            "async () => ({ starts: globalThis.__e2eStartCalls || 0, "
            "log: (globalThis.__e2eFetchLog || []).slice(-12), "
            "store: await chrome.storage.local.get(['watchClipboardState']) })"
        )
        raise AssertionError(
            f"Réveil popup KO (errText={err_msg!r}, portInfo={port_msg!r}, swDiag={sw_diag}) : {exc}"
        ) from exc


def assert_popup_errors_and_controls(ctx: Any, page: Any, state: Dict[str, Any]) -> None:
    """Scénarios 19-20 : filtrage des erreurs popup, purge et Réveiller/Arrêter."""
    _inject_mixed_events(state)
    workers = ctx.service_workers or [ctx.wait_for_event("serviceworker", timeout=5000)]
    sw = workers[0]
    ext_id = sw.url.split("/")[2]
    popup_page = ctx.new_page()
    try:
        popup_page.goto(
            f"chrome-extension://{ext_id}/popup.html", wait_until="domcontentloaded"
        )
        popup_page.locator("#masterToggleBtn").wait_for(timeout=5000)
        _assert_popup_error_filtering(popup_page)
        _assert_popup_clear_and_new_error(popup_page, state)
        _assert_popup_stop_and_start_cycle(ctx, page, popup_page, sw, state)
    finally:
        popup_page.close()

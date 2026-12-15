# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scénarios E2E dédiés au haut de la popup (erreurs techniques et Arrêter/Démarrer)."""

import json
from typing import Any, Dict
import urllib.request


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
    popup_page.wait_for_timeout(2700)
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
def _mock_sw_native_lifecycle(sw: Any, state: Dict[str, Any]) -> None:
    """Simule Native Messaging start/get_token dans le Service Worker."""
    state["watcher_stopped"] = False
    sw.evaluate(
        """() => {
            if (!chrome?.runtime) return;
            const base = 'http://' + ['127', '0', '0', '1'].join('.') + ':18765';
            chrome.runtime.sendNativeMessage = (_host, msg, cb) => {
                const act = String(msg?.action || '');
                if (act === 'start') {
                    fetch(base + '/e2e-restart', { method: 'POST' })
                        .then(() => cb?.({ ok: true, pid: 4242 }))
                        .catch((e) => cb?.({ ok: false, error: String(e) }));
                    return;
                }
                if (act === 'get_token') {
                    cb?.({ ok: true, api_token: '' });
                    return;
                }
                cb?.({ ok: true });
            };
        }"""
    )


def _assert_popup_stop_and_start_cycle(
    page: Any, popup_page: Any, sw: Any, state: Dict[str, Any]
) -> None:
    """Scénario 20 : plusieurs Copier & purger puis Arrêter -> Arrêté -> Démarrer -> Actif."""
    _perform_several_copy_and_purge(page)
    popup_page.bring_to_front()
    _mock_sw_native_lifecycle(sw, state)
    badge = popup_page.locator("#badge")
    start_btn = popup_page.locator("#startBtn")
    stop_btn = popup_page.locator("#stopBtn")
    if "Actif" not in (badge.text_content() or "") or stop_btn.is_disabled():
        raise AssertionError("État initial Actif ou bouton Arrêter inactif inattendu.")
    stop_btn.click()
    popup_page.wait_for_function(
        "() => (document.querySelector('#badge')?.textContent || '').includes('Arrêté')",
        timeout=6000,
    )
    if start_btn.is_disabled() or not stop_btn.is_disabled():
        raise AssertionError("Boutons Démarrer/Arrêter incohérents après arrêt.")
    if popup_page.locator("#rootDirInput").is_disabled():
        raise AssertionError("Champ rootDirInput resté verrouillé après arrêt.")
    start_btn.click()
    popup_page.wait_for_function(
        "() => (document.querySelector('#badge')?.textContent || '').includes('Actif')",
        timeout=6000,
    )
    if not start_btn.is_disabled() or stop_btn.is_disabled():
        raise AssertionError("Boutons Démarrer/Arrêter incohérents après redémarrage.")


def assert_popup_errors_and_controls(ctx: Any, page: Any, state: Dict[str, Any]) -> None:
    """Scénarios 19-20 : filtrage des erreurs popup, purge et Arrêter/Démarrer."""
    _inject_mixed_events(state)
    workers = ctx.service_workers or [ctx.wait_for_event("serviceworker", timeout=5000)]
    sw = workers[0]
    ext_id = sw.url.split("/")[2]
    popup_page = ctx.new_page()
    try:
        popup_page.goto(
            f"chrome-extension://{ext_id}/popup.html", wait_until="domcontentloaded"
        )
        popup_page.locator("#badge").wait_for(timeout=5000)
        _assert_popup_error_filtering(popup_page)
        _assert_popup_clear_and_new_error(popup_page, state)
        _assert_popup_stop_and_start_cycle(page, popup_page, sw, state)
    finally:
        popup_page.close()

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scénarios E2E 24-28 : blocage tests [ATTENTE], Fix OFF, Alt+S, Consignes et rejet."""

import json
import time
from typing import Any, Dict
import urllib.request

def _reset_real_assembler_state(state: Dict[str, Any]) -> None:
    """Envoie un fichier valide au serveur réel pour remettre l'état à [OK]."""
    state["has_syntax_error"] = False
    state["last_event"] = None
    state["recent_events"] = []
    host_ip = ".".join(("127", "0", "0", "1"))
    url = f"http://{host_ip}:{state['real_port']}/process-clipboard"
    payload = "=== FILE: tools/e2e_features_reset.py ===\nRESET = True\n=== END_FILE ==="
    req = urllib.request.Request(
        url,
        data=json.dumps({"text": payload}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=5.0) as resp:
        resp.read()

def _inject_single_part(page: Any, header: str, body: str) -> None:
    """Injecte un bloc FILE_PART dans main et clique sur Copier & purger."""
    page.evaluate(
        """([hdr, code]) => {
            document.querySelector('.gmc-prompt-queue-pill .gmc-queue-cancel')?.click();
            document.querySelectorAll('.gmc-prompt-queue-pill').forEach((el) => el.remove());
            const main = document.querySelector('main');
            const turn = document.createElement('div');
            turn.className = 'ds-markdown';
            const card = document.createElement('div');
            card.className = 'code-card';
            const blk = document.createElement('div');
            blk.className = 'md-code-block';
            const pre = document.createElement('pre');
            pre.textContent = `=== FILE_PART: ${hdr} ===\\n${code}\\n=== END_FILE ===`;
            blk.appendChild(pre);
            card.appendChild(blk);
            turn.appendChild(card);
            main.appendChild(turn);
        }""",
        [header, body],
    )
    page.wait_for_function(
        """() => {
            const lastPre = Array.from(document.querySelectorAll('pre')).at(-1);
            return lastPre?.getAttribute('data-gmc-processed') === 'true';
        }""",
        timeout=6000,
    )
    btn = page.locator(".gmc-header-batch-btn:not([disabled])").last
    btn.wait_for(timeout=6000)
    btn.click(force=True)
    page.wait_for_function(
        """() => {
            const lastPre = Array.from(document.querySelectorAll('pre')).at(-1);
            return lastPre?.getAttribute('data-gmc-purged') === 'true';
        }""",
        timeout=6000,
    )

def assert_tests_blocked_while_pending_file(
    page: Any, state: Dict[str, Any]
) -> None:
    """Scénario 24 : bouton tests désactivé en [ATTENTE] puis réactivé au [COMPLET]."""
    _reset_real_assembler_state(state)
    page.bring_to_front()
    page.evaluate("() => window.dispatchEvent(new Event('focus'))")
    page.wait_for_function(
        "() => !document.querySelector('.gmc-tests-btn')?.disabled",
        timeout=6000,
    )
    _inject_single_part(page, "tools/e2e_pending_lock.py | 1/2", "PART_A = 1")
    page.wait_for_function(
        "() => Boolean(document.querySelector('.gmc-tests-btn')?.disabled)",
        timeout=6000,
    )
    _inject_single_part(page, "tools/e2e_pending_lock.py | 2/2", "PART_B = 2")
    page.wait_for_function(
        "() => !document.querySelector('.gmc-tests-btn')?.disabled",
        timeout=6000,
    )
    if page.locator(".gmc-tests-btn").is_disabled():
        raise AssertionError("Bouton tests resté désactivé après [COMPLET].")

def _drain_composer_and_queue(page: Any) -> None:
    """Annule la file d'attente et vide le champ de saisie."""
    page.evaluate(
        """() => {
            document.querySelectorAll('.gmc-queue-cancel').forEach((b) => b.click());
            document.querySelectorAll('.gmc-prompt-queue-pill').forEach((el) => el.remove());
            const inp = document.querySelector('#chat-input');
            if (inp) inp.value = '';
        }"""
    )

def assert_fix_off_and_alt_s_shortcut(
    page: Any, state: Dict[str, Any]
) -> None:
    """Scénario 25 : préférence Fix OFF ignore [SYNTAXE], puis Alt+S insère Continue."""
    fix_btn = page.locator(".gmc-auto-syntax-btn")
    fix_btn.wait_for(timeout=5000)
    if "Fix ON" in (fix_btn.text_content() or ""):
        fix_btn.click()
    if "Fix OFF" not in (fix_btn.text_content() or ""):
        raise AssertionError("Bascule ⚡ Fix OFF non appliquée.")
    page.wait_for_timeout(300)
    _drain_composer_and_queue(page)
    chat_inp = page.locator("#chat-input")
    state["has_syntax_error"] = True
    state["last_event"] = "[SYNTAXE] tools/e2e_fix_off.py (ligne 1)"
    state["recent_events"] = [state["last_event"]]
    page.evaluate("() => window.dispatchEvent(new Event('focus'))")
    page.wait_for_function(
        "() => (document.querySelector('.gmc-global-event-pill')?.textContent || '').includes('[SYNTAXE]')",
        timeout=5000,
    )
    if (chat_inp.input_value() or "").strip() != "":
        raise AssertionError("Auto-fix déclenché malgré ⚡ Fix OFF.")
    state["has_syntax_error"] = False
    state["last_event"] = None
    state["recent_events"] = []
    page.evaluate("() => window.dispatchEvent(new Event('focus'))")
    page.wait_for_function(
        "() => !(document.querySelector('.gmc-global-event-pill')?.textContent || '').includes('[SYNTAXE]')",
        timeout=5000,
    )
    fix_btn.click()
    page.wait_for_timeout(150)
    _drain_composer_and_queue(page)
    page.keyboard.press("Alt+s")
    page.wait_for_function(
        "() => (document.querySelector('#chat-input')?.value || '').includes('Continue')",
        timeout=5000,
    )
    _drain_composer_and_queue(page)

def assert_consignes_menu_inserts_without_submit(page: Any) -> None:
    """Scénario 26 : menu Consignes insère le texte dans le champ sans envoyer."""
    cons_btn = page.locator(".gmc-composer-consignes")
    cons_btn.wait_for(timeout=5000)
    cons_btn.click()
    menu = page.locator(".gmc-consignes-menu")
    menu.wait_for(timeout=5000)
    first_item = menu.locator(".gmc-consignes-item").first
    first_item.wait_for(timeout=4000)
    first_item.click()
    page.wait_for_function(
        "() => (document.querySelector('#chat-input')?.value || '').length > 15",
        timeout=5000,
    )
    page.locator("#chat-input").fill("")

def assert_status_stability_and_immediate_block_reject(
    page: Any, state: Dict[str, Any]
) -> None:
    """Scénarios 27-28 : barre flottante stable sous latence et rejet [BLOQUÉ] rapide."""
    page.locator(".gmc-floating-bar").wait_for(state="visible", timeout=6000)
    state["status_delay_sec"] = 0.55
    try:
        for _ in range(3):
            page.evaluate("() => window.dispatchEvent(new Event('focus'))")
            page.wait_for_timeout(200)
            if not page.locator(".gmc-floating-bar").is_visible():
                raise AssertionError("Barre flottante masquée pendant latence /status.")
    finally:
        state["status_delay_sec"] = 0.0
    page.evaluate(
        """() => {
            const main = document.querySelector('main');
            const turn = document.createElement('div');
            turn.className = 'ds-markdown';
            const card = document.createElement('div');
            card.className = 'code-card';
            const blk = document.createElement('div');
            blk.className = 'md-code-block';
            const pre = document.createElement('pre');
            pre.textContent = '=== FILE: projet_inconnu_xyz/demo.py ===\\nx = 1\\n=== END_FILE ===';
            blk.appendChild(pre);
            card.appendChild(blk);
            turn.appendChild(card);
            main.appendChild(turn);
        }"""
    )
    page.wait_for_function(
        "() => Array.from(document.querySelectorAll('pre')).at(-1)?.getAttribute('data-gmc-processed') === 'true'",
        timeout=5000,
    )
    btn = page.locator(".gmc-header-batch-btn:not([disabled])").last
    t0 = time.monotonic()
    btn.evaluate("el => el.click()")
    page.wait_for_function(
        "() => (Array.from(document.querySelectorAll('.gmc-header-batch-btn')).at(-1)?.textContent || '').includes('⚠️')",
        timeout=1500,
    )
    elapsed_ms = (time.monotonic() - t0) * 1000
    if elapsed_ms >= 1500:
        raise AssertionError(f"Rejet [BLOQUÉ] trop lent ({elapsed_ms:.0f} ms >= 1500 ms).")
    purged_attr = page.evaluate(
        "() => Array.from(document.querySelectorAll('pre')).at(-1)?.getAttribute('data-gmc-purged')"
    )
    if purged_attr == "true":
        raise AssertionError("Un bloc rejeté [BLOQUÉ] ne doit pas être purgé du DOM.")

def assert_extended_e2e_features(page: Any, state: Dict[str, Any]) -> None:
    """Exécute les scénarios E2E 24 à 28."""
    assert_tests_blocked_while_pending_file(page, state)
    assert_fix_off_and_alt_s_shortcut(page, state)
    assert_consignes_menu_inserts_without_submit(page)
    assert_status_stability_and_immediate_block_reject(page, state)

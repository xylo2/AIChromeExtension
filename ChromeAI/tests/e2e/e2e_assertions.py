# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Assertions et diagnostics détaillés des 11 scénarios E2E Chromium pour ChromeAI."""

from pathlib import Path
from typing import Any, Callable, Dict, List

FAILURE_SCREENSHOT: Path = (
    Path(__file__).resolve().parents[3] / ".watch_clipboard" / "e2e_last_failure.png"
)

def _collect_dom_diagnostics(page: Any, console_errors: List[str]) -> str:
    """Capture une capture d'écran et résume l'état réel du DOM et de la console."""
    try:
        FAILURE_SCREENSHOT.parent.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(FAILURE_SCREENSHOT))
        shot_info = f"Capture sauvegardée : {FAILURE_SCREENSHOT}"
    except Exception as shot_err:
        shot_info = f"Capture impossible : {shot_err}"
    try:
        dom_snap = page.evaluate("""() => ({
            statusPill: document.querySelector('.gmc-global-status-pill')?.textContent || '<absent>',
            eventPill: document.querySelector('.gmc-global-event-pill')?.textContent || '<absent>',
            openPanels: Array.from(document.querySelectorAll('.gmc-git-panel')).map((p) => p.className),
            missingPromptAlert: document.querySelector('.gmc-missing-prompt-panel')?.textContent?.trim() || '',
            chatInputValue: document.querySelector('#chat-input')?.value ?? '<absent>',
            queuePill: document.querySelector('.gmc-prompt-queue-pill')?.textContent || '',
        })""")
    except Exception as dom_err:
        dom_snap = {"error": str(dom_err)}
    err_lines = console_errors[-5:] if console_errors else ["aucune"]
    return (
        f"\n  • État DOM : {dom_snap}"
        f"\n  • Erreurs console/JS : {err_lines}"
        f"\n  • {shot_info}"
    )

def _run_step(page: Any, step_name: str, console_errors: List[str], fn: Callable[[], None]) -> None:
    """Exécute une étape E2E et enrichit toute exception avec le contexte DOM et capture."""
    try:
        fn()
    except Exception as exc:
        diag = _collect_dom_diagnostics(page, console_errors)
        raise AssertionError(f"[ÉCHEC {step_name}] {exc}{diag}") from exc

def assert_blocks_spill_and_file_req(page: Any, state: Dict[str, Any]) -> None:
    """Scénarios 1-3 : barre flottante, regroupement, débordement rouge et fichiers cités."""
    page.bring_to_front()
    page.evaluate("() => document.querySelector('form.composer-box')?.addEventListener('submit', (e) => e.preventDefault())")
    page.locator(".gmc-global-status-pill.online").wait_for(timeout=10000)
    group_rows = page.locator(".gmc-group-row")
    if group_rows.count() == 0:
        page.wait_for_timeout(1200)
    if group_rows.count() == 0:
        page.reload(wait_until="domcontentloaded")
        page.evaluate("() => document.querySelector('form.composer-box')?.addEventListener('submit', (e) => e.preventDefault())")
    group_rows.first.wait_for(timeout=8000)
    if group_rows.count() != 2:
        raise AssertionError(f"Regroupement attendu de 2 blocs, obtenu : {group_rows.count()}")
    if page.locator(".gmc-row-spilled").count() < 1:
        raise AssertionError("Débordement hors bloc (.gmc-row-spilled) non détecté.")
    req_btn = page.locator(".gmc-file-req-btn").first
    req_btn.wait_for(timeout=6000)
    req_btn.click()
    page.wait_for_timeout(250)
    if not state["resolved_requests"]:
        raise AssertionError("Bouton '📎 Joindre' cliqué sans appel POST /resolve-requested-files.")
def assert_cycle_and_dom_purge(page: Any, state: Dict[str, Any]) -> None:
    """Scénario 4 : Cycle ON, copie/purge DOM et insertion Continue."""
    page.locator(".gmc-auto-test-btn").click()
    batch_btn = page.locator(".gmc-header-batch-btn").first
    batch_btn.wait_for(timeout=6000)
    batch_btn.click()
    page.wait_for_selector("pre[data-gmc-purged='true']", state="attached", timeout=5000)
    if page.locator("pre[data-gmc-purged='true']").count() != 2:
        raise AssertionError("Purge DOM attendue sur les 2 blocs regroupés.")
    joined = "\n".join(state["clipboard_payloads"])
    if "return 1" not in joined or "e2e_browser_ok.py" not in joined:
        raise AssertionError("Code débordé ou second bloc absent du payload envoyé.")
    page.wait_for_function(
        "() => (document.querySelector('#chat-input')?.value || '').includes('Continue')",
        timeout=7000,
    )
    page.locator(".gmc-auto-test-btn").click()
    test_panel = page.locator(".gmc-test-output-panel")
    if test_panel.count() > 0:
        test_panel.locator(".gmc-git-btn-close").click()

def assert_history_and_git_panels(page: Any, state: Dict[str, Any]) -> None:
    """Scénarios 5-7 : popin suivi + verrou 🔒, panneau Git Diff et Commit."""
    page.locator(".gmc-global-event-pill").click()
    hist_panel = page.locator(".gmc-event-history-panel")
    hist_panel.wait_for(timeout=5000)
    hist_panel.locator(".gmc-event-action-btn").last.click()
    page.wait_for_timeout(250)
    if not state["locked_files"]:
        raise AssertionError("Verrouillage manuel 🔒 depuis Suivi d'assemblage non déclenché.")
    hist_panel.locator(".gmc-git-panel-actions button").last.click()

    page.locator(".gmc-git-btn").click()
    diff_btn = page.locator(".gmc-git-panel .gmc-git-panel-actions .gmc-git-btn-verify").last
    diff_btn.wait_for(timeout=5000)
    diff_btn.click()
    page.wait_for_timeout(250)
    if not state["git_diffs"]:
        raise AssertionError("Diff Git (Diff seul) non transmis au serveur local.")

    commit_btn = page.locator(".gmc-git-commit-btn").first
    commit_btn.wait_for(timeout=5000)
    commit_btn.click()
    page.wait_for_timeout(300)
    if not any("validation navigateur Chromium" in m for m in state["git_commits"]):
        raise AssertionError("Message de commit non transmis via POST /git-commit.")

def assert_todo_export_queue_and_popup(ctx: Any, page: Any, state: Dict[str, Any]) -> None:
    """Scénarios 8-11 : TODO, Export projet, file d'attente sur brouillon et popup.html."""
    page.evaluate("() => document.querySelector('form.composer-box')?.addEventListener('submit', (e) => e.preventDefault())")
    page.locator(".gmc-todo-btn").click()
    todo_panel = page.locator(".gmc-todo-panel")
    todo_panel.wait_for(timeout=5000)
    todo_panel.locator("textarea").fill("- [x] Tâche E2E validée\n")
    todo_panel.locator(".gmc-git-btn-verify").click()
    page.wait_for_timeout(250)
    if not state["saved_todos"]:
        raise AssertionError("Sauvegarde TODO.md (POST /todo-file) non déclenchée.")
    todo_panel.locator(".gmc-git-panel-actions button").last.click()

    page.locator(".gmc-export-btn").click()
    exp_panel = page.locator(".gmc-export-menu-panel")
    exp_panel.wait_for(timeout=5000)
    exp_panel.locator(".gmc-export-mode-btn").first.click()
    page.wait_for_timeout(300)
    if state["exported_modes"] != ["skeleton"]:
        raise AssertionError(f"Mode d'export attendu ['skeleton'], obtenu : {state['exported_modes']}")

    if page.locator(".gmc-prompt-queue-pill .gmc-queue-cancel").count() > 0:
        page.locator(".gmc-prompt-queue-pill .gmc-queue-cancel").click()
    page.locator("#chat-input").fill("Mon brouillon utilisateur")
    state["has_syntax_error"] = True
    state["last_event"] = "[SYNTAXE] tools/bad.py (ligne 2)"
    state["recent_events"] = ["[SYNTAXE] tools/bad.py (ligne 2)"]
    page.evaluate("() => window.dispatchEvent(new Event('focus'))")
    queue_pill = page.locator(".gmc-prompt-queue-pill")
    queue_pill.wait_for(timeout=9000)
    queue_pill.locator(".gmc-queue-merge").click()
    page.wait_for_function(
        "() => (document.querySelector('#chat-input')?.value || '').includes('tools/bad.py')",
        timeout=5000,
    )

    workers = ctx.service_workers or [ctx.wait_for_event("serviceworker", timeout=5000)]
    ext_id = workers[0].url.split("/")[2]
    popup_page = ctx.new_page()
    popup_page.goto(f"chrome-extension://{ext_id}/popup.html", wait_until="domcontentloaded")
    badge = popup_page.locator("#badge")
    badge.wait_for(timeout=5000)
    if "Actif" not in (badge.text_content() or ""):
        raise AssertionError(f"État popup inattendu : {badge.text_content()}")

def run_all_e2e_assertions(ctx: Any, page: Any, state: Dict[str, Any]) -> None:
    """Enchaîne les 11 scénarios E2E avec capture console et diagnostic complet en cas d'échec."""
    console_errors: List[str] = []
    page.on("pageerror", lambda err: console_errors.append(f"PAGEERROR: {err}"))
    page.on("console", lambda msg: console_errors.append(f"CONSOLE[{msg.type}]: {msg.text}") if msg.type == "error" else None)
    page.set_default_timeout(7000)
    _run_step(page, "Scénarios 1-3 (Blocs, débordement, fichiers cités)", console_errors, lambda: assert_blocks_spill_and_file_req(page, state))
    _run_step(page, "Scénario 4 (Cycle ON, purge DOM, Continue)", console_errors, lambda: assert_cycle_and_dom_purge(page, state))
    _run_step(page, "Scénarios 5-7 (Suivi verrou 🔒, Git Diff, Commit)", console_errors, lambda: assert_history_and_git_panels(page, state))
    _run_step(page, "Scénarios 8-11 (TODO, Export, File d'attente, Popup)", console_errors, lambda: assert_todo_export_queue_and_popup(ctx, page, state))

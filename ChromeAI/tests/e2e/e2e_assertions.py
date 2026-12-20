# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Suite unittest isolée des 35 scénarios E2E Chromium pour ChromeAI."""

import json
from pathlib import Path
import shutil
from typing import Any, Callable, Dict, List
import unittest
import urllib.request

from e2e_batch_scenarios import assert_multi_batch_and_native_copy
from e2e_features_scenarios import assert_extended_e2e_features
from e2e_popup_scenarios import assert_popup_errors_and_controls
from e2e_regression_scenarios import assert_reinject_and_multitab
from e2e_tests_scenarios import assert_test_runner_cli_and_rerun
from e2e_ui_and_stop_scenarios import (
    _install_stop_spy_in_sw,
    assert_ui_anchors_and_hard_stop,
)

FAILURE_SCREENSHOT: Path = (
    Path(__file__).resolve().parents[3]
    / ".watch_clipboard"
    / "e2e_last_failure.png"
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
        dom_snap = page.evaluate(
            """() => ({
            barDisplay: document.querySelector('.gmc-floating-bar')?.style?.display || '',
            eventPill: document.querySelector('.gmc-global-event-pill')?.textContent || '',
            openPanels: Array.from(document.querySelectorAll('.gmc-git-panel')).map((p) => p.className),
            missingPromptAlert: document.querySelector('.gmc-missing-prompt-panel')?.textContent?.trim() || '',
            chatInputValue: document.querySelector('#chat-input')?.value ?? '',
            queuePill: document.querySelector('.gmc-prompt-queue-pill')?.textContent || '',
        })"""
        )
    except Exception as dom_err:
        dom_snap = {"error": str(dom_err)}
    err_lines = console_errors[-5:] if console_errors else ["aucune"]
    return (
        f"\n  • État DOM : {dom_snap}"
        f"\n  • Erreurs console/JS : {err_lines}"
        f"\n  • {shot_info}"
    )
def _post_reset_payload(state: Dict[str, Any]) -> None:
    """Purge le cache partiel, l'historique mémoire et remet [OK]."""
    ws_dir = state.get("workspace_dir")
    if ws_dir:
        cache_dir = Path(ws_dir) / ".watch_clipboard"
        if cache_dir.is_dir():
            shutil.rmtree(cache_dir, ignore_errors=True)
    asm = state.get("assembler")
    if asm is not None:
        with asm._lock:
            asm.recent_events.clear()
            asm.event_timestamps.clear()
            asm.last_event = None
            asm.last_path_error = None
            asm.last_syntax_error = None
            asm.last_header_error = None
    real_port = state.get("real_port")
    if not real_port:
        return
    host_ip = ".".join(("127", "0", "0", "1"))
    url = f"http://{host_ip}:{real_port}/process-clipboard"
    payload = "=== FILE: tools/e2e_iso_reset.py ===\nISO_RESET = True\n=== END_FILE ==="
    req = urllib.request.Request(
        url,
        data=json.dumps({"text": payload}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=5.0) as resp:
        resp.read()

def _clear_composer_and_queue(page: Any, install_trace: bool = False) -> None:
    """Vide le champ de saisie, purge la file et pose une trace si demandé."""
    page.evaluate(
        """(trace) => {
            document.querySelectorAll('.gmc-queue-cancel').forEach((b) => b.click());
            document.querySelectorAll('.gmc-prompt-queue-pill').forEach((el) => el.remove());
            const inp = document.querySelector('#chat-input');
            if (!inp) return;
            inp.value = '';
            if (trace && !inp.__e2eTraced) {
                inp.__e2eTraced = true;
                const desc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
                Object.defineProperty(inp, 'value', {
                    get() { return desc.get.call(this); },
                    set(v) {
                        if (String(v || '').includes('outside_forbidden')) {
                            console.error('[E2E-TRACE-INPUT]', new Error().stack);
                        }
                        return desc.set.call(this, v);
                    },
                });
            }
        }""",
        install_trace,
    )
def reset_e2e_environment(page: Any, state: Dict[str, Any], ctx: Any = None) -> None:
    """Réinitialise le DOM de la page, le proxy SW et l'état entre deux tests."""
    state["watcher_stopped"] = False
    state["has_syntax_error"] = False
    state["last_event"] = None
    state["recent_events"] = []
    state["test_run_mode"] = "ok"
    if ctx is not None and getattr(ctx, "service_workers", None):
        _install_stop_spy_in_sw(ctx.service_workers[0], int(state.get("mock_port", 18765)))
    _post_reset_payload(state)
    page.bring_to_front()
    _clear_composer_and_queue(page, False)
    page.reload(wait_until="domcontentloaded")
    page.evaluate(
        "() => document.querySelector('form.composer-box')"
        "?.addEventListener('submit', (e) => e.preventDefault())"
    )
    page.locator(".gmc-floating-bar").wait_for(state="visible", timeout=8000)
    page.locator(".gmc-git-btn").wait_for(state="visible", timeout=8000)
    page.evaluate("() => window.dispatchEvent(new Event('focus'))")
    page.wait_for_function(
        "() => (document.querySelector('.gmc-global-event-pill')?.textContent || '').includes('[OK]')",
        timeout=6000,
    )
    _clear_composer_and_queue(page, True)

def _seed_assembler_event(page: Any, state: Dict[str, Any]) -> None:
    """Envoie un fragment [ATTENTE] au serveur réel et force refreshState."""
    host_ip = ".".join(("127", "0", "0", "1"))
    url = f"http://{host_ip}:{state['real_port']}/process-clipboard"
    payload = "=== FILE_PART: tools/e2e_hist_seed.py | 1/2 ===\nSEED = 1\n=== END_FILE ==="
    req = urllib.request.Request(
        url,
        data=json.dumps({"text": payload}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=5.0) as resp:
        resp.read()
    page.evaluate("() => window.dispatchEvent(new Event('focus'))")
def assert_blocks_spill_and_file_req(page: Any, state: Dict[str, Any]) -> None:
    """Scénarios 1-3 : barre flottante, regroupement, débordement et fichiers."""
    page.bring_to_front()
    prevent_js = (
        "() => document.querySelector('form.composer-box')"
        "?.addEventListener('submit', (e) => e.preventDefault())"
    )
    page.evaluate(prevent_js)
    page.locator(".gmc-floating-bar").wait_for(state="visible", timeout=10000)
    group_rows = page.locator(".gmc-group-row")
    if group_rows.count() == 0:
        page.wait_for_timeout(1200)
    if group_rows.count() == 0:
        page.reload(wait_until="domcontentloaded")
        page.evaluate(prevent_js)
    group_rows.first.wait_for(timeout=8000)
    if group_rows.count() != 2:
        raise AssertionError(
            f"Regroupement attendu de 2 blocs, obtenu : {group_rows.count()}"
        )
    if page.locator(".gmc-row-spilled").count() < 1:
        raise AssertionError("Débordement hors bloc (.gmc-row-spilled) non détecté.")
    req_btn = page.locator(".gmc-file-req-btn").first
    req_btn.wait_for(timeout=6000)
    req_btn.click()
    page.wait_for_timeout(250)
    if not state["resolved_requests"]:
        raise AssertionError(
            "Bouton '📎 Joindre' cliqué sans appel POST /resolve-requested-files."
        )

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
def assert_history_and_git_panels(page: Any, state: Dict[str, Any]) -> None:
    """Scénarios 5-7 : popin suivi + verrou 🔒, panneau Git Diff et Commit."""
    _seed_assembler_event(page, state)
    event_pill = page.locator(".gmc-global-event-pill")
    event_pill.wait_for(state="visible", timeout=6000)
    event_pill.click()
    hist_panel = page.locator(".gmc-event-history-panel")
    hist_panel.wait_for(timeout=5000)
    hist_panel.locator("button:has-text('🔒')").first.click()
    page.wait_for_timeout(250)
    if not state["locked_files"]:
        raise AssertionError("Verrouillage manuel 🔒 non déclenché.")
    page.evaluate(
        "() => document.querySelector('.gmc-event-history-panel .gmc-git-btn-close')?.click()"
    )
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

def assert_full_git_commit_and_push_workflow(
    page: Any, state: Dict[str, Any]
) -> None:
    """Scénario 35 : Diff -> Docs & Commit, Générer commit, Commit et Push origin."""
    state["git_commit_contexts"].clear()
    state["git_commits"].clear()
    state["git_pushes"].clear()
    page.bring_to_front()
    page.locator(".gmc-composer-consignes").click()
    menu = page.locator(".gmc-consignes-menu")
    menu.wait_for(state="visible", timeout=5000)
    page.locator(".gmc-composer-consignes").click()
    page.locator(".gmc-git-btn").click()
    panel = page.locator(".gmc-git-panel")
    panel.wait_for(timeout=5000)
    panel.locator(".gmc-git-btn-validate").click()
    commit_msg_btn = page.locator(".gmc-commit-msg-btn")
    commit_msg_btn.wait_for(state="visible", timeout=5000)
    page.wait_for_function(
        "() => (document.querySelector('#chat-input')?.value || '').includes('git_changes.diff.txt')",
        timeout=5000,
    )
    page.wait_for_timeout(2100)
    _clear_composer_and_queue(page, True)
    commit_msg_btn.click()
    page.wait_for_function(
        "() => (document.querySelector('#chat-input')?.value || '').includes('git_commit_context.txt')",
        timeout=5000,
    )
    if not state["git_commit_contexts"]:
        raise AssertionError("Contexte commit (/git-commit-context) non récupéré.")
    commit_btn = page.locator(".gmc-git-commit-btn").first
    commit_btn.wait_for(timeout=5000)
    commit_btn.click()
    push_btn = page.locator(".gmc-git-push-btn").first
    push_btn.wait_for(state="visible", timeout=5000)
    if not state["git_commits"]:
        raise AssertionError("Requête POST /git-commit non exécutée.")
    push_btn.click()
    ci_btn = page.locator(".gmc-git-ci-btn").first
    ci_btn.wait_for(state="visible", timeout=5000)
    if not state["git_pushes"]:
        raise AssertionError("Requête POST /git-push non exécutée.")

def assert_todo_export_and_queue(page: Any, state: Dict[str, Any]) -> None:
    """Scénarios 8-11 : TODO.md, Export skeleton et protection de brouillon."""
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
    _clear_composer_and_queue(page, True)
    exp_panel.locator(".gmc-export-mode-btn").first.click()
    page.wait_for_function(
        "() => (document.querySelector('#chat-input')?.value || '').includes('tools_skeleton_export.txt')",
        timeout=5000,
    )
    if state["exported_modes"] != ["skeleton"]:
        raise AssertionError(f"Mode d'export inattendu : {state['exported_modes']}")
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
class ChromeAiE2ETestCase(unittest.TestCase):
    """Cas de test unittest isolés partageant le contexte navigateur Chromium."""

    ctx: Any = None
    page: Any = None
    state: Dict[str, Any] = {}
    console_errors: List[str] = []

    def _run_isolated(self, label: str, fn: Callable[[], None]) -> None:
        """Exécute un test isolé avec remise à zéro préalable et capture DOM si échec."""
        reset_e2e_environment(self.page, self.state, self.ctx)
        try:
            fn()
        except Exception as exc:
            diag = _collect_dom_diagnostics(self.page, self.console_errors)
            raise AssertionError(f"[ÉCHEC {label}] {exc}{diag}") from exc

    def test_01_blocks_cycle_history_and_git(self) -> None:
        """Scénarios 1-7 & 35 : regroupement, spill, Cycle ON, suivi verrou et Git."""
        self._run_isolated(
            "Scénarios 1-3 (Blocs, débordement, fichiers cités)",
            lambda: assert_blocks_spill_and_file_req(self.page, self.state),
        )
        self._run_isolated(
            "Scénario 4 (Cycle ON, purge DOM, Continue)",
            lambda: assert_cycle_and_dom_purge(self.page, self.state),
        )
        self._run_isolated(
            "Scénarios 5-7 (Suivi verrou 🔒, Git Diff, Commit)",
            lambda: assert_history_and_git_panels(self.page, self.state),
        )
        self._run_isolated(
            "Scénario 35 (Workflow Git complet Diff -> Docs -> Commit -> Push)",
            lambda: assert_full_git_commit_and_push_workflow(self.page, self.state),
        )

    def test_02_multi_batches_sandwich_and_watcher_survival(self) -> None:
        """Scénarios 12-18 : lots multiples, 1/3..3/3, sandwich, rejet et survie."""
        self._run_isolated(
            "Scénarios 12-18 (Lots, sandwich, survie watcher, rejet)",
            lambda: assert_multi_batch_and_native_copy(self.page, self.state),
        )

    def test_03_todo_export_queue_and_cli_tests(self) -> None:
        """Scénarios 8-11 & 21 : TODO, Export, File d'attente et Tests CLI."""
        self._run_isolated(
            "Scénarios 8-11 (TODO, Export, File d'attente)",
            lambda: assert_todo_export_and_queue(self.page, self.state),
        )
        self._run_isolated(
            "Scénario 21 (Tests CLI, streaming et relance KO)",
            lambda: assert_test_runner_cli_and_rerun(self.page, self.state),
        )

    def test_04_extended_features_and_multitab(self) -> None:
        """Scénarios 22-28 : réinjection, multi-onglets, [ATTENTE], Fix OFF, Alt+S."""
        self._run_isolated(
            "Scénarios 24-28 (Blocage [ATTENTE], Fix OFF, Alt+S, Consignes)",
            lambda: assert_extended_e2e_features(self.page, self.state),
        )
        self._run_isolated(
            "Scénarios 22-23 (Réinjection à chaud et isolation multi-onglets)",
            lambda: assert_reinject_and_multitab(self.ctx, self.page, self.state),
        )

    def test_05_popup_errors_and_lifecycle(self) -> None:
        """Scénarios 19-20 & 30-34 : popup, barre OFF, <select>, arrêt franc."""
        self._run_isolated(
            "Scénarios 19-20 (Popup erreurs, Vider et Arrêter/Démarrer)",
            lambda: assert_popup_errors_and_controls(self.ctx, self.page, self.state),
        )
        self._run_isolated(
            "Scénarios 30-34 (Barre OFF, <select>, arrêt franc, popup < 600px)",
            lambda: assert_ui_anchors_and_hard_stop(self.ctx, self.page, self.state),
        )

def run_all_e2e_assertions(ctx: Any, page: Any, state: Dict[str, Any]) -> None:
    """Exécute la suite unittest isolée des 35 scénarios E2E Chromium."""
    console_errors: List[str] = []
    page.on("pageerror", lambda err: console_errors.append(f"PAGEERROR: {err}"))
    page.on(
        "console",
        lambda msg: console_errors.append(f"CONSOLE[{msg.type}]: {msg.text}")
        if msg.type == "error"
        else None,
    )
    page.set_default_timeout(7000)
    page.evaluate(
        "() => document.querySelector('form.composer-box')"
        "?.addEventListener('submit', (e) => e.preventDefault())"
    )
    ChromeAiE2ETestCase.ctx = ctx
    ChromeAiE2ETestCase.page = page
    ChromeAiE2ETestCase.state = state
    ChromeAiE2ETestCase.console_errors = console_errors
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(ChromeAiE2ETestCase)
    result = unittest.TestResult()
    suite.run(result)
    if result.failures or result.errors:
        all_traces = [trace for _, trace in (result.failures + result.errors)]
        raise AssertionError("\n\n".join(all_traces))

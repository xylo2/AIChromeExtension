# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scénarios E2E 12-18 : lots multiples, sandwich rouge, suppression et survie."""

from pathlib import Path
from typing import Any, Dict, List


def inject_ai_turn(
    page: Any, files_spec: List[tuple[str, str]], tag_kind: str = "FILE"
) -> None:
    """Injecte dynamiquement un nouveau tour IA contenant N blocs de code dans main."""
    page.evaluate(
        """([specs, kind]) => {
            const main = document.querySelector('main');
            const turn = document.createElement('div');
            turn.className = 'ds-markdown';
            for (const [hdr, body] of specs) {
                const card = document.createElement('div');
                card.className = 'code-card';
                const blk = document.createElement('div');
                blk.className = 'md-code-block';
                const pre = document.createElement('pre');
                pre.textContent = kind === 'DELETE_FILE'
                    ? `=== DELETE_FILE: ${hdr} ===\\n=== END_FILE ===`
                    : `=== ${kind}: ${hdr} ===\\n${body}\\n=== END_FILE ===`;
                blk.appendChild(pre);
                card.appendChild(blk);
                turn.appendChild(card);
            }
            main.appendChild(turn);
        }""",
        [[[h, b] for h, b in files_spec], tag_kind],
    )


def _inject_sandwich_turn(page: Any) -> None:
    """Injecte un tour contenant un bloc débordé rouge entre deux blocs sains."""
    page.evaluate(
        """() => {
        const main = document.querySelector('main');
        const turn = document.createElement('div');
        turn.className = 'ds-markdown';
        const mkCard = (txt, spillTxt = '') => {
            const card = document.createElement('div');
            card.className = 'code-card';
            const blk = document.createElement('div');
            blk.className = 'md-code-block';
            const pre = document.createElement('pre');
            pre.textContent = txt;
            blk.appendChild(pre);
            card.appendChild(blk);
            if (spillTxt) {
                const p = document.createElement('p');
                p.textContent = spillTxt;
                card.appendChild(p);
            }
            return card;
        };
        turn.appendChild(mkCard('=== FILE: tools/e2e_sw_top.py ===\\nTOP = 1\\n=== END_FILE ==='));
        turn.appendChild(mkCard('=== FILE: tools/e2e_sw_red.py ===\\nMID_A = 10', 'MID_B = 20\\n=== END_FILE ==='));
        turn.appendChild(mkCard('=== FILE: tools/e2e_sw_bot.py ===\\nBOT = 2\\n=== END_FILE ==='));
        main.appendChild(turn);
    }"""
    )
def _purge_last_turn_and_wait(page: Any, expected_new: int) -> None:
    """Clique sur le dernier bouton Copier & purger et attend expected_new purges."""
    before = page.locator("pre[data-gmc-purged='true']").count()
    btn = page.locator(".gmc-header-batch-btn:not([disabled])").last
    btn.wait_for(timeout=6000)
    btn.click()
    page.wait_for_function(
        f"() => document.querySelectorAll(\"pre[data-gmc-purged='true']\").length >= {before + expected_new}",
        timeout=6000,
    )


def assert_sandwich_spill_and_delete(page: Any, ws: Path) -> None:
    """Scénario 17 : bloc rouge débordé entre deux blocs sains + suppression."""
    before_spill = page.locator(".gmc-row-spilled").count()
    _inject_sandwich_turn(page)
    page.wait_for_function(
        f"() => document.querySelectorAll('.gmc-row-spilled').length >= {before_spill + 1}",
        timeout=6000,
    )
    _purge_last_turn_and_wait(page, 3)
    red_f = ws / "tools" / "e2e_sw_red.py"
    if not red_f.is_file() or "MID_B = 20" not in red_f.read_text(encoding="utf-8"):
        raise AssertionError(f"Bloc rouge sandwich mal assemblé sur disque : {red_f}")
    specs = [
        ("tools/e2e_sw_top.py", ""),
        ("tools/e2e_sw_red.py", ""),
        ("tools/e2e_sw_bot.py", ""),
    ]
    inject_ai_turn(page, specs, tag_kind="DELETE_FILE")
    _purge_last_turn_and_wait(page, 3)
    if red_f.exists():
        raise AssertionError(f"Suppression groupée DELETE_FILE non appliquée : {red_f}")


def assert_copy_purge_keeps_watcher_alive(page: Any, ws: Path) -> None:
    """Scénario 18 : clic Copier & purger sur gros lot multi-parties sans éteindre le watcher."""
    big_part1 = "\n".join(f"LINE_A_{i} = {i}" for i in range(1, 55))
    big_part2 = "\n".join(f"LINE_B_{i} = {i}" for i in range(55, 110))
    specs = [
        ("tools/e2e_session_replay.py | 1/2", big_part1),
        ("tools/e2e_session_replay.py | 2/2", big_part2),
    ]
    inject_ai_turn(page, specs, tag_kind="FILE_PART")
    _purge_last_turn_and_wait(page, 2)
    out_f = ws / "tools" / "e2e_session_replay.py"
    if not out_f.is_file() or "LINE_B_109 = 109" not in out_f.read_text(encoding="utf-8"):
        raise AssertionError(f"Fichier multi-parties non assemblé sur disque : {out_f}")
    page.wait_for_timeout(600)
    page.locator(".gmc-global-status-pill.online").wait_for(timeout=4000)
    if page.locator(".gmc-global-status-pill.offline").count() > 0:
        raise AssertionError("Watcher passé à OFF après clic sur Copier & purger.")
def assert_multi_batch_and_native_copy(page: Any, state: Dict[str, Any]) -> None:
    """Scénarios 12-18 : lot de 5, 1/3..3/3, sandwich, rejet et survie watcher."""
    ws = Path(state["workspace_dir"])
    batch5 = [(f"tools/e2e_multi_{i}.py", f"IDX = {i}") for i in range(1, 6)]
    inject_ai_turn(page, batch5)
    _purge_last_turn_and_wait(page, 5)
    parts3 = [
        ("tools/e2e_three_parts.py | 1/3", "A = 1"),
        ("tools/e2e_three_parts.py | 2/3", "B = 2"),
        ("tools/e2e_three_parts.py | 3/3", "C = 3"),
    ]
    inject_ai_turn(page, parts3, tag_kind="FILE_PART")
    _purge_last_turn_and_wait(page, 3)
    assert_sandwich_spill_and_delete(page, ws)
    assert_copy_purge_keeps_watcher_alive(page, ws)
    inject_ai_turn(page, [("../outside_forbidden.py", "BAD = 1")])
    page.locator(".gmc-header-batch-btn:not([disabled])").last.click()
    page.wait_for_function(
        "() => !Array.from(document.querySelectorAll('.gmc-header-batch-btn')).at(-1)?.disabled",
        timeout=6000,
    )

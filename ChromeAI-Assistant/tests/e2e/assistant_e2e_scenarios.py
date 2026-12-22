# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scénarios E2E Chromium réels pour ChromeAI-Assistant (MV3, ressources, popup)."""

from typing import Any

ASSISTANT_PAGE_HTML: str = """<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><title>Chat IA</title></head>
<body>
  <main>
    <div class="mZJni">
      <div class="code-card">
        <pre>=== FILE: tools/demo_a.py ===
A = 1</pre>
        <p>B = 2</p>
        <p>=== END_FILE ===</p>
      </div>
      <div class="code-card">
        <pre>=== FILE: tools/demo_b.py ===
C = 3
=== END_FILE ===</p>
      </div>
    </div>
  </main>
  <form class="composer-box">
    <button type="button" aria-label="Ajouter">+</button>
    <textarea id="chat-input"></textarea>
    <button type="submit" aria-label="Envoyer">Envoyer</button>
  </form>
</body>
</html>"""


def _assert_grouping_and_quick_bar(page: Any) -> None:
    """Vérifie le regroupement CSS réel et l'insertion des consignes .md."""
    print("[E2E][TRACE] 1. Attente .gmc-assistant-card...", flush=True)
    card = page.locator(".gmc-assistant-card")
    card.wait_for(state="visible", timeout=8000)
    rows = card.locator(".gmc-assistant-row")
    if rows.count() != 2:
        raise AssertionError(f"2 lignes regroupées attendues, obtenu : {rows.count()}")

    budget_pill = page.locator(".gmc-budget-pill")
    budget_pill.wait_for(state="visible", timeout=5000)
    if "tok" not in (budget_pill.text_content() or ""):
        raise AssertionError(
            "La jauge de contexte doit afficher le compteur de tokens."
        )

    first_pre = page.locator("pre").first
    if first_pre.is_visible():
        raise AssertionError("Le bloc <pre> replié doit être masqué par styles.css.")

    print("[E2E][TRACE] 2. Clic sur Afficher...", flush=True)
    rows.first.locator("button").first.click()
    if not first_pre.is_visible():
        raise AssertionError("Le bloc <pre> doit s'afficher après clic sur Afficher.")
    print("[E2E][TRACE] 3. Ouverture menu Consignes...", flush=True)
    cons_btn = page.locator(".gmc-composer-consignes")
    cons_btn.wait_for(state="visible", timeout=5000)
    cons_btn.click()
    menu = page.locator(".gmc-consignes-menu")
    menu.wait_for(state="visible", timeout=5000)
    items = menu.locator(".gmc-consignes-item")
    if items.count() < 5:
        raise AssertionError(f"5 consignes .md attendues, obtenu : {items.count()}")
    items.first.click()
    val = page.locator("#chat-input").input_value()
    if "FILE_PART" not in val:
        raise AssertionError("Contenu de la consigne 01 non inséré dans le champ.")


def _assert_svg_hover_preview(page: Any) -> None:
    """Injecte un bloc SVG et vérifie son bouton de téléchargement et son aperçu."""
    print("[E2E][TRACE] 3b. Vérification aperçu SVG...", flush=True)
    page.evaluate(
        """() => {
            const main = document.querySelector('main');
            const turn = document.createElement('div');
            turn.className = 'mZJni';
            const pre = document.createElement('pre');
            pre.textContent = [
                '=== FILE: tools/demo_icon.svg ===',
                '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>',
                '=== END_FILE ===',
            ].join('\\n');
            turn.appendChild(pre);
            main.appendChild(turn);
        }"""
    )
    svg_row = page.locator(".gmc-assistant-row", has_text="demo_icon.svg")
    svg_row.wait_for(state="visible", timeout=5000)
    if svg_row.locator(".gmc-svg-download-btn").count() != 1:
        raise AssertionError("Bouton de téléchargement .svg manquant sur la carte.")
    svg_row.hover()
    tooltip = page.locator(".gmc-svg-preview-tooltip")
    tooltip.wait_for(state="visible", timeout=5000)


def _assert_broken_block_alert_and_fix(page: Any) -> None:
    """Vérifie l'alerte rouge et le bouton Corriger sur un bloc coupé ou décalé."""
    print("[E2E][TRACE] 3c. Vérification bloc coupé et bouton Corriger...", flush=True)
    page.evaluate(
        """() => {
            const inp = document.querySelector('#chat-input');
            if (inp) inp.value = '';
            const main = document.querySelector('main');
            const turn = document.createElement('div');
            turn.className = 'mZJni';
            const pre = document.createElement('pre');
            pre.textContent = [
                'markdown',
                '=== FILE: docs/BROKEN_DOC.md ===',
                '# Titre tronqué sans marqueur de fin',
            ].join('\\n');
            turn.appendChild(pre);
            main.appendChild(turn);
        }"""
    )
    broken_row = page.locator(
        ".gmc-assistant-row.gmc-row-spilled", has_text="BROKEN_DOC.md"
    )
    broken_row.wait_for(state="visible", timeout=7000)
    fix_btn = broken_row.locator(".gmc-assistant-fix-btn")
    fix_btn.wait_for(state="visible", timeout=5000)
    fix_btn.click()
    val = page.locator("#chat-input").input_value()
    if "BROKEN_DOC.md" not in val or "FILE_PART" not in val:
        raise AssertionError(
            "Le bouton Corriger doit pré-remplir la demande de correction."
        )


def _assert_disabled_blocks_quick_bar_remount(page: Any) -> None:
    """Vérifie qu'une mutation DOM tardive ne réaffiche pas les boutons rapides."""
    page.evaluate(
        "() => { const d = document.createElement('div');"
        " d.textContent = 'mise à jour'; document.body.appendChild(d); }"
    )
    page.wait_for_timeout(200)
    quick_cnt = page.locator(".gmc-composer-quick-group").count()
    menu_cnt = page.locator(".gmc-consignes-menu").count()
    budget_cnt = page.locator(".gmc-budget-pill").count()
    if quick_cnt != 0 or menu_cnt != 0 or budget_cnt != 0:
        raise AssertionError(
            "Éléments rapides réapparus alors que l'extension est désactivée "
            f"(group={quick_cnt}, menu={menu_cnt}, budget={budget_cnt})."
        )


def _assert_popup_toggle_sync(ctx: Any, page: Any, ext_id: str) -> None:
    """Vérifie la désactivation/réactivation à chaud depuis la vraie popup MV3."""
    if not ext_id:
        raise AssertionError("Identifiant d'extension MV3 introuvable.")
    page.locator(".gmc-composer-consignes").click()
    page.locator(".gmc-consignes-menu").wait_for(state="visible", timeout=5000)
    print("[E2E][TRACE] 4. Ouverture popup.html...", flush=True)
    popup = ctx.new_page()
    try:
        popup.goto(
            f"chrome-extension://{ext_id}/popup.html", wait_until="domcontentloaded"
        )
        btn = popup.locator("#toggleBtn")
        btn.wait_for(state="visible", timeout=5000)
        print("[E2E][TRACE] 5. Clic désactivation popup...", flush=True)
        btn.click()
        popup.wait_for_function(
            "() => (document.querySelector('#toggleBtn')?.textContent || '')"
            ".includes('désactivée')",
            timeout=5000,
        )
        print("[E2E][TRACE] 6. Vérification retrait carte et boutons...", flush=True)
        page.locator(".gmc-assistant-card").first.wait_for(
            state="detached", timeout=5000
        )
        _assert_disabled_blocks_quick_bar_remount(page)

        print("[E2E][TRACE] 7. Clic réactivation popup...", flush=True)
        btn.click()
        page.locator(".gmc-assistant-card").first.wait_for(
            state="visible", timeout=5000
        )
        page.locator(".gmc-composer-quick-group").wait_for(
            state="visible", timeout=5000
        )
        page.locator(".gmc-budget-pill").wait_for(state="visible", timeout=5000)
    finally:
        print("[E2E][TRACE] 8. Fermeture popup.html...", flush=True)
        popup.close()


def run_assistant_e2e_assertions(ctx: Any, page: Any, ext_id: str) -> None:
    """Exécute tous les scénarios E2E Chromium de ChromeAI-Assistant."""
    page.evaluate(
        "() => document.querySelector('form.composer-box')"
        "?.addEventListener('submit', (e) => e.preventDefault())"
    )
    _assert_grouping_and_quick_bar(page)
    _assert_svg_hover_preview(page)
    _assert_broken_block_alert_and_fix(page)
    _assert_popup_toggle_sync(ctx, page, ext_id)

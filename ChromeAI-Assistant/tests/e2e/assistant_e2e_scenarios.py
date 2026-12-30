# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Scénarios Playwright E2E dédiés à l'extension ChromeAI-Assistant."""

from typing import Any

ASSISTANT_PAGE_HTML: str = "\n".join(
    [
        "<!doctype html>",
        '<html lang="fr"><head><meta charset="utf-8">',
        "<title>Test Assistant</title></head>",
        "<body>",
        '  <div class="ds-message" data-scope-id="turn">',
        "    <pre>=== FILE: tools/demo.py ===\n"
        "def bonjour():\n    return 42\n=== END_FILE ===</pre>",
        "    <pre>=== FILE: tools/schema.svg ===\n"
        "&lt;svg viewBox='0 0 100 100'&gt;"
        "&lt;circle cx='50' cy='50' r='40' fill='#2563eb'/&gt;"
        "&lt;/svg&gt;\n=== END_FILE ===</pre>",
        "    <pre>=== FILE: tools/coupe.py ===\ndef incomplet():\n    return 1</pre>",
        "  </div>",
        '  <div id="composer" '
        'style="margin-top:420px;display:flex;gap:8px;align-items:center;">',
        '    <button id="attach-btn" aria-label="Ajouter un fichier" '
        'type="button">+</button>',
        '    <textarea id="chat-input" placeholder="Posez une question..."></textarea>',
        '    <button id="send-btn" aria-label="Envoyer" type="button">Envoyer</button>',
        "  </div>",
        "</body></html>",
    ]
)

GOOGLE_AI_HOME_HTML: str = "\n".join(
    [
        "<!doctype html>",
        '<html lang="fr"><head><meta charset="utf-8">',
        "<title>Google AI Mode</title></head>",
        "<body>",
        '  <div id="aim-welcome" '
        'style="margin-top:60px;padding:12px;border:1px solid #ccc;">',
        '    <textarea id="aim-input" placeholder="Poser une question..."></textarea>',
        '    <div style="display:flex;gap:8px;margin-top:8px;">',
        '      <button id="aim-plus" aria-label="Ajouter des fichiers" '
        'type="button">+</button>',
        '      <button id="aim-mic" aria-label="Utiliser le micro" '
        'type="button">Mic</button>',
        '      <button id="aim-send" aria-label="Envoyer" '
        'type="button">Envoyer</button>',
        "    </div>",
        "  </div>",
        "</body></html>",
    ]
)


def _assert_popup_toggle_sync(ctx: Any, page: Any, ext_id: str) -> None:
    """Vérifie la désactivation/réactivation à chaud depuis popup.html."""
    if not ext_id:
        return
    popup = ctx.new_page()
    try:
        print("[E2E][TRACE] 4. Ouverture popup.html...", flush=True)
        popup.goto(
            f"chrome-extension://{ext_id}/popup.html",
            wait_until="domcontentloaded",
        )
        toggle = popup.locator("#toggleBtn")
        toggle.wait_for(state="visible", timeout=5000)

        print("[E2E][TRACE] 5. Clic désactivation popup...", flush=True)
        toggle.click(force=True)
        page.wait_for_function(
            "() => document.querySelectorAll('.gmc-assistant-card').length === 0",
            timeout=5000,
        )
        print("[E2E][TRACE] 6. Vérification retrait carte et boutons...", flush=True)
        if page.locator(".gmc-composer-quick-group").count() != 0:
            raise AssertionError("Les boutons rapides n'ont pas été retirés à OFF")

        print("[E2E][TRACE] 7. Clic réactivation popup...", flush=True)
        toggle.click(force=True)
        page.locator(".gmc-assistant-card").wait_for(state="visible", timeout=5000)
        page.locator(".gmc-composer-quick-group").wait_for(
            state="visible", timeout=5000
        )
    finally:
        print("[E2E][TRACE] 8. Fermeture popup.html...", flush=True)
        popup.close()


def run_assistant_e2e_assertions(ctx: Any, page: Any, ext_id: str) -> None:
    """Valide les cartes, consignes, SVG, bouton Corriger et popup ON/OFF."""
    print("[E2E][TRACE] 1. Attente .gmc-assistant-card...", flush=True)
    card = page.locator(".gmc-assistant-card")
    card.wait_for(state="visible", timeout=8000)

    if card.locator(".gmc-assistant-row").count() != 3:
        raise AssertionError("Les 3 blocs n'ont pas été fusionnés dans la carte")
    if page.locator(".gmc-composer-quick-group button").count() != 4:
        raise AssertionError("Les 4 boutons rapides doivent être affichés")

    print("[E2E][TRACE] 2. Clic sur Afficher...", flush=True)
    first_row = card.locator(".gmc-assistant-row").first
    toggle_btn = first_row.locator("button").first
    toggle_btn.click(force=True)
    if "Masquer" not in toggle_btn.inner_text():
        raise AssertionError("Le bouton Afficher n'est pas passé à Masquer")

    print("[E2E][TRACE] 3. Ouverture menu Consignes...", flush=True)
    consignes_btn = page.locator(
        ".gmc-composer-quick-group button", has_text="Consignes"
    )
    consignes_btn.click(force=True)
    menu = page.locator(".gmc-consignes-menu")
    menu.wait_for(state="visible", timeout=5000)
    if menu.locator(".gmc-consignes-item").count() < 5:
        raise AssertionError("Le menu Consignes n'a pas chargé les prompts dynamiques")
    consignes_btn.click(force=True)

    print("[E2E][TRACE] 3b. Vérification aperçu SVG...", flush=True)
    svg_row = card.locator(".gmc-assistant-row", has_text="schema.svg")
    svg_row.hover(force=True)
    svg_row.dispatch_event("mouseenter", {"clientX": 140, "clientY": 140})
    page.locator(".gmc-svg-preview-tooltip").wait_for(state="visible", timeout=5000)

    print("[E2E][TRACE] 3c. Vérification bloc coupé et bouton Corriger...", flush=True)
    fix_btn = card.locator(".gmc-assistant-fix-btn").first
    fix_btn.click(force=True)
    if "coupe.py" not in page.locator("#chat-input").input_value():
        raise AssertionError("Le bouton Corriger n'a pas pré-rempli le prompt")

    _assert_popup_toggle_sync(ctx, page, ext_id)


def run_google_ai_home_assertions(page: Any, gg_origin: str) -> None:
    """Valide l'accueil Google AI Mode (udm=50) vierge sans pièce jointe."""
    print("[E2E][TRACE] 9. Navigation accueil Google AI Mode (udm=50)...", flush=True)
    page.goto(f"{gg_origin}/search?udm=50", wait_until="domcontentloaded")
    quick_group = page.locator(".gmc-composer-quick-group")
    quick_group.wait_for(state="visible", timeout=8000)
    if quick_group.locator("button").count() != 4:
        raise AssertionError("Les 4 boutons rapides manquent sur l'accueil udm=50")
    pill = page.locator(".gmc-budget-pill")
    pill.wait_for(state="visible", timeout=5000)
    print("[E2E][TRACE] 10. Accueil Google AI Mode validé.", flush=True)

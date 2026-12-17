// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Compaction manuelle des tours de conversation anciens et des blocs DOM excédentaires
 * (déclenchée uniquement sur action explicite via le bouton « Purger DOM »).
 */
export class TurnCompactorHelper {
  readonly MAX_VISIBLE_TURNS: number;
  readonly TURN_SELECTOR: string;

  /** Initialise les seuils de visibilité des tours et sélecteurs DOM. */
  constructor(maxVisibleTurns = 4, turnSelector = "") {
    this.MAX_VISIBLE_TURNS = maxVisibleTurns;
    this.TURN_SELECTOR = turnSelector || (
      '.mZJni, .pWvJNd, [data-scope-id="turn"], [data-aim-turn], '
      + "[data-turn-id], message-content, model-response, user-query, .ds-message, .ds-markdown"
    );
  }

  /** Extrait un aperçu court du texte d'un tour masqué. */
  extractTurnPreview(turn: Element | null): string {
    const raw = String(turn?.textContent || "").replace(/\s+/g, " ").trim();
    if (!raw) return "";
    return raw.length > 50 ? `${raw.slice(0, 50).trim()}…` : raw;
  }

  /** Crée la pastille cliquable permettant de réafficher un tour masqué. */
  createCollapsedTurnPill(turn: Element): HTMLDivElement {
    const pill = document.createElement("div");
    pill.className = "gmc-placeholder gmc-turn-placeholder";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-toggle-btn";
    const preview = this.extractTurnPreview(turn);
    btn.textContent = preview
      ? `💬 Tour ancien masqué : « ${preview} » (Afficher)`
      : "💬 Tour ancien masqué (Afficher)";
    btn.addEventListener("click", () => {
      turn.setAttribute("data-gmc-turn-state", "expanded");
      turn.classList?.remove?.("gmc-collapsed-turn");
      pill.remove();
    });
    pill.appendChild(btn);
    return pill;
  }

  /** Replie les tours anciens au-delà des N derniers tours visibles. */
  compactOldTurns(): number {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") {
      return 0;
    }
    const allTurns = Array.from(document.querySelectorAll(this.TURN_SELECTOR));
    const topTurns = allTurns.filter(
      (el) => !allTurns.some((other) => other !== el && other.contains?.(el))
    );
    if (topTurns.length <= this.MAX_VISIBLE_TURNS) return 0;
    let collapsed = 0;
    const oldTurns = topTurns.slice(0, topTurns.length - this.MAX_VISIBLE_TURNS);
    for (const turn of oldTurns) {
      if (turn.getAttribute?.("data-gmc-turn-state")) continue;
      if (turn.querySelector?.("textarea, [contenteditable='true'], pre:not([data-gmc-purged='true'])")) {
        continue;
      }
      turn.setAttribute("data-gmc-turn-state", "collapsed");
      turn.classList?.add?.("gmc-collapsed-turn");
      if (turn.parentNode && typeof document.createElement === "function") {
        turn.parentNode.insertBefore(this.createCollapsedTurnPill(turn), turn);
      }
      collapsed += 1;
    }
    return collapsed;
  }
}

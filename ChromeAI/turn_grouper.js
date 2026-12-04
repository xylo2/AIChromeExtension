// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Regroupement visuel des blocs de code d'un même tour de conversation
 * et bascule d'affichage individuel des blocs secondaires regroupés.
 */
class TurnBlockGrouperHelper {
  /** Remonte le DOM pour trouver le conteneur de carte propre au bloc secondaire. */
  findSecondaryCardRoot(secEl, leadEl, turnRoot) {
    let curr = secEl;
    for (let depth = 0; depth < 35 && curr && curr.parentElement; depth += 1) {
      const parent = curr.parentElement;
      const tag = String(parent.tagName || "").toUpperCase();
      if (parent === turnRoot || ["BODY", "HTML", "MAIN", "ARTICLE"].includes(tag)) {
        break;
      }
      if (leadEl && parent.contains?.(leadEl)) {
        break;
      }
      if (typeof parent.querySelectorAll === "function" && parent.querySelectorAll("pre").length > 1) {
        break;
      }
      curr = parent;
    }
    return curr !== secEl ? curr : null;
  }

  /** Masque ou réaffiche le conteneur DOM d'une carte secondaire regroupée. */
  setSecondaryCardHidden(cardEl, hidden) {
    if (!cardEl) return;
    cardEl.classList?.toggle("gmc-grouped-secondary-block", hidden);
    if (hidden) {
      cardEl.setAttribute?.("data-gmc-hidden-card", "true");
    } else {
      cardEl.removeAttribute?.("data-gmc-hidden-card");
    }
  }
  /** Bascule l'affichage d'un bloc (seul ou membre secondaire d'une carte groupée). */
  toggleBlockDisplay(item, mgr) {
    const collapsed = item.el.classList.toggle("gmc-collapsed-code");
    if (item.toggleBtn) {
      item.toggleBtn.textContent = collapsed ? "Afficher" : "Masquer";
    }
    const leadItem = item.groupLeadRef || item;
    if (item.isSecondaryInGroup && leadItem.el?.parentNode && typeof leadItem.el.parentNode.insertBefore === "function") {
      if (!collapsed && item.el.parentNode !== leadItem.el.parentNode) {
        if (!item.origParent) {
          item.origParent = item.el.parentNode;
          item.origNextSibling = item.el.nextSibling;
        }
        leadItem.el.parentNode.insertBefore(item.el, leadItem.el.nextSibling);
      } else if (collapsed && item.origParent && item.el.parentNode === leadItem.el.parentNode) {
        item.origParent.insertBefore(item.el, item.origNextSibling || null);
      }
      this.setSecondaryCardHidden(item.secondaryCardEl, collapsed);
    }
    mgr.syncItem(leadItem);
    mgr.attachHeaderControls(leadItem.el, leadItem);
  }

  /** Regroupe les blocs suivis appartenant au même tour sous leur carte de tête. */
  groupTurnBlocks(trackedBlocks, findTurnContainerFn) {
    const byTurn = new Map();
    for (const item of trackedBlocks) {
      if (item.secondaryCardEl) {
        this.setSecondaryCardHidden(item.secondaryCardEl, false);
        item.secondaryCardEl = null;
      }
      const turn = findTurnContainerFn(item.el);
      if (!turn || turn === document.body) {
        item.groupItems = null;
        item.isSecondaryInGroup = false;
        item.groupLeadRef = null;
        continue;
      }
      if (!byTurn.has(turn)) {
        byTurn.set(turn, []);
      }
      byTurn.get(turn).push(item);
    }
    for (const [turn, items] of byTurn.entries()) {
      if (items.length <= 1) {
        const single = items.at(0);
        if (single) {
          single.groupItems = null;
          single.isSecondaryInGroup = false;
          single.groupLeadRef = null;
        }
        continue;
      }
      const lead = items.at(0);
      lead.groupItems = items;
      lead.isSecondaryInGroup = false;
      lead.groupLeadRef = null;
      for (let i = 1; i < items.length; i += 1) {
        const sec = items.at(i);
        sec.groupItems = null;
        sec.isSecondaryInGroup = true;
        sec.groupLeadRef = lead;
        sec.secondaryCardEl = this.findSecondaryCardRoot(sec.el, lead.el, turn);
        this.setSecondaryCardHidden(sec.secondaryCardEl, sec.el.classList.contains("gmc-collapsed-code"));
      }
    }
  }
}
window.GmcTurnBlockGrouperHelper = TurnBlockGrouperHelper;

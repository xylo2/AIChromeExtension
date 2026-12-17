// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type {
  BlockControlsUiTarget,
  BlockRenderManagerTarget,
  TrackedBlockItem,
} from "./block_controls_render";
import type { TurnGrouperRendererTarget, TurnGroupSpillTarget } from "./turn_group_renderer";
import { TurnGroupRendererHelper } from "./turn_group_renderer";

/**
 * Regroupement visuel des blocs de code d'un même tour de conversation,
 * rendu des lignes de groupe, purge DOM, bascule et mémorisation.
 */
export class TurnBlockGrouperHelper implements TurnGrouperRendererTarget {
  readonly purgedBlocksByTurn = new WeakMap<Element, Map<string, string>>();
  readonly MAX_SAFE_LINES = 75;

  /** Mémorise l'état purgé d'un bloc pour son tour parent. */
  rememberPurgedForTurn(
    turnRoot: Element | null,
    sig: string,
    customMessage: string
  ): void {
    if (!turnRoot || typeof turnRoot !== "object" || !sig) {
      return;
    }
    let turnMap = this.purgedBlocksByTurn.get(turnRoot);
    if (!turnMap) {
      turnMap = new Map<string, string>();
      this.purgedBlocksByTurn.set(turnRoot, turnMap);
    }
    turnMap.set(sig, customMessage);
  }

  /** Retourne le message de purge si déjà purgé dans ce tour. */
  getPurgedMessageForTurn(turnRoot: Element | null, sig: string): string | null {
    if (!turnRoot || typeof turnRoot !== "object" || !sig) {
      return null;
    }
    return this.purgedBlocksByTurn.get(turnRoot)?.get(sig) || null;
  }

  /** Rapatrie le code débordé dans le <pre> et masque les nœuds. */
  reintegrateSpilledIntoPre(
    item: TrackedBlockItem,
    combinedCode: string
  ): void {
    const hasNodes = Array.isArray(item?.spilledNodes)
      && item.spilledNodes.length > 0;
    if (!item?.el || !hasNodes) {
      return;
    }
    for (const node of item.spilledNodes) {
      node.classList?.add("gmc-spilled-hidden");
    }
    if (!item.isVirtualSegment && combinedCode && !item.spilledMerged) {
      const codeNode = item.el.tagName === "CODE"
        ? item.el
        : item.el.querySelector?.("code") || item.el;
      codeNode.textContent = combinedCode;
      item.spilledMerged = true;
    }
  }

  /** Applique la purge DOM en préservant les frères virtuels. */
  applyDomPurge(
    item: TrackedBlockItem,
    customMessage: string,
    purgeDomNode = true
  ): boolean {
    const {
      el,
      labelEl,
      purgeButtons,
      verifyBtn,
      batchBtn,
      headerName,
      spilledNodes,
    } = item;
    item.purged = true;
    item.purgeMessage = customMessage;
    item._capturedPayload = "";
    if (purgeDomNode) {
      const codeNode = el.tagName === "CODE"
        ? el
        : el.querySelector("code") || el;
      codeNode.textContent = headerName
        ? `${headerName} — ${customMessage}`
        : customMessage;
      el.setAttribute("data-gmc-purged", "true");
      el.classList.add("gmc-purged-code", "gmc-collapsed-code");
    }
    (spilledNodes || []).forEach((n) => n.remove());
    item.spilledNodes = [];
    if (labelEl) {
      labelEl.textContent = `✅ ${headerName || "Bloc"} — ${customMessage}`;
    }
    (purgeButtons || []).forEach((btn) => {
      btn.disabled = true;
      btn.classList.add("gmc-purged-btn");
    });
    if (batchBtn?.style) {
      batchBtn.disabled = true;
      batchBtn.style.display = "none";
    }
    if (verifyBtn && !(verifyBtn as HTMLButtonElement).disabled) {
      verifyBtn.title = "Vérifier ce bloc avec l'IA";
    }
    return true;
  }

  /** Remonte le DOM pour trouver la carte du bloc secondaire. */
  findSecondaryCardRoot(
    secEl: Element | null,
    leadEl: Element | null,
    turnRoot: Element | null
  ): Element | null {
    if (!secEl || secEl === leadEl || secEl.contains?.(leadEl)) {
      return null;
    }
    let curr: Element | null = secEl;
    for (let depth = 0; depth < 35 && curr && curr.parentElement; depth += 1) {
      const parent = curr.parentElement;
      const tag = String(parent.tagName || "").toUpperCase();
      const stopTags = ["BODY", "HTML", "MAIN", "ARTICLE"];
      if (parent === turnRoot || stopTags.includes(tag)) {
        break;
      }
      if (leadEl && parent.contains?.(leadEl)) {
        break;
      }
      const canQuery = typeof parent.querySelectorAll === "function";
      if (canQuery && parent.querySelectorAll("pre").length > 1) {
        break;
      }
      curr = parent;
    }
    return curr !== secEl ? curr : null;
  }
  /** Masque ou réaffiche le conteneur d'une carte secondaire. */
  setSecondaryCardHidden(cardEl: Element | null | undefined, hidden: boolean): void {
    if (!cardEl) {
      return;
    }
    cardEl.classList?.toggle("gmc-grouped-secondary-block", hidden);
    if (hidden) {
      cardEl.setAttribute?.("data-gmc-hidden-card", "true");
    } else {
      cardEl.removeAttribute?.("data-gmc-hidden-card");
    }
  }

  /** Masque l'avertissement natif et END_FILE après la carte. */
  hideNativeFooterCaution(
    spill: TurnGroupSpillTarget | null,
    wrapper: Element | null,
    pre: Element | null = null
  ): void {
    TurnGroupRendererHelper.hideNativeFooterCaution(spill, wrapper, pre);
  }

  /** Rend les lignes stables d'une carte multi-blocs. */
  renderGroupMembersList(
    item: TrackedBlockItem,
    members: TrackedBlockItem[],
    mgr: BlockRenderManagerTarget,
    controlsUi: BlockControlsUiTarget
  ): void {
    TurnGroupRendererHelper.renderGroupMembersList(
      this,
      item,
      members,
      mgr,
      controlsUi
    );
  }

  /** Bascule l'affichage d'un bloc seul ou secondaire. */
  toggleBlockDisplay(
    item: TrackedBlockItem,
    mgr: BlockRenderManagerTarget & {
      trackedBlocks?: TrackedBlockItem[];
      syncItem?: (it: TrackedBlockItem) => void;
      attachHeaderControls?: (pre: Element, it: TrackedBlockItem) => void;
    }
  ): void {
    const collapsed = item.el.classList.toggle("gmc-collapsed-code");
    const siblings = Array.isArray(mgr?.trackedBlocks)
      ? mgr.trackedBlocks.filter((b) => b?.el === item.el)
      : [item];
    for (const sib of siblings) {
      if (sib.toggleBtn) {
        sib.toggleBtn.textContent = collapsed ? "Afficher" : "Masquer";
      }
    }
    const leadItem = item.groupLeadRef || item;
    const leadParent = leadItem.el?.parentNode;
    const canMove = item.isSecondaryInGroup
      && item.el !== leadItem.el
      && leadParent
      && typeof leadParent.insertBefore === "function";
    if (canMove) {
      if (!collapsed && item.el.parentNode !== leadParent) {
        if (!item.origParent) {
          item.origParent = item.el.parentNode;
          item.origNextSibling = item.el.nextSibling;
        }
        leadParent.insertBefore(item.el, leadItem.el.nextSibling);
      } else if (
        collapsed
        && item.origParent
        && item.el.parentNode === leadParent
      ) {
        item.origParent.insertBefore(item.el, item.origNextSibling || null);
      }
      this.setSecondaryCardHidden(item.secondaryCardEl, collapsed);
    }
    mgr.syncItem?.(leadItem);
    mgr.attachHeaderControls?.(leadItem.el, leadItem);
  }

  /** Réinitialise l'état de groupement d'un bloc isolé. */
  resetSingleBlockGrouping(item: TrackedBlockItem | undefined): void {
    if (!item) {
      return;
    }
    item.groupItems = null;
    item.isSecondaryInGroup = false;
    item.groupLeadRef = null;
  }

  /** Rattache les blocs secondaires d'un tour sous lead. */
  bindTurnGroupItems(turn: Element, items: TrackedBlockItem[]): void {
    const lead = items[0]!;
    lead.groupItems = items;
    lead.isSecondaryInGroup = false;
    lead.groupLeadRef = null;
    for (let i = 1; i < items.length; i += 1) {
      const sec = items[i]!;
      this.resetSingleBlockGrouping(sec);
      sec.isSecondaryInGroup = true;
      sec.groupLeadRef = lead;
      sec.secondaryCardEl = this.findSecondaryCardRoot(sec.el, lead.el, turn);
      const isCol = sec.el.classList.contains("gmc-collapsed-code");
      this.setSecondaryCardHidden(sec.secondaryCardEl, isCol);
    }
  }

  /** Regroupe les blocs d'un même tour sous leur carte de tête. */
  groupTurnBlocks(
    trackedBlocks: TrackedBlockItem[],
    findTurnContainerFn: (el: Element | null) => Element | null
  ): void {
    const byTurn = new Map<Element, TrackedBlockItem[]>();
    for (const item of trackedBlocks) {
      if (item.secondaryCardEl) {
        this.setSecondaryCardHidden(item.secondaryCardEl, false);
        item.secondaryCardEl = null;
      }
      const turn = findTurnContainerFn(item.el);
      if (!turn || turn === document.body) {
        this.resetSingleBlockGrouping(item);
        continue;
      }
      if (!byTurn.has(turn)) {
        byTurn.set(turn, []);
      }
      byTurn.get(turn)!.push(item);
    }
    for (const [turn, items] of byTurn.entries()) {
      if (items.length <= 1) {
        this.resetSingleBlockGrouping(items[0]);
      } else {
        this.bindTurnGroupItems(turn, items);
      }
    }
  }
}

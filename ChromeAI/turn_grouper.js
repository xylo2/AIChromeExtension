// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Regroupement visuel des blocs de code d'un même tour de conversation,
 * rendu des lignes de groupe, purge DOM, bascule d'affichage et mémorisation.
 */
class TurnBlockGrouperHelper {
  /** Initialise la table de suivi des blocs déjà purgés par conteneur de tour. */
  constructor() {
    this.purgedBlocksByTurn = new WeakMap();
    this.MAX_SAFE_LINES = 75;
  }

  /** Mémorise l'état purgé d'un bloc uniquement pour son tour de conversation parent. */
  rememberPurgedForTurn(turnRoot, sig, customMessage) {
    if (!turnRoot || typeof turnRoot !== "object" || !sig) return;
    let turnMap = this.purgedBlocksByTurn.get(turnRoot);
    if (!turnMap) {
      turnMap = new Map();
      this.purgedBlocksByTurn.set(turnRoot, turnMap);
    }
    turnMap.set(sig, customMessage);
  }

  /** Retourne le message de purge si ce bloc a déjà été purgé dans ce même tour. */
  getPurgedMessageForTurn(turnRoot, sig) {
    if (!turnRoot || typeof turnRoot !== "object" || !sig) return null;
    return this.purgedBlocksByTurn.get(turnRoot)?.get(sig) || null;
  }

  /** Rapatrie le code débordé dans le <pre> et masque les nœuds débordés hors carte. */
  reintegrateSpilledIntoPre(item, combinedCode) {
    if (!item?.el || !Array.isArray(item.spilledNodes) || item.spilledNodes.length === 0) return;
    for (const node of item.spilledNodes) {
      node.classList?.add("gmc-spilled-hidden");
    }
    if (!item.isVirtualSegment && combinedCode && !item.spilledMerged) {
      const codeNode = item.el.tagName === "CODE" ? item.el : (item.el.querySelector?.("code") || item.el);
      codeNode.textContent = combinedCode;
      item.spilledMerged = true;
    }
  }
  /** Applique la purge DOM sur un bloc suivi tout en préservant les frères virtuels. */
  applyDomPurge(item, customMessage, purgeDomNode = true) {
    const { el, labelEl, purgeButtons, verifyBtn, batchBtn, headerName, spilledNodes } = item;
    item.purged = true;
    item.purgeMessage = customMessage;
    item._capturedPayload = "";
    if (purgeDomNode) {
      const codeNode = el.tagName === "CODE" ? el : (el.querySelector("code") || el);
      codeNode.textContent = headerName ? `${headerName} — ${customMessage}` : customMessage;
      el.setAttribute("data-gmc-purged", "true");
      el.classList.add("gmc-purged-code", "gmc-collapsed-code");
    }
    (spilledNodes || []).forEach((n) => n.remove());
    item.spilledNodes = [];
    if (labelEl) labelEl.textContent = `✅ ${headerName || "Bloc"} — ${customMessage}`;
    (purgeButtons || []).forEach((btn) => {
      btn.disabled = true;
      btn.classList.add("gmc-purged-btn");
    });
    if (batchBtn?.style) {
      batchBtn.disabled = true;
      batchBtn.style.display = "none";
    }
    if (verifyBtn && !verifyBtn.disabled) verifyBtn.title = "Vérifier ce bloc avec l'IA";
    return true;
  }

  /** Remonte le DOM pour trouver le conteneur de carte propre au bloc secondaire. */
  findSecondaryCardRoot(secEl, leadEl, turnRoot) {
    if (!secEl || secEl === leadEl || secEl.contains?.(leadEl)) return null;
    let curr = secEl;
    for (let depth = 0; depth < 35 && curr && curr.parentElement; depth += 1) {
      const parent = curr.parentElement;
      const tag = String(parent.tagName || "").toUpperCase();
      if (parent === turnRoot || ["BODY", "HTML", "MAIN", "ARTICLE"].includes(tag)) break;
      if (leadEl && parent.contains?.(leadEl)) break;
      if (typeof parent.querySelectorAll === "function" && parent.querySelectorAll("pre").length > 1) break;
      curr = parent;
    }
    return curr !== secEl ? curr : null;
  }

  /** Masque ou réaffiche le conteneur DOM d'une carte secondaire regroupée. */
  setSecondaryCardHidden(cardEl, hidden) {
    if (!cardEl) return;
    cardEl.classList?.toggle("gmc-grouped-secondary-block", hidden);
    if (hidden) cardEl.setAttribute?.("data-gmc-hidden-card", "true");
    else cardEl.removeAttribute?.("data-gmc-hidden-card");
  }
  /** Masque la mention native d'avertissement et === END_FILE === après la carte. */
  hideNativeFooterCaution(spill, wrapper, pre = null) {
    const cautionRe = /^(?:Utilisez le code avec pr[eé]caution\.?|Use code with caution\.?)$/i;
    if (wrapper && typeof wrapper.querySelectorAll === "function") {
      for (const node of Array.from(wrapper.querySelectorAll("div, p, span"))) {
        if (node.closest?.(".gmc-placeholder, pre, code") || !cautionRe.test(String(node.textContent || "").trim())) continue;
        const p = node.parentElement;
        (p && p !== wrapper && !p.querySelector?.("pre") ? p : node).classList?.add("gmc-hidden-native-footer");
      }
    }
    let sib = pre && spill ? spill.findEdgeSibling(pre, "next") : null;
    for (let steps = 0; sib && steps < 16; steps += 1) {
      const nextSib = sib.nextSibling;
      if (sib.nodeType === 1) {
        if (sib.classList?.contains("gmc-placeholder") || sib.querySelector?.("pre")) break;
        if (sib.classList?.contains("gmc-spilled-hidden")) { sib = nextSib; continue; }
        const txt = String(sib.textContent || "").trim();
        if (!txt) { sib = nextSib; continue; }
        const lines = txt.split("\n").map((l) => l.trim()).filter(Boolean);
        if (lines.length > 0 && lines.every((l) => spill.END_FILE_REGEX.test(l))) sib.classList?.add("gmc-spilled-hidden");
        else break;
      }
      sib = nextSib;
    }
  }

  /** Rend les lignes individuelles stables d'une carte regroupant plusieurs blocs d'un tour. */
  renderGroupMembersList(item, members, mgr, controlsUi) {
    if (members.some((m) => m.awaitingWatcherAck)) return;
    const rows = Array.from(item.groupListEl.children || []);
    const sameRows = rows.length === members.length && rows.every((r, idx) => r._memberRef === members[idx]);
    if (!sameRows) {
      while (item.groupListEl.firstChild) item.groupListEl.removeChild(item.groupListEl.firstChild);
    }
    members.forEach((m, idx) => {
      const row = sameRows ? rows[idx] : document.createElement("div");
      if (!sameRows) {
        row.className = "gmc-group-row";
        row._memberRef = m;
        const rowLbl = document.createElement("span");
        const rowActs = document.createElement("div");
        rowActs.className = "gmc-group-row-actions";
        if (!m._groupPurgeBtn) m._groupPurgeBtn = controlsUi.createPurgeBtn(m, (it) => mgr.copyAndPurgeSingle(it), (it) => mgr.captureTargetSnapshot?.(it));
        rowActs.append(m.toggleBtn, m._groupPurgeBtn);
        row.append(rowLbl, rowActs);
        item.groupListEl.appendChild(row);
      }
      const rowLbl = row.firstElementChild || Array.from(row.children || [])[0];
      if (mgr.isItemPurged(m)) {
        if (rowLbl) rowLbl.textContent = `✅ ${m.headerName} — ${m.purgeMessage || "Contenu copié et purgé"}`;
      } else {
        const mCode = mgr.extractSingleItemCode(m);
        const mLines = mCode ? mCode.split("\n").length : 0;
        const mSpill = Boolean(m.spilledNodes?.length > 0);
        m.hasSpill = mSpill;
        this.reintegrateSpilledIntoPre(m, mCode);
        const mSvg = controlsUi.isSvgCapableBadge(controlsUi.detectFileTypeBadge(m.headerName)) && Boolean(controlsUi.svgPreview?.hasSvg(mCode));
        if (mSvg && controlsUi.svgPreview?.bindHoverTarget) controlsUi.svgPreview.bindHoverTarget(row, () => mgr.extractSingleItemCode(m));
        row.classList?.toggle("gmc-row-spilled", mSpill);
        row.classList?.toggle("gmc-row-oversized", !mSpill && mLines > this.MAX_SAFE_LINES);
        if (rowLbl) rowLbl.textContent = mgr.formatLabel(m.headerName, mLines, mSpill, mSvg);
      }
      this.hideNativeFooterCaution(controlsUi.spill, null, m.el);
      if (m._groupPurgeBtn) {
        m._groupPurgeBtn.disabled = Boolean(mgr.isItemPurged(m) || m.awaitingWatcherAck);
        m._groupPurgeBtn.classList?.toggle("gmc-purged-btn", Boolean(mgr.isItemPurged(m)));
      }
    });
  }
  /** Bascule l'affichage d'un bloc (seul ou membre secondaire d'une carte groupée). */
  toggleBlockDisplay(item, mgr) {
    const collapsed = item.el.classList.toggle("gmc-collapsed-code");
    const siblings = Array.isArray(mgr?.trackedBlocks) ? mgr.trackedBlocks.filter((b) => b?.el === item.el) : [item];
    for (const sib of siblings) {
      if (sib.toggleBtn) sib.toggleBtn.textContent = collapsed ? "Afficher" : "Masquer";
    }
    const leadItem = item.groupLeadRef || item;
    if (item.isSecondaryInGroup && item.el !== leadItem.el && leadItem.el?.parentNode && typeof leadItem.el.parentNode.insertBefore === "function") {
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

  /** Réinitialise l'état de groupement d'un bloc isolé. */
  resetSingleBlockGrouping(item) {
    if (!item) return;
    item.groupItems = null;
    item.isSecondaryInGroup = false;
    item.groupLeadRef = null;
  }

  /** Rattache les blocs secondaires d'un tour sous leur bloc de tête lead. */
  bindTurnGroupItems(turn, items) {
    const lead = items.at(0);
    lead.groupItems = items;
    lead.isSecondaryInGroup = false;
    lead.groupLeadRef = null;
    for (let i = 1; i < items.length; i += 1) {
      const sec = items.at(i);
      this.resetSingleBlockGrouping(sec);
      sec.isSecondaryInGroup = true;
      sec.groupLeadRef = lead;
      sec.secondaryCardEl = this.findSecondaryCardRoot(sec.el, lead.el, turn);
      this.setSecondaryCardHidden(sec.secondaryCardEl, sec.el.classList.contains("gmc-collapsed-code"));
    }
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
      if (!turn || turn === document.body) { this.resetSingleBlockGrouping(item); continue; }
      if (!byTurn.has(turn)) byTurn.set(turn, []);
      byTurn.get(turn).push(item);
    }
    for (const [turn, items] of byTurn.entries()) {
      if (items.length <= 1) this.resetSingleBlockGrouping(items.at(0));
      else this.bindTurnGroupItems(turn, items);
    }
  }
}
window.GmcTurnBlockGrouperHelper = TurnBlockGrouperHelper;

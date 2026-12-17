// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type {
  BlockControlsUiTarget,
  BlockRenderManagerTarget,
  TrackedBlockItem,
} from "./block_controls_render";

/** Contrat minimal de SpillDetector utilisé par TurnGroupRendererHelper. */
export interface TurnGroupSpillTarget {
  END_FILE_REGEX: RegExp;
  findEdgeSibling(el: Element | null, direction: "prev" | "next"): Node | null;
}

/** Contrat minimal de TurnBlockGrouperHelper pour le rendu des membres. */
export interface TurnGrouperRendererTarget {
  MAX_SAFE_LINES: number;
  reintegrateSpilledIntoPre(item: TrackedBlockItem, combinedCode: string): void;
}

/** Rendu des lignes de groupe multi-blocs et masquage du pied natif. */
export class TurnGroupRendererHelper {
  /** Masque l'avertissement natif et END_FILE après la carte. */
  static hideNativeFooterCaution(
    spill: TurnGroupSpillTarget | null,
    wrapper: Element | null,
    pre: Element | null = null
  ): void {
    const cautionRe = new RegExp(
      "^(?:Utilisez le code avec pr[eé]caution\\.?"
        + "|Use code with caution\\.?)$",
      "i"
    );
    if (wrapper && typeof wrapper.querySelectorAll === "function") {
      const nodes = Array.from(wrapper.querySelectorAll("div, p, span"));
      for (const node of nodes) {
        const txt = String(node.textContent || "").trim();
        if (node.closest?.(".gmc-placeholder, pre, code")) continue;
        if (!cautionRe.test(txt)) continue;
        const p = node.parentElement;
        const target = p && p !== wrapper && !p.querySelector?.("pre")
          ? p
          : node;
        target.classList?.add("gmc-hidden-native-footer");
      }
    }
    let sib: Node | null = pre && spill ? spill.findEdgeSibling(pre, "next") : null;
    for (let steps = 0; sib && steps < 16; steps += 1) {
      const nextSib = sib.nextSibling;
      if (sib.nodeType === 1) {
        const el = sib as Element;
        const isStop = el.classList?.contains("gmc-placeholder")
          || Boolean(el.querySelector?.("pre"));
        if (isStop) break;
        if (el.classList?.contains("gmc-spilled-hidden")) {
          sib = nextSib;
          continue;
        }
        const txt = String(el.textContent || "").trim();
        if (!txt) {
          sib = nextSib;
          continue;
        }
        const lines = txt.split("\n").map((l) => l.trim()).filter(Boolean);
        const allEnd = lines.length > 0
          && lines.every((l) => spill!.END_FILE_REGEX.test(l));
        if (allEnd) el.classList?.add("gmc-spilled-hidden");
        else break;
      }
      sib = nextSib;
    }
  }
  /** Met à jour le libellé et les classes d'une ligne de membre. */
  static updateMemberRow(
    grouper: TurnGrouperRendererTarget,
    row: HTMLElement,
    m: TrackedBlockItem,
    mgr: BlockRenderManagerTarget,
    controlsUi: BlockControlsUiTarget
  ): void {
    const rowLbl = row.firstElementChild || Array.from(row.children || [])[0];
    if (mgr.isItemPurged(m)) {
      const msg = m.purgeMessage || "Contenu copié et purgé";
      if (rowLbl) rowLbl.textContent = `✅ ${m.headerName} — ${msg}`;
    } else {
      const mCode = mgr.extractSingleItemCode(m);
      const mLines = mCode ? mCode.split("\n").length : 0;
      const mSpill = Boolean(m.hasSpill || (m.spilledNodes?.length || 0) > 0);
      m.hasSpill = mSpill;
      grouper.reintegrateSpilledIntoPre(m, mCode);
      const badge = controlsUi.detectFileTypeBadge(m.headerName);
      const mSvg = controlsUi.isSvgCapableBadge(badge)
        && Boolean(controlsUi.svgPreview?.hasSvg(mCode));
      if (mSvg && controlsUi.svgPreview?.bindHoverTarget) {
        controlsUi.svgPreview.bindHoverTarget(
          row,
          () => mgr.extractSingleItemCode(m)
        );
      }
      row.classList?.toggle("gmc-row-spilled", mSpill);
      const isOver = !mSpill && mLines > grouper.MAX_SAFE_LINES;
      row.classList?.toggle("gmc-row-oversized", isOver);
      if (rowLbl) {
        rowLbl.textContent = mgr.formatLabel(
          m.headerName,
          mLines,
          mSpill,
          mSvg
        );
      }
    }
    TurnGroupRendererHelper.hideNativeFooterCaution(
      controlsUi.spill as unknown as TurnGroupSpillTarget,
      null,
      m.el
    );
    if (m._groupPurgeBtn) {
      const disabled = Boolean(mgr.isItemPurged(m) || m.awaitingWatcherAck);
      m._groupPurgeBtn.disabled = disabled;
      m._groupPurgeBtn.classList?.toggle(
        "gmc-purged-btn",
        Boolean(mgr.isItemPurged(m))
      );
    }
  }
  /** Rend les lignes stables d'une carte multi-blocs. */
  static renderGroupMembersList(
    grouper: TurnGrouperRendererTarget,
    item: TrackedBlockItem,
    members: TrackedBlockItem[],
    mgr: BlockRenderManagerTarget,
    controlsUi: BlockControlsUiTarget
  ): void {
    if (members.some((m) => m.awaitingWatcherAck)) return;
    type GroupRowEl = HTMLDivElement & { _memberRef?: TrackedBlockItem };
    const rows = Array.from(item.groupListEl.children || []) as GroupRowEl[];
    const sameRows = rows.length === members.length
      && rows.every((r, idx) => r._memberRef === members[idx]);
    if (!sameRows) {
      while (item.groupListEl.firstChild) {
        item.groupListEl.removeChild(item.groupListEl.firstChild);
      }
    }
    members.forEach((m, idx) => {
      const row: GroupRowEl = sameRows
        ? rows[idx]!
        : (document.createElement("div") as GroupRowEl);
      if (!sameRows) {
        row.className = "gmc-group-row";
        row._memberRef = m;
        const rowLbl = document.createElement("span");
        const rowActs = document.createElement("div");
        rowActs.className = "gmc-group-row-actions";
        if (!m._groupPurgeBtn) {
          m._groupPurgeBtn = controlsUi.createPurgeBtn(
            m,
            (it) => mgr.copyAndPurgeSingle(it),
            (it) => mgr.captureTargetSnapshot?.(it)
          );
        }
        if (m.toggleBtn) rowActs.append(m.toggleBtn, m._groupPurgeBtn);
        else rowActs.append(m._groupPurgeBtn);
        row.append(rowLbl, rowActs);
        item.groupListEl.appendChild(row);
      }
      TurnGroupRendererHelper.updateMemberRow(
        grouper,
        row,
        m,
        mgr,
        controlsUi
      );
    });
  }
}

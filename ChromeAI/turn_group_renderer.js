// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Rendu des lignes de groupe multi-blocs et masquage du pied natif. */
class TurnGroupRendererHelper {
  /** Masque l'avertissement natif et END_FILE après la carte. */
  static hideNativeFooterCaution(spill, wrapper, pre = null) {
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
    let sib = pre && spill ? spill.findEdgeSibling(pre, "next") : null;
    for (let steps = 0; sib && steps < 16; steps += 1) {
      const nextSib = sib.nextSibling;
      if (sib.nodeType === 1) {
        const isStop = sib.classList?.contains("gmc-placeholder")
          || sib.querySelector?.("pre");
        if (isStop) break;
        if (sib.classList?.contains("gmc-spilled-hidden")) {
          sib = nextSib;
          continue;
        }
        const txt = String(sib.textContent || "").trim();
        if (!txt) {
          sib = nextSib;
          continue;
        }
        const lines = txt.split("\n").map((l) => l.trim()).filter(Boolean);
        const allEnd = lines.length > 0
          && lines.every((l) => spill.END_FILE_REGEX.test(l));
        if (allEnd) sib.classList?.add("gmc-spilled-hidden");
        else break;
      }
      sib = nextSib;
    }
  }
  /** Met à jour le libellé et les classes d'une ligne de membre. */
  static updateMemberRow(grouper, row, m, mgr, controlsUi) {
    const rowLbl = row.firstElementChild || Array.from(row.children || [])[0];
    if (mgr.isItemPurged(m)) {
      const msg = m.purgeMessage || "Contenu copié et purgé";
      if (rowLbl) rowLbl.textContent = `✅ ${m.headerName} — ${msg}`;
    } else {
      const mCode = mgr.extractSingleItemCode(m);
      const mLines = mCode ? mCode.split("\n").length : 0;
      const mSpill = Boolean(m.spilledNodes?.length > 0);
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
          m.headerName, mLines, mSpill, mSvg
        );
      }
    }
    TurnGroupRendererHelper.hideNativeFooterCaution(
      controlsUi.spill, null, m.el
    );
    if (m._groupPurgeBtn) {
      const disabled = Boolean(mgr.isItemPurged(m) || m.awaitingWatcherAck);
      m._groupPurgeBtn.disabled = disabled;
      m._groupPurgeBtn.classList?.toggle(
        "gmc-purged-btn", Boolean(mgr.isItemPurged(m))
      );
    }
  }

  /** Rend les lignes stables d'une carte multi-blocs. */
  static renderGroupMembersList(grouper, item, members, mgr, controlsUi) {
    if (members.some((m) => m.awaitingWatcherAck)) return;
    const rows = Array.from(item.groupListEl.children || []);
    const sameRows = rows.length === members.length
      && rows.every((r, idx) => r._memberRef === members[idx]);
    if (!sameRows) {
      while (item.groupListEl.firstChild) {
        item.groupListEl.removeChild(item.groupListEl.firstChild);
      }
    }
    members.forEach((m, idx) => {
      const row = sameRows ? rows[idx] : document.createElement("div");
      if (!sameRows) {
        row.className = "gmc-group-row";
        row._memberRef = m;
        const rowLbl = document.createElement("span");
        const rowActs = document.createElement("div");
        rowActs.className = "gmc-group-row-actions";
        if (!m._groupPurgeBtn) {
          m._groupPurgeBtn = controlsUi.createPurgeBtn(
            m, (it) => mgr.copyAndPurgeSingle(it),
            (it) => mgr.captureTargetSnapshot?.(it)
          );
        }
        rowActs.append(m.toggleBtn, m._groupPurgeBtn);
        row.append(rowLbl, rowActs);
        item.groupListEl.appendChild(row);
      }
      TurnGroupRendererHelper.updateMemberRow(
        grouper, row, m, mgr, controlsUi
      );
    });
  }
}

window.GmcTurnGroupRendererHelper = TurnGroupRendererHelper;

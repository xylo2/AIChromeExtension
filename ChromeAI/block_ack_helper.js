// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Extraction, normalisation d'en-tête, scan et acquittement monotone
 * auprès de watch_clipboard avant purge DOM.
 */
class BlockAckHelper {
  /** Calcule une empreinte stable par en-tête et début de contenu. */
  static computeBlockSignature(headerName, rawCode) {
    const hdr = String(headerName || "").trim();
    if (!hdr) return "";
    const compact = String(rawCode || "").replace(/\s+/g, " ").trim().slice(0, 160);
    return `${hdr}|${compact}`;
  }

  /** Garantit la présence de la balise FILE / FILE_PART / DELETE_FILE en 1re ligne. */
  static ensureHeaderLine(headerName, codeText, spill, isDelete = false) {
    const hdr = String(headerName || "").trim();
    const body = String(codeText || "").trim();
    if (!hdr || hdr === "image.svg") return body;
    const firstLine = spill
      ? spill.findFirstNonEmptyLine(body)
      : (body.split("\n").map((l) => l.trim()).find(Boolean) || "");
    const tagRe = spill?.FILE_TAG_REGEX || /^(?:(?:#|\/\/)\s*)?=== (?:FILE(?:_PART)?|DELETE_FILE):\s*(.+?)\s*===\s*$/;
    if (tagRe.test(firstLine)) return body;
    if (isDelete) return `=== DELETE_FILE: ${hdr} ===\n=== END_FILE ===`;
    const tag = hdr.includes("|") ? `=== FILE_PART: ${hdr} ===` : `=== FILE: ${hdr} ===`;
    return body ? `${tag}\n${body}` : tag;
  }

  /** Extrait les en-têtes cibles uniques d'une liste de blocs suivis. */
  static collectTargetHeaders(targets) {
    const headers = [];
    for (const item of targets || []) {
      const clean = String(item?.headerName || "").trim().replace(/\\/g, "/").replace(/\s+/g, " ");
      if (clean && clean !== "image.svg" && !headers.includes(clean)) {
        headers.push(clean);
      }
    }
    return headers;
  }

  /** Résout la liste de blocs à jour en cas de re-render DOM récent. */
  static resolveLiveTargets(targets, mgr) {
    const raw = Array.isArray(targets) ? targets.filter(Boolean) : [];
    if (raw.some((it) => it?.el && it.el.isConnected === false)) {
      mgr.scan(false);
    }
    return raw.map((it) => {
      if (!it?.el || it.el.isConnected !== false) return it;
      return mgr.trackedBlocks.find((b) => b?.headerName === it.headerName && !mgr.isItemPurged(b)) || it;
    });
  }
  /** Extrait le code complet (bloc ou segment virtuel + débordement) avec en-tête garanti. */
  static extractSingleItemCode(item, mgr) {
    const isDel = Boolean(item?.isDeleteBlock);
    if (mgr.isItemPurged(item) && item.cachedCombinedCode) {
      return BlockAckHelper.ensureHeaderLine(item.headerName, item.cachedCombinedCode, mgr.spill, isDel);
    }
    if (item?.isVirtualSegment) {
      let extraAfter = "";
      if (item.isLastVirtualSegment) {
        const sp = mgr.spill.collect(item.el);
        item.spilledNodes = sp.nodes;
        extraAfter = sp.afterText;
      }
      const rawSeg = [item.virtualRawCode, extraAfter].filter(Boolean).join("\n");
      const combinedSeg = BlockAckHelper.ensureHeaderLine(item.headerName, rawSeg, mgr.spill, isDel);
      if (combinedSeg) item.cachedCombinedCode = combinedSeg;
      return combinedSeg;
    }
    const baseCode = mgr.spill.extractRawCode(item.el);
    const sp = mgr.spill.collect(item.el);
    item.spilledNodes = sp.nodes;
    const rawFull = [sp.beforeText, baseCode, sp.afterText].filter(Boolean).join("\n");
    const combined = BlockAckHelper.ensureHeaderLine(item.headerName, rawFull, mgr.spill, isDel);
    if (combined) item.cachedCombinedCode = combined;
    return combined;
  }

  /** Extrait le code d'un bloc seul ou de tout un groupe de tour. */
  static extractCombinedCode(item, mgr) {
    if (Array.isArray(item?.groupItems) && item.groupItems.length > 1) {
      return item.groupItems.map((m) => BlockAckHelper.extractSingleItemCode(m, mgr)).filter(Boolean).join("\n\n");
    }
    return BlockAckHelper.extractSingleItemCode(item, mgr);
  }

  /** Envoie un message au service worker en gérant chrome.runtime.lastError. */
  static sendRuntimeMessage(payload) {
    return new Promise((resolve) => {
      if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
        resolve(null);
        return;
      }
      try {
        chrome.runtime.sendMessage(payload, (res) => {
          resolve(chrome.runtime?.lastError ? null : (res || null));
        });
      } catch (_err) {
        resolve(null);
      }
    });
  }
  /** Vérifie par compteur monotone que tous les en-têtes attendus ont été acquittés. */
  static hasConfirmedHeaders(statusObj, expectedHeaders, baseSeq = 0, baseCounts = null) {
    if (!statusObj || !statusObj.running) return true;
    if (Number(statusObj.processedSeq || 0) <= Number(baseSeq || 0)) return false;
    const counts = statusObj.processedHeaderCounts || {};
    const ackList = Array.isArray(statusObj.processedHeaders) ? statusObj.processedHeaders : [];
    return expectedHeaders.every((hdr) => {
      if (baseCounts && typeof baseCounts.get === "function" && baseCounts.has(hdr)) {
        return Number(counts[hdr] || 0) > Number(baseCounts.get(hdr) || 0);
      }
      return ackList.includes(hdr);
    });
  }

  /** Met à jour l'état d'attente visuelle d'un bloc (y compris HTMLCollection sans .at()). */
  static syncSingleTargetPending(item, statusMsg = "") {
    if (!item) return;
    const awaiting = Boolean(statusMsg);
    item.awaitingWatcherAck = awaiting;
    if (item.batchBtn) {
      item.batchBtn.disabled = awaiting;
      if (awaiting) {
        if (!item.batchBtn.dataset) item.batchBtn.dataset = {};
        if (!item.batchBtn.dataset.origLabel) item.batchBtn.dataset.origLabel = item.batchBtn.textContent || "";
        item.batchBtn.textContent = statusMsg;
      } else if (item.batchBtn.dataset?.origLabel) {
        item.batchBtn.textContent = item.batchBtn.dataset.origLabel;
        delete item.batchBtn.dataset.origLabel;
      }
    }
    for (const btn of item.purgeButtons || []) {
      if (btn) btn.disabled = awaiting;
    }
    for (const row of Array.from(item.groupListEl?.children || [])) {
      const lbl = row?.firstElementChild || Array.from(row?.children || [])[0];
      if (!lbl) continue;
      if (awaiting) {
        if (!lbl.dataset) lbl.dataset = {};
        if (!lbl.dataset.origTxt) lbl.dataset.origTxt = lbl.textContent || "";
        lbl.textContent = `${lbl.dataset.origTxt} — ${statusMsg}`;
      } else if (lbl.dataset?.origTxt) {
        lbl.textContent = lbl.dataset.origTxt;
        delete lbl.dataset.origTxt;
      }
    }
  }
  /** Copie les blocs ciblés, attend confirmation du watcher puis purge le DOM. */
  static async copyAndPurgeTargets(targets, isAutoCycle, mgr) {
    const readyTargets = BlockAckHelper.resolveLiveTargets(targets, mgr).filter((it) => !mgr.isItemPurged(it) && !it.awaitingWatcherAck);
    if (readyTargets.length === 0) return 0;
    const payload = readyTargets.map((it) => { const s = it._capturedPayload || BlockAckHelper.extractSingleItemCode(it, mgr); it._capturedPayload = ""; return s; }).filter(Boolean).join("\n\n");
    if (!payload || !(await BlockAckHelper.copyAndConfirmBeforePurge(readyTargets, payload, mgr))) return 0;
    let purgedCount = 0;
    for (const item of readyTargets) {
      if (mgr.purgeDomOnly(item)) purgedCount += 1;
    }
    if (purgedCount > 0) {
      mgr.refreshAllBlockControls();
      mgr.onPurge?.();
      if (!isAutoCycle) mgr.onManualCopy?.();
      const lastItem = readyTargets.at(-1);
      if (lastItem && !isAutoCycle && !mgr.hasNextUnpurgedBlock(lastItem)) mgr.maybeAutoSendSuite(lastItem);
    }
    return purgedCount;
  }

  /** Copie dans le presse-papiers et vérifie la prise en compte avant purge. */
  static async copyAndConfirmBeforePurge(targets, payload, mgr) {
    const expectedHeaders = BlockAckHelper.collectTargetHeaders(targets);
    targets.forEach((it) => BlockAckHelper.syncSingleTargetPending(it, "⏳ Envoi..."));
    try {
      const directRes = await BlockAckHelper.sendRuntimeMessage({ type: "PROCESS_CLIPBOARD_DIRECT", text: payload });
      if (directRes?.ok && !directRes?.ignored) return true;
      const clip = typeof navigator !== "undefined" ? navigator?.clipboard : window?.navigator?.clipboard;
      if (clip?.writeText) await clip.writeText(payload);
      const baseline = await BlockAckHelper.sendRuntimeMessage({ type: "REFRESH_STATUS" });
      if (!baseline || !baseline.running || expectedHeaders.length === 0) return true;
      const baseSeq = Number(baseline.processedSeq || 0);
      const baseCounts = new Map(Object.entries(baseline.processedHeaderCounts || {}));
      const deadline = Date.now() + 2600;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 220));
        const st = await BlockAckHelper.sendRuntimeMessage({ type: "REFRESH_STATUS" });
        if (BlockAckHelper.hasConfirmedHeaders(st, expectedHeaders, baseSeq, baseCounts)) return true;
      }
      return false;
    } catch (_err) {
      return false;
    } finally {
      targets.forEach((it) => { BlockAckHelper.syncSingleTargetPending(it, ""); if (it?.el && it?.cardEl) mgr.syncItem(it); });
    }
  }

  /** Parcourt les balises <pre> du document et enregistre les nouveaux blocs détectés. */
  static scanDocumentBlocks(mgr, preExisting = false) {
    mgr.pruneDisconnectedBlocks();
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return;
    for (const pre of document.querySelectorAll("pre")) {
      if (pre.getAttribute("data-gmc-processed") === "true") continue;
      const rawCode = mgr.spill.extractRawCode(pre);
      const isDel = mgr.isDeleteHeader(rawCode);
      if (!rawCode.includes("\n") && !preExisting && !isDel) continue;
      const headerName = mgr.detectHeaderName(rawCode);
      if (!headerName || !mgr.controlsUi) continue;
      pre.setAttribute("data-gmc-processed", "true");
      const merged = typeof mgr.spill.splitMergedBlocks === "function" ? mgr.spill.splitMergedBlocks(rawCode) : [];
      if (merged.length > 1) {
        merged.forEach((seg, idx) => mgr.registerTrackedSegment(
          pre, { ...seg, isVirtualSegment: true, isLastVirtualSegment: idx === merged.length - 1 }, preExisting, idx === 0
        ));
      } else {
        mgr.registerTrackedSegment(pre, { headerName, isDeleteBlock: isDel, code: rawCode }, preExisting, true);
      }
    }
    mgr.groupTurnBlocks();
    mgr.refreshAllBlockControls();
  }
}
window.GmcBlockAckHelper = BlockAckHelper;

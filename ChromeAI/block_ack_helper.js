// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Acquittement monotone avant purge DOM et délégation vers GmcBlockScanHelper.
 */
class BlockAckHelper {
  /** Retourne le module auxiliaire de scan s'il est chargé. */
  static scanHelper() {
    return globalThis.GmcBlockScanHelper || null;
  }

  /** Calcule une empreinte stable par en-tête et début de code. */
  static computeBlockSignature(headerName, rawCode) {
    const helper = BlockAckHelper.scanHelper();
    if (helper) return helper.computeBlockSignature(headerName, rawCode);
    const hdr = String(headerName || "").trim();
    if (!hdr) return "";
    const preview = String(rawCode || "").replace(/\s+/g, " ").trim().slice(0, 160);
    return `${hdr}|${preview}`;
  }

  /** Garantit la balise FILE / FILE_PART / DELETE_FILE en 1re ligne. */
  static ensureHeaderLine(headerName, codeText, spill, isDelete = false) {
    const helper = BlockAckHelper.scanHelper();
    if (helper) return helper.ensureHeaderLine(headerName, codeText, spill, isDelete);
    const hdr = String(headerName || "").trim();
    const body = String(codeText || "").trim();
    if (!hdr || hdr === "image.svg") return body;
    if (isDelete) return `=== DELETE_FILE: ${hdr} ===\n=== END_FILE ===`;
    const kind = hdr.includes("|") ? "FILE_PART" : "FILE";
    const tag = `=== ${kind}: ${hdr} ===`;
    return body ? `${tag}\n${body}` : tag;
  }

  /** Collecte les en-têtes cibles uniques d'une liste de blocs. */
  static collectTargetHeaders(targets) {
    const helper = BlockAckHelper.scanHelper();
    if (helper) return helper.collectTargetHeaders(targets);
    const headers = [];
    for (const item of targets || []) {
      const clean = String(item?.headerName || "").trim().replace(/\\/g, "/").replace(/\s+/g, " ");
      if (clean && clean !== "image.svg" && !headers.includes(clean)) {
        headers.push(clean);
      }
    }
    return headers;
  }

  /** Résout la liste de blocs actifs après re-render DOM éventuel. */
  static resolveLiveTargets(targets, mgr) {
    const helper = BlockAckHelper.scanHelper();
    if (helper) return helper.resolveLiveTargets(targets, mgr);
    return Array.isArray(targets) ? targets.filter(Boolean) : [];
  }

  /** Extrait le code complet d'un bloc avec débordement et en-tête. */
  static extractSingleItemCode(item, mgr) {
    const helper = BlockAckHelper.scanHelper();
    if (helper) return helper.extractSingleItemCode(item, mgr);
    const base = item?.isVirtualSegment ? item.virtualRawCode : mgr.spill.extractRawCode(item.el);
    return BlockAckHelper.ensureHeaderLine(item.headerName, base, mgr.spill, Boolean(item?.isDeleteBlock));
  }

  /** Parcourt les balises <pre> et enregistre les nouveaux blocs. */
  static scanDocumentBlocks(mgr, preExisting = false) {
    const helper = BlockAckHelper.scanHelper();
    if (helper) {
      helper.scanDocumentBlocks(mgr, preExisting);
      return;
    }
    mgr.pruneDisconnectedBlocks();
  }

  /** Extrait le code combiné d'un bloc seul ou d'un groupe de tour. */
  static extractCombinedCode(item, mgr) {
    if (Array.isArray(item?.groupItems) && item.groupItems.length > 1) {
      const parts = [];
      for (const member of item.groupItems) {
        const extracted = BlockAckHelper.extractSingleItemCode(member, mgr);
        if (extracted) parts.push(extracted);
      }
      return parts.join("\n\n");
    }
    return BlockAckHelper.extractSingleItemCode(item, mgr);
  }

  /** Envoie un message au service worker en gérant lastError. */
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

  /** Vérifie par compteur monotone l'acquittement des en-têtes. */
  static hasConfirmedHeaders(st, expected, baseSeq = 0, baseCounts = null) {
    if (!st || !st.running) return true;
    if (Number(st.processedSeq || 0) <= Number(baseSeq || 0)) return false;
    const counts = st.processedHeaderCounts || {};
    const acks = Array.isArray(st.processedHeaders) ? st.processedHeaders : [];
    for (const hdr of expected) {
      const ok = baseCounts?.has?.(hdr)
        ? Number(counts[hdr] || 0) > Number(baseCounts.get(hdr) || 0)
        : acks.includes(hdr);
      if (!ok) return false;
    }
    return true;
  }

  /** Met à jour le libellé temporaire d'un élément pendant l'envoi. */
  static setPendingLabel(el, key, statusMsg, suffix = false) {
    if (!el) return;
    if (statusMsg) {
      el.dataset ||= {};
      if (!el.dataset[key]) el.dataset[key] = el.textContent || "";
      el.textContent = suffix ? `${el.dataset[key]} — ${statusMsg}` : statusMsg;
      return;
    }
    if (el.dataset?.[key]) {
      el.textContent = el.dataset[key];
      delete el.dataset[key];
    }
  }

  /** Met à jour l'état d'attente visuelle d'un bloc suivi. */
  static syncSingleTargetPending(item, statusMsg = "") {
    if (!item) return;
    const awaiting = Boolean(statusMsg);
    item.awaitingWatcherAck = awaiting;
    if (item.batchBtn) {
      item.batchBtn.disabled = awaiting;
      BlockAckHelper.setPendingLabel(item.batchBtn, "origLabel", statusMsg, false);
    }
    for (const btn of item.purgeButtons || []) {
      if (btn) btn.disabled = awaiting;
    }
    for (const row of Array.from(item.groupListEl?.children || [])) {
      const lbl = row?.firstElementChild || Array.from(row?.children || [])[0];
      BlockAckHelper.setPendingLabel(lbl, "origTxt", statusMsg, true);
    }
  }

  /** Copie les blocs ciblés, attend confirmation puis purge le DOM. */
  static async copyAndPurgeTargets(targets, isAutoCycle, mgr) {
    const live = BlockAckHelper.resolveLiveTargets(targets, mgr);
    const ready = live.filter((it) => !mgr.isItemPurged(it) && !it.awaitingWatcherAck);
    if (ready.length === 0) return 0;
    const chunks = [];
    for (const it of ready) {
      const text = it._capturedPayload || BlockAckHelper.extractSingleItemCode(it, mgr);
      it._capturedPayload = "";
      if (text) chunks.push(text);
    }
    const payload = chunks.join("\n\n");
    const confirmed = payload && await BlockAckHelper.copyAndConfirmBeforePurge(ready, payload, mgr);
    if (!confirmed) return 0;
    let purgedCount = 0;
    for (const item of ready) {
      if (mgr.purgeDomOnly(item)) purgedCount += 1;
    }
    if (purgedCount > 0) {
      mgr.refreshAllBlockControls();
      mgr.onPurge?.();
      if (!isAutoCycle) mgr.onManualCopy?.();
      const last = ready.at(-1);
      if (last && !isAutoCycle && !mgr.hasNextUnpurgedBlock(last)) {
        mgr.maybeAutoSendSuite(last);
      }
    }
    return purgedCount;
  }

  /** Copie dans le presse-papiers et vérifie l'acquittement. */
  static async copyAndConfirmBeforePurge(targets, payload, mgr) {
    const expected = BlockAckHelper.collectTargetHeaders(targets);
    for (const item of targets) {
      BlockAckHelper.syncSingleTargetPending(item, "⏳ Envoi...");
    }
    try {
      const direct = await BlockAckHelper.sendRuntimeMessage({
        type: "PROCESS_CLIPBOARD_DIRECT",
        text: payload
      });
      if (direct?.ok && !direct?.ignored) return true;
      const clip = typeof navigator !== "undefined"
        ? navigator?.clipboard
        : window?.navigator?.clipboard;
      if (clip?.writeText) await clip.writeText(payload);
      const base = await BlockAckHelper.sendRuntimeMessage({ type: "REFRESH_STATUS" });
      if (!base || !base.running || expected.length === 0) return true;
      const baseSeq = Number(base.processedSeq || 0);
      const baseCounts = new Map(Object.entries(base.processedHeaderCounts || {}));
      const deadline = Date.now() + 2600;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 220));
        const st = await BlockAckHelper.sendRuntimeMessage({ type: "REFRESH_STATUS" });
        if (BlockAckHelper.hasConfirmedHeaders(st, expected, baseSeq, baseCounts)) {
          return true;
        }
      }
      return false;
    } catch (_err) {
      return false;
    } finally {
      for (const item of targets) {
        BlockAckHelper.syncSingleTargetPending(item, "");
        if (item?.el && item?.cardEl) mgr.syncItem(item);
      }
    }
  }
}
globalThis.GmcBlockAckHelper = BlockAckHelper;
if (typeof window !== "undefined") {
  window.GmcBlockAckHelper = BlockAckHelper;
}

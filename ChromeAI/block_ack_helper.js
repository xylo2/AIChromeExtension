// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Acquittement monotone avant purge DOM et repli autonome de scan. */
class BlockAckHelper {
  /** Retourne le module auxiliaire de scan s'il est chargé. */
  static scanHelper() {
    return globalThis.GmcBlockScanHelper || null;
  }

  /** Calcule une empreinte stable par en-tête et début de code. */
  static computeBlockSignature(headerName, rawCode) {
    const h = BlockAckHelper.scanHelper();
    if (h) return h.computeBlockSignature(headerName, rawCode);
    const hdr = String(headerName || "").trim();
    const head = String(rawCode || "").replace(/\s+/g, " ").trim();
    return hdr ? `${hdr}|${head.slice(0, 160)}` : "";
  }

  /** Garantit la balise FILE / FILE_PART / DELETE_FILE en 1re ligne. */
  static ensureHeaderLine(headerName, codeText, spill, isDelete = false) {
    const h = BlockAckHelper.scanHelper();
    if (h) return h.ensureHeaderLine(headerName, codeText, spill, isDelete);
    const hdr = String(headerName || "").trim();
    const body = String(codeText || "").trim();
    if (!hdr || hdr === "image.svg") return body;
    const first = spill
      ? spill.findFirstNonEmptyLine(body)
      : (body.split("\n").map((l) => l.trim()).find(Boolean) || "");
    const re = /^(?:(?:#|\/\/)\s*)?=== (?:FILE(?:_PART)?|DELETE_FILE):/;
    if ((spill?.FILE_TAG_REGEX || re).test(first)) return body;
    if (isDelete) return `=== DELETE_FILE: ${hdr} ===\n=== END_FILE ===`;
    const tag = `=== ${hdr.includes("|") ? "FILE_PART" : "FILE"}: ${hdr} ===`;
    return body ? `${tag}\n${body}` : tag;
  }

  /** Collecte les en-têtes cibles uniques d'une liste de blocs. */
  static collectTargetHeaders(targets) {
    const h = BlockAckHelper.scanHelper();
    if (h) return h.collectTargetHeaders(targets);
    const out = new Array();
    for (const item of targets || new Array()) {
      const clean = String(item?.headerName || "")
        .trim().replace(/\\/g, "/").replace(/\s+/g, " ");
      if (clean && clean !== "image.svg" && !out.includes(clean)) {
        out.push(clean);
      }
    }
    return out;
  }
  /** Résout la liste de blocs actifs après re-render DOM éventuel. */
  static resolveLiveTargets(targets, mgr) {
    const h = BlockAckHelper.scanHelper();
    if (h) return h.resolveLiveTargets(targets, mgr);
    const raw = Array.isArray(targets) ? targets.filter(Boolean) : new Array();
    if (raw.some((it) => it?.el && it.el.isConnected === false)) mgr.scan(false);
    return raw.map((it) => {
      if (!it?.el || it.el.isConnected !== false) return it;
      return mgr.trackedBlocks.find(
        (b) => b?.headerName === it.headerName && !mgr.isItemPurged(b)
      ) || it;
    });
  }

  /** Extrait le code complet d'un bloc avec débordement et en-tête. */
  static extractSingleItemCode(item, mgr) {
    const h = BlockAckHelper.scanHelper();
    if (h) return h.extractSingleItemCode(item, mgr);
    const isDel = Boolean(item?.isDeleteBlock);
    if (mgr.isItemPurged(item) && item.cachedCombinedCode) {
      return BlockAckHelper.ensureHeaderLine(
        item.headerName, item.cachedCombinedCode, mgr.spill, isDel
      );
    }
    const base = item?.isVirtualSegment
      ? item.virtualRawCode : mgr.spill.extractRawCode(item.el);
    const sp = (!item?.isVirtualSegment || item.isLastVirtualSegment)
      ? mgr.spill.collect(item.el) : null;
    if (sp) item.spilledNodes = sp.nodes;
    const raw = [sp?.beforeText, base, sp?.afterText].filter(Boolean).join("\n");
    const out = BlockAckHelper.ensureHeaderLine(
      item.headerName, raw, mgr.spill, isDel
    );
    if (out) item.cachedCombinedCode = out;
    return out;
  }

  /** Parcourt les balises pre et enregistre les nouveaux blocs. */
  static scanDocumentBlocks(mgr, preExisting = false) {
    const h = BlockAckHelper.scanHelper();
    if (h) return h.scanDocumentBlocks(mgr, preExisting);
    mgr.pruneDisconnectedBlocks();
    if (typeof document?.querySelectorAll !== "function") return;
    for (const pre of document.querySelectorAll("pre")) {
      if (pre.getAttribute("data-gmc-processed") === "true") continue;
      const raw = mgr.spill.extractRawCode(pre);
      const isDel = mgr.isDeleteHeader(raw);
      if (!raw.includes("\n") && !preExisting && !isDel) continue;
      const headerName = mgr.detectHeaderName(raw);
      if (!headerName || !mgr.controlsUi) continue;
      pre.setAttribute("data-gmc-processed", "true");
      const merged = mgr.spill.splitMergedBlocks?.(raw) || new Array();
      if (merged.length > 1) {
        merged.forEach((seg, idx) => {
          const isLastVirtualSegment = idx === merged.length - 1;
          const info = { ...seg, isVirtualSegment: true, isLastVirtualSegment };
          mgr.registerTrackedSegment(pre, info, preExisting, idx === 0);
        });
      } else {
        const info = { headerName, isDeleteBlock: isDel, code: raw };
        mgr.registerTrackedSegment(pre, info, preExisting, true);
      }
    }
    mgr.groupTurnBlocks();
    mgr.refreshAllBlockControls();
  }
  /** Extrait le code combiné d'un bloc seul ou d'un groupe de tour. */
  static extractCombinedCode(item, mgr) {
    const members = Array.isArray(item?.groupItems) && item.groupItems.length > 1
      ? item.groupItems : [item];
    return members
      .map((m) => BlockAckHelper.extractSingleItemCode(m, mgr))
      .filter(Boolean).join("\n\n");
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

  /** Journalise un échec d'assemblage dans le Service Worker et la console. */
  static reportAckFailure(reason, expected = new Array()) {
    const scope = expected.slice(0, 3).join(", ");
    const detail = scope ? `${reason} [${scope}]` : reason;
    if (typeof console !== "undefined" && console.warn) {
      console.warn("[ChromeAI] Échec copie/purge :", detail);
    }
    BlockAckHelper.sendRuntimeMessage({
      type: "LOG_LOCAL_EVENT", category: "ERR", message: detail,
    });
  }

  /** Indique si la réponse HTTP directe signale un rejet immédiat. */
  static isDirectRejection(direct) {
    if (!direct) return false;
    if (direct.blocked === true) return true;
    const msg = String(direct.error || direct.last_event || "").trim();
    return /^\[(?:BLOQU[EÉ]|ENT[ÊE]TE CASS[ÉE]|SYNTAXE|TRUNC|TAILLE)\]/i.test(msg);
  }

  /** Vérifie par compteur monotone l'acquittement des en-têtes. */
  static hasConfirmedHeaders(st, expected, baseSeq = 0, baseCounts = null) {
    if (!st || !st.running) return true;
    if (Number(st.processedSeq || 0) <= Number(baseSeq || 0)) return false;
    const counts = st.processedHeaderCounts || {};
    const acks = Array.isArray(st.processedHeaders) ? st.processedHeaders : new Array();
    return expected.every((hdr) => (
      baseCounts?.has?.(hdr)
        ? Number(counts[hdr] || 0) > Number(baseCounts.get(hdr) || 0)
        : acks.includes(hdr)
    ));
  }
  /** Met à jour l'état d'attente visuelle d'un bloc suivi. */
  static syncSingleTargetPending(item, statusMsg = "") {
    if (globalThis.GmcBlockAckUiHelper) {
      globalThis.GmcBlockAckUiHelper.syncSingleTargetPending(item, statusMsg);
      return;
    }
    if (!item) return;
    const awaiting = Boolean(statusMsg);
    item.awaitingWatcherAck = awaiting;
    if (item.batchBtn) {
      item.batchBtn.disabled = awaiting;
      if (statusMsg) {
        item._origBatchLabel ??= item.batchBtn.textContent || "";
        item.batchBtn.textContent = statusMsg;
      } else if (item._origBatchLabel !== undefined) {
        item.batchBtn.textContent = item._origBatchLabel;
        delete item._origBatchLabel;
      }
    }
    for (const btn of item.purgeButtons || []) if (btn) btn.disabled = awaiting;
    for (const row of Array.from(item.groupListEl?.children || [])) {
      const lbl = row?.firstElementChild || Array.from(row?.children || [])[0];
      if (!lbl) continue;
      if (statusMsg) {
        lbl._origTxt ??= lbl.textContent || "";
        lbl.textContent = `${lbl._origTxt} — ${statusMsg}`;
      } else if (lbl._origTxt !== undefined) {
        lbl.textContent = lbl._origTxt;
        delete lbl._origTxt;
      }
    }
  }

  /** Copie les blocs ciblés, attend confirmation puis purge le DOM. */
  static async copyAndPurgeTargets(targets, isAutoCycle, mgr) {
    const live = BlockAckHelper.resolveLiveTargets(targets, mgr);
    const ready = live.filter((it) => !mgr.isItemPurged(it) && !it.awaitingWatcherAck);
    if (ready.length === 0) return 0;
    const payload = ready.map((it) => {
      const text = it._capturedPayload || BlockAckHelper.extractSingleItemCode(it, mgr);
      it._capturedPayload = "";
      return text;
    }).filter(Boolean).join("\n\n");
    const ok = payload && await BlockAckHelper.copyAndConfirmBeforePurge(ready, payload, mgr);
    if (!ok) return 0;
    const purgedCount = ready.filter((item) => mgr.purgeDomOnly(item)).length;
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
    targets.forEach((it) => BlockAckHelper.syncSingleTargetPending(it, "⏳ Envoi..."));
    let rejectedReason = "";
    try {
      const direct = await BlockAckHelper.sendRuntimeMessage({
        type: "PROCESS_CLIPBOARD_DIRECT", text: payload,
      });
      if (direct?.ok && !direct?.ignored && Number(direct.updated ?? 1) > 0) return true;
      if (BlockAckHelper.isDirectRejection(direct)) {
        rejectedReason = String(direct?.error || direct?.last_event || "");
        BlockAckHelper.reportAckFailure(rejectedReason || "Bloc rejeté", expected);
        return false;
      }
      const clip = typeof navigator !== "undefined" ? navigator.clipboard : null;
      if (clip?.writeText) await clip.writeText(payload);
      const base = await BlockAckHelper.sendRuntimeMessage({ type: "REFRESH_STATUS" });
      if (!base || !base.running || expected.length === 0) return true;
      const baseSeq = Number(base.processedSeq || 0);
      const baseCounts = new Map(Object.entries(base.processedHeaderCounts || {}));
      const deadline = Date.now() + 2600;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 220));
        const st = await BlockAckHelper.sendRuntimeMessage({ type: "REFRESH_STATUS" });
        if (BlockAckHelper.hasConfirmedHeaders(st, expected, baseSeq, baseCounts)) return true;
        if (BlockAckHelper.isDirectRejection(st)) {
          rejectedReason = String(st?.lastEvent || "");
          BlockAckHelper.reportAckFailure(rejectedReason || "Bloc rejeté", expected);
          return false;
        }
      }
      BlockAckHelper.reportAckFailure(direct?.error || "Timeout (2600 ms)", expected);
      return false;
    } catch (err) {
      BlockAckHelper.reportAckFailure(err?.message || "Erreur inconnue", expected);
      return false;
    } finally {
      for (const item of targets) {
        BlockAckHelper.syncSingleTargetPending(item, "");
        if (item?.el && item?.cardEl) mgr.syncItem(item);
      }
      if (rejectedReason) {
        globalThis.GmcBlockAckUiHelper?.flashRejectionNotice?.(targets, rejectedReason);
      }
    }
  }
}
globalThis.GmcBlockAckHelper = BlockAckHelper;
if (typeof window !== "undefined") window.GmcBlockAckHelper = BlockAckHelper;

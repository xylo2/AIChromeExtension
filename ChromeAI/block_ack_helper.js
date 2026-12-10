// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Garantie d'en-tête FILE / DELETE_FILE, transfert HTTP direct vers watch_clipboard
 * et acquittement avant purge DOM (avec repli presse-papiers automatique).
 */
class BlockAckHelper {
  /** Normalise un en-tête FILE, FILE_PART ou DELETE_FILE. */
  static normalizeHeader(headerName) {
    return String(headerName || "").trim().replace(/\\/g, "/").replace(/\s+/g, " ");
  }

  /** Resynchronise les cibles dont le <pre> a été re-rendu pendant le streaming. */
  static resolveLiveTargets(targets, mgr) {
    const rawList = Array.isArray(targets) ? targets.filter(Boolean) : new Array();
    if (rawList.some((it) => it.el && it.el.isConnected === false) && typeof mgr?.scan === "function") mgr.scan(false);
    const resolved = new Array();
    for (const it of rawList) {
      if (!it.el || it.el.isConnected !== false) { resolved.push(it); continue; }
      const tracked = Array.isArray(mgr?.trackedBlocks) ? mgr.trackedBlocks : new Array();
      const live = tracked.find((b) => b?.el && b.el.isConnected !== false && b.headerName === it.headerName && !mgr.isItemPurged(b));
      if (live) {
        if (it._capturedPayload && !live._capturedPayload) live._capturedPayload = it._capturedPayload;
        resolved.push(live);
      }
    }
    return resolved;
  }

  /** Garantit la présence de la balise FILE / FILE_PART / DELETE_FILE en 1re ligne. */
  static ensureHeaderLine(headerName, codeText, spill, isDelete = false) {
    const hdr = String(headerName || "").trim();
    const body = String(codeText || "").trim();
    if (!hdr || hdr === "image.svg") return body;
    const firstLine = spill ? spill.findFirstNonEmptyLine(body) : (body.split("\n").map((l) => l.trim()).find(Boolean) || "");
    const tagRe = spill?.FILE_TAG_REGEX || /^(?:(?:#|\/\/)\s*)?=== (?:FILE(?:_PART)?|DELETE_FILE):\s*(.+?)\s*===\s*$/;
    if (tagRe.test(firstLine)) return body;
    if (isDelete) return `=== DELETE_FILE: ${hdr} ===\n=== END_FILE ===`;
    const tag = hdr.includes("|") ? `=== FILE_PART: ${hdr} ===` : `=== FILE: ${hdr} ===`;
    return body ? `${tag}\n${body}` : tag;
  }

  /** Copie text dans le presse-papiers en mode autonome ou en repli HTTP. */
  static async writeClipboardSafe(text) {
    const payload = String(text || "");
    if (!payload) return false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(payload);
        return true;
      }
    } catch (_err) {}
    if (typeof document === "undefined" || !document.body || typeof document.execCommand !== "function") return false;
    try {
      const ta = document.createElement("textarea");
      ta.value = payload;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = Boolean(document.execCommand("copy"));
      ta.remove();
      return ok;
    } catch (_err2) {
      return false;
    }
  }
  /** Met à jour l'état visuel transitoire du bouton batch et des lignes visibles. */
  static syncSingleTargetPending(item, pendingText) {
    const isPending = Boolean(pendingText);
    item.awaitingWatcherAck = isPending;
    const msg = `⏳ ${item.headerName || "Bloc"} — ${pendingText}`;
    if (item.labelEl && isPending) item.labelEl.textContent = msg;
    const lead = item.groupLeadRef || item;
    if (lead?.groupListEl && isPending) {
      for (const row of Array.from(lead.groupListEl.children || new Array())) {
        const span = row.firstElementChild || Array.from(row.children || new Array()).at(0);
        if (span && String(span.textContent || "").includes(item.headerName)) span.textContent = msg;
      }
    }
    if (item.batchBtn) {
      item.batchBtn.disabled = isPending;
      if (isPending) {
        if (!item._savedBatchText) item._savedBatchText = item.batchBtn.textContent;
        item.batchBtn.textContent = "⏳ En attente...";
      } else if (item._savedBatchText) {
        item.batchBtn.textContent = item._savedBatchText;
        item._savedBatchText = "";
      }
    }
    (item.purgeButtons || new Array()).forEach((btn) => { btn.disabled = isPending; });
  }

  /** Affiche ou efface l'état transitoire d'attente sur les cartes cibles. */
  static updateTargetsPending(targets, pendingText) {
    for (const item of targets) {
      if (item && !item.purged) BlockAckHelper.syncSingleTargetPending(item, pendingText);
    }
  }

  /** Extrait la table normalisée des compteurs d'occurrences d'en-têtes reçus. */
  static extractHeaderCountsMap(statusObj) {
    const raw = statusObj?.processedHeaderCounts || statusObj?.processed_header_counts;
    const map = new Map();
    if (!raw || typeof raw !== "object") return map;
    for (const [k, v] of Object.entries(raw)) map.set(BlockAckHelper.normalizeHeader(k), Number(v || 0));
    return map;
  }

  /** Indique si le snapshot /status confirme une nouvelle réception des en-têtes. */
  static hasConfirmedHeaders(statusObj, expectedHeaders, baselineSeq = 0, baselineCounts = null) {
    if (!statusObj || statusObj.running === false) return false;
    if (expectedHeaders.length === 0) return true;
    const curCounts = BlockAckHelper.extractHeaderCountsMap(statusObj);
    if (curCounts.size > 0 && baselineCounts instanceof Map) {
      return expectedHeaders.every((h) => (curCounts.get(BlockAckHelper.normalizeHeader(h)) || 0) > (baselineCounts.get(BlockAckHelper.normalizeHeader(h)) || 0));
    }
    const list = Array.isArray(statusObj.processedHeaders) ? statusObj.processedHeaders : (Array.isArray(statusObj.processed_headers) ? statusObj.processed_headers : new Array());
    const normSet = new Set(list.map((h) => BlockAckHelper.normalizeHeader(h)));
    if (!expectedHeaders.every((h) => normSet.has(BlockAckHelper.normalizeHeader(h)))) return false;
    const curSeq = Number(statusObj.processedSeq ?? statusObj.processed_seq ?? 0);
    return !(baselineSeq > 0 && !statusObj.directProcessed && curSeq <= baselineSeq);
  }

  /** Interroge le service worker via chrome.runtime.sendMessage avec délai maximal. */
  static sendRuntime(payload, timeoutMs = 4500) {
    return new Promise((resolve) => {
      if (typeof chrome === "undefined" || !chrome.runtime?.id || typeof chrome.runtime.sendMessage !== "function") { resolve(null); return; }
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; resolve(null); } }, timeoutMs);
      try {
        chrome.runtime.sendMessage(payload, (res) => {
          if (done) return;
          done = true; clearTimeout(timer);
          resolve(chrome.runtime?.lastError ? null : (res || null));
        });
      } catch (_err) { if (!done) { done = true; clearTimeout(timer); resolve(null); } }
    });
  }

  /** Transmet directement le payload via POST /process-clipboard avec repli presse-papiers. */
  static async copyAndConfirmBeforePurge(targets, combinedPayload, mgr) {
    const valid = (Array.isArray(targets) ? targets : new Array()).filter((it) => it && !mgr.isItemPurged(it));
    if (valid.length === 0 || !combinedPayload) return false;
    const expected = valid.map((it) => it.headerName).filter((h) => h && h !== "image.svg");
    const hasRuntime = typeof chrome !== "undefined" && Boolean(chrome.runtime?.id) && typeof chrome.runtime.sendMessage === "function";
    BlockAckHelper.updateTargetsPending(valid, "Envoi direct au watcher...");
    if (!hasRuntime || expected.length === 0) {
      await BlockAckHelper.writeClipboardSafe(combinedPayload);
      BlockAckHelper.updateTargetsPending(valid, "");
      return true;
    }
    const beforeSt = await BlockAckHelper.sendRuntime({ type: "REFRESH_STATUS" }, 2000);
    if (beforeSt && beforeSt.running === false) {
      const fbOffline = await BlockAckHelper.writeClipboardSafe(combinedPayload);
      BlockAckHelper.updateTargetsPending(valid, "");
      return fbOffline;
    }
    const baseSeq = Number(beforeSt?.processedSeq ?? beforeSt?.processed_seq ?? 0);
    const baseCounts = BlockAckHelper.extractHeaderCountsMap(beforeSt);
    const directRes = await BlockAckHelper.sendRuntime({ type: "PROCESS_CLIPBOARD_DIRECT", text: combinedPayload }, 4500);
    const confirmed = Boolean(directRes && directRes.ok !== false && (BlockAckHelper.hasConfirmedHeaders({ ...directRes, running: true, directProcessed: true }, expected, baseSeq, baseCounts) || Number(directRes.updated || 0) >= expected.length));
    if (confirmed) { BlockAckHelper.updateTargetsPending(valid, ""); return true; }
    const fallbackCopied = await BlockAckHelper.writeClipboardSafe(combinedPayload);
    BlockAckHelper.updateTargetsPending(valid, "");
    for (const it of valid) {
      const msg = fallbackCopied ? `📋 ${it.headerName} — Copié dans le presse-papiers (repli)` : `⚠️ ${it.headerName} — Watcher hors ligne ou transfert KO`;
      if (it.labelEl) it.labelEl.textContent = msg;
    }
    mgr.refreshAllBlockControls();
    return fallbackCopied;
  }
}
window.GmcBlockAckHelper = BlockAckHelper;

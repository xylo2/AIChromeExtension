// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Garantie d'en-tête FILE / DELETE_FILE, transfert HTTP direct vers watch_clipboard
 * et acquittement en deux temps avant d'autoriser la purge DOM.
 */
class BlockAckHelper {
  /** Normalise un en-tête FILE, FILE_PART ou DELETE_FILE pour comparaison avec processed_headers. */
  static normalizeHeader(headerName) {
    return String(headerName || "").trim().replace(/\\/g, "/").replace(/\s+/g, " ");
  }

  /** Resynchronise les cibles dont le <pre> a été re-rendu pendant le streaming. */
  static resolveLiveTargets(targets, mgr) {
    const rawList = Array.isArray(targets) ? targets.filter(Boolean) : [];
    if (rawList.some((it) => it.el && it.el.isConnected === false) && typeof mgr?.scan === "function") mgr.scan(false);
    const resolved = [];
    for (const it of rawList) {
      if (!it.el || it.el.isConnected !== false) { resolved.push(it); continue; }
      const live = (mgr?.trackedBlocks || []).find((b) => b?.el && b.el.isConnected !== false && b.headerName === it.headerName && !mgr.isItemPurged(b));
      if (live) {
        if (it._capturedPayload && !live._capturedPayload) live._capturedPayload = it._capturedPayload;
        resolved.push(live);
      }
    }
    return resolved;
  }

  /** Garantit la présence de la balise FILE / FILE_PART / DELETE_FILE en première ligne du bloc. */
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

  /** Copie text dans le presse-papiers uniquement en mode autonome sans runtime extension. */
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
  /** Met à jour l'état visuel transitoire du bouton batch et des lignes visibles d'un bloc. */
  static syncSingleTargetPending(item, pendingText) {
    const isPending = Boolean(pendingText);
    item.awaitingWatcherAck = isPending;
    const msg = `⏳ ${item.headerName || "Bloc"} — ${pendingText}`;
    if (item.labelEl && isPending) item.labelEl.textContent = msg;
    const lead = item.groupLeadRef || item;
    if (lead?.groupListEl && isPending) {
      const rows = Array.from(lead.groupListEl.children || []);
      for (const row of rows) {
        const span = row.children?.[0] || row.firstElementChild;
        if (span && String(span.textContent || "").includes(item.headerName)) span.textContent = msg;
      }
    }
    if (item.batchBtn) {
      if (isPending) {
        if (!item._savedBatchText) item._savedBatchText = item.batchBtn.textContent;
        item.batchBtn.textContent = "⏳ En attente...";
        item.batchBtn.disabled = true;
      } else {
        item.batchBtn.disabled = false;
        if (item._savedBatchText) { item.batchBtn.textContent = item._savedBatchText; item._savedBatchText = ""; }
      }
    }
    (item.purgeButtons || []).forEach((btn) => { btn.disabled = isPending; });
  }

  /** Affiche ou efface l'état transitoire d'attente sur les cartes cibles. */
  static updateTargetsPending(targets, pendingText) {
    for (const item of targets) {
      if (!item || item.purged) continue;
      BlockAckHelper.syncSingleTargetPending(item, pendingText);
    }
  }

  /** Extrait la table normalisée des compteurs d'occurrences d'en-têtes reçus. */
  static extractHeaderCountsMap(statusObj) {
    const raw = statusObj?.processedHeaderCounts || statusObj?.processed_header_counts;
    const map = new Map();
    if (!raw || typeof raw !== "object") return map;
    for (const [k, v] of Object.entries(raw)) {
      map.set(BlockAckHelper.normalizeHeader(k), Number(v || 0));
    }
    return map;
  }

  /** Indique si le snapshot /status confirme une nouvelle réception de tous les en-têtes. */
  static hasConfirmedHeaders(statusObj, expectedHeaders, baselineSeq = 0, baselineCounts = null) {
    if (!statusObj || statusObj.running === false) return false;
    if (expectedHeaders.length === 0) return true;
    const curCounts = BlockAckHelper.extractHeaderCountsMap(statusObj);
    if (curCounts.size > 0 && baselineCounts instanceof Map) {
      return expectedHeaders.every((h) => {
        const norm = BlockAckHelper.normalizeHeader(h);
        return (curCounts.get(norm) || 0) > (baselineCounts.get(norm) || 0);
      });
    }
    const list = Array.isArray(statusObj.processedHeaders)
      ? statusObj.processedHeaders
      : (Array.isArray(statusObj.processed_headers) ? statusObj.processed_headers : []);
    const normSet = new Set(list.map((h) => BlockAckHelper.normalizeHeader(h)));
    if (!expectedHeaders.every((h) => normSet.has(BlockAckHelper.normalizeHeader(h)))) return false;
    const curSeq = Number(statusObj.processedSeq ?? statusObj.processed_seq ?? 0);
    if (baselineSeq > 0 && !statusObj.directProcessed && curSeq <= baselineSeq) return false;
    return true;
  }

  /** Interroge le service worker via chrome.runtime.sendMessage avec délai maximal. */
  static sendRuntime(payload, timeoutMs = 2500) {
    return new Promise((resolve) => {
      if (typeof chrome === "undefined" || !chrome.runtime?.id || typeof chrome.runtime.sendMessage !== "function") {
        resolve(null);
        return;
      }
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; resolve(null); } }, timeoutMs);
      try {
        chrome.runtime.sendMessage(payload, (res) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(chrome.runtime?.lastError ? null : (res || null));
        });
      } catch (_err) {
        if (!done) { done = true; clearTimeout(timer); resolve(null); }
      }
    });
  }

  /** Transmet directement le payload via POST /process-clipboard et vérifie l'acquittement. */
  static async sendDirectAndConfirm(expected, baseSeq, baseCounts, combinedPayload) {
    const directRes = await BlockAckHelper.sendRuntime({ type: "PROCESS_CLIPBOARD_DIRECT", text: combinedPayload }, 3500);
    if (!directRes || directRes.ok === false) return false;
    const enriched = { ...directRes, running: true, directProcessed: true };
    if (BlockAckHelper.hasConfirmedHeaders(enriched, expected, baseSeq, baseCounts)) return true;
    const snap = await BlockAckHelper.sendRuntime({ type: "REFRESH_STATUS" }, 1500);
    if (BlockAckHelper.hasConfirmedHeaders(snap, expected, baseSeq, baseCounts)) return true;
    return Number(directRes.updated || 0) >= expected.length;
  }

  /** Transmet les blocs directement au watcher via HTTP puis autorise la purge DOM. */
  static async copyAndConfirmBeforePurge(targets, combinedPayload, mgr) {
    const valid = (Array.isArray(targets) ? targets : []).filter((it) => it && !mgr.isItemPurged(it));
    if (valid.length === 0 || !combinedPayload) return false;
    const expected = valid.map((it) => it.headerName).filter((h) => h && h !== "image.svg");
    const hasRuntime = typeof chrome !== "undefined" && Boolean(chrome.runtime?.id) && typeof chrome.runtime.sendMessage === "function";
    BlockAckHelper.updateTargetsPending(valid, "Envoi direct au watcher...");
    if (!hasRuntime || expected.length === 0) {
      await BlockAckHelper.writeClipboardSafe(combinedPayload);
      BlockAckHelper.updateTargetsPending(valid, "");
      return true;
    }
    const beforeSt = await BlockAckHelper.sendRuntime({ type: "REFRESH_STATUS" }, 1500);
    if (beforeSt && beforeSt.running === false) {
      BlockAckHelper.updateTargetsPending(valid, "");
      mgr.refreshAllBlockControls();
      return false;
    }
    const baseSeq = Number(beforeSt?.processedSeq ?? beforeSt?.processed_seq ?? 0);
    const baseCounts = BlockAckHelper.extractHeaderCountsMap(beforeSt);
    const confirmed = await BlockAckHelper.sendDirectAndConfirm(expected, baseSeq, baseCounts, combinedPayload);
    BlockAckHelper.updateTargetsPending(valid, "");
    if (!confirmed) {
      for (const it of valid) {
        const failMsg = `⚠️ ${it.headerName} — Échec transfert direct watcher (réessayer)`;
        if (it.labelEl) it.labelEl.textContent = failMsg;
        const lead = it.groupLeadRef || it;
        for (const row of Array.from(lead?.groupListEl?.children || [])) {
          const span = row.children?.[0] || row.firstElementChild;
          if (span && String(span.textContent || "").includes(it.headerName)) span.textContent = failMsg;
        }
      }
    }
    return confirmed;
  }
}
window.GmcBlockAckHelper = BlockAckHelper;

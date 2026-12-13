// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Extraction de code, normalisation d'en-tête et scan des balises <pre>.
 */
class BlockScanHelper {
  /** Calcule une empreinte stable par en-tête et début de contenu. */
  static computeBlockSignature(headerName, rawCode) {
    const hdr = String(headerName || "").trim();
    if (!hdr) return "";
    const compact = String(rawCode || "").replace(/\s+/g, " ").trim();
    return `${hdr}|${compact.slice(0, 160)}`;
  }

  /** Garantit la balise FILE / FILE_PART / DELETE_FILE en 1re ligne. */
  static ensureHeaderLine(headerName, codeText, spill, isDelete = false) {
    const hdr = String(headerName || "").trim();
    const body = String(codeText || "").trim();
    if (!hdr || hdr === "image.svg") return body;
    const firstLine = spill
      ? spill.findFirstNonEmptyLine(body)
      : (body.split("\n").map((l) => l.trim()).find(Boolean) || "");
    const fallbackRe = new RegExp(
      "^(?:(?:#|//)\\s*)?=== (?:FILE(?:_PART)?|DELETE_FILE):"
        + "\\s*(.+?)\\s*===\\s*$"
    );
    const tagRe = spill?.FILE_TAG_REGEX || fallbackRe;
    if (tagRe.test(firstLine)) return body;
    if (isDelete) return `=== DELETE_FILE: ${hdr} ===\n=== END_FILE ===`;
    const tag = hdr.includes("|")
      ? `=== FILE_PART: ${hdr} ===`
      : `=== FILE: ${hdr} ===`;
    return body ? `${tag}\n${body}` : tag;
  }

  /** Extrait les en-têtes cibles uniques d'une liste de blocs suivis. */
  static collectTargetHeaders(targets) {
    const headers = [];
    for (const item of targets || []) {
      const clean = String(item?.headerName || "")
        .trim()
        .replace(/\\/g, "/")
        .replace(/\s+/g, " ");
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
      const live = mgr.trackedBlocks.find(
        (b) => b?.headerName === it.headerName && !mgr.isItemPurged(b)
      );
      return live || it;
    });
  }
  /** Extrait le code complet avec débordement et en-tête garanti. */
  static extractSingleItemCode(item, mgr) {
    const isDel = Boolean(item?.isDeleteBlock);
    if (mgr.isItemPurged(item) && item.cachedCombinedCode) {
      return BlockScanHelper.ensureHeaderLine(
        item.headerName,
        item.cachedCombinedCode,
        mgr.spill,
        isDel
      );
    }
    if (item?.isVirtualSegment) {
      const sp = item.isLastVirtualSegment ? mgr.spill.collect(item.el) : null;
      if (sp) item.spilledNodes = sp.nodes;
      const rawSeg = [item.virtualRawCode, sp?.afterText || ""]
        .filter(Boolean)
        .join("\n");
      const combinedSeg = BlockScanHelper.ensureHeaderLine(
        item.headerName,
        rawSeg,
        mgr.spill,
        isDel
      );
      if (combinedSeg) item.cachedCombinedCode = combinedSeg;
      return combinedSeg;
    }
    const baseCode = mgr.spill.extractRawCode(item.el);
    const sp = mgr.spill.collect(item.el);
    item.spilledNodes = sp.nodes;
    const rawFull = [sp.beforeText, baseCode, sp.afterText]
      .filter(Boolean)
      .join("\n");
    const combined = BlockScanHelper.ensureHeaderLine(
      item.headerName,
      rawFull,
      mgr.spill,
      isDel
    );
    if (combined) item.cachedCombinedCode = combined;
    return combined;
  }

  /** Parcourt les balises <pre> et enregistre les nouveaux blocs. */
  static scanDocumentBlocks(mgr, preExisting = false) {
    mgr.pruneDisconnectedBlocks();
    if (typeof document?.querySelectorAll !== "function") return;
    for (const pre of document.querySelectorAll("pre")) {
      if (pre.getAttribute("data-gmc-processed") === "true") continue;
      const rawCode = mgr.spill.extractRawCode(pre);
      const isDel = mgr.isDeleteHeader(rawCode);
      if (!rawCode.includes("\n") && !preExisting && !isDel) continue;
      const headerName = mgr.detectHeaderName(rawCode);
      if (!headerName || !mgr.controlsUi) continue;
      pre.setAttribute("data-gmc-processed", "true");
      const merged = typeof mgr.spill.splitMergedBlocks === "function"
        ? mgr.spill.splitMergedBlocks(rawCode)
        : [];
      if (merged.length > 1) {
        merged.forEach((seg, idx) => {
          const info = {
            ...seg,
            isVirtualSegment: true,
            isLastVirtualSegment: idx === merged.length - 1
          };
          mgr.registerTrackedSegment(pre, info, preExisting, idx === 0);
        });
      } else {
        const info = { headerName, isDeleteBlock: isDel, code: rawCode };
        mgr.registerTrackedSegment(pre, info, preExisting, true);
      }
    }
    mgr.groupTurnBlocks();
    mgr.refreshAllBlockControls();
  }
}
globalThis.GmcBlockScanHelper = BlockScanHelper;

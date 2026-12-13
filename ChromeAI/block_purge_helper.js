// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Initialisation, sélection, purge DOM et copie des blocs suivis. */
class BlockPurgeHelper {
  /** Initialise les détecteurs, seuils DOM et assistants du manager. */
  static initManager(mgr, opts) {
    mgr.spill = opts.spillDetector;
    mgr.chat = opts.chatInjector;
    mgr.onPurge = opts.onPurgeCallback;
    mgr.onManualCopy = opts.onManualCopyCallback;
    mgr.canAutoSuite = typeof opts.canAutoSuiteFn === "function"
      ? opts.canAutoSuiteFn
      : () => true;
    mgr.svgPreview = opts.svgPreview;
    mgr.tokenBudget = opts.tokenBudget;
    const Verifier = window.GmcBlockVerificationHelper;
    mgr.verifier = Verifier ? new Verifier(mgr.chat, mgr.spill) : null;
    const Controls = window.GmcBlockControlsUiHelper;
    mgr.controlsUi = Controls ? new Controls(mgr.spill, mgr.svgPreview) : null;
    const Grouper = window.GmcTurnBlockGrouperHelper;
    mgr.grouper = Grouper ? new Grouper() : null;
    const Suite = window.GmcSuiteBannerHelper;
    mgr.suiteHelper = Suite ? new Suite(mgr.chat, mgr.canAutoSuite) : null;
    mgr.MAX_SAFE_LINES = 75;
    mgr.MAX_ACTIVE_DOM_BLOCKS = 4;
    mgr.MAX_VISIBLE_TURNS = 4;
    mgr.TURN_SELECTOR = '.mZJni, .pWvJNd, [data-scope-id="turn"], '
      + '[data-aim-turn], [data-turn-id], message-content, '
      + 'model-response, user-query, .ds-message, .ds-markdown';
    const Compactor = window.GmcTurnCompactorHelper;
    mgr.compactor = Compactor
      ? new Compactor(mgr.MAX_VISIBLE_TURNS, mgr.TURN_SELECTOR)
      : null;
    mgr.trackedBlocks = [];
    mgr.onRunFileTest = null;
    mgr._isScanning = false;
  }

  /** Retourne les blocs non purgés à partir de startItem inclus. */
  static getUnpurgedBlocksFrom(mgr, startItem) {
    if (!mgr._isScanning) mgr.scan(false);
    let idx = mgr.trackedBlocks.indexOf(startItem);
    if (idx < 0 && startItem?.headerName) {
      idx = mgr.trackedBlocks.findIndex(
        (b) => b?.headerName === startItem.headerName && !mgr.isItemPurged(b)
      );
    }
    const slice = idx >= 0
      ? mgr.trackedBlocks.slice(idx)
      : mgr.trackedBlocks;
    return slice.filter(
      (b) => b?.el && b.el.isConnected !== false && !mgr.isItemPurged(b)
    );
  }
  /** Formate le libellé affiché dans la carte placeholder. */
  static formatLabel(mgr, headerName, lineCount, hasSpill, hasSvg = false) {
    const svgTag = hasSvg ? " [SVG — survoler pour aperçu]" : "";
    if (hasSpill) {
      return `🚨 ${headerName}${svgTag} (${lineCount} lignes — `
        + "débordement hors bloc récupéré)";
    }
    if (lineCount > mgr.MAX_SAFE_LINES) {
      return `⚠️ ${headerName}${svgTag} (${lineCount} lignes — bloc long > 75)`;
    }
    const icon = hasSvg ? "🖼️" : "📄";
    return `${icon} ${headerName}${svgTag} (${lineCount} lignes)`;
  }

  /** Garantit la présence de la balise FILE en tête du contenu. */
  static ensureHeaderLine(mgr, headerName, codeText, isDelete = false) {
    if (window.GmcBlockAckHelper) {
      return window.GmcBlockAckHelper.ensureHeaderLine(
        headerName, codeText, mgr.spill, isDelete
      );
    }
    const hdr = String(headerName || "").trim();
    const body = String(codeText || "").trim();
    const first = mgr.spill.findFirstNonEmptyLine(body);
    if (!hdr || hdr === "image.svg" || mgr.spill.FILE_TAG_REGEX.test(first)) {
      return body;
    }
    if (isDelete) return `=== DELETE_FILE: ${hdr} ===\n=== END_FILE ===`;
    const tag = hdr.includes("|")
      ? `=== FILE_PART: ${hdr} ===`
      : `=== FILE: ${hdr} ===`;
    return body ? `${tag}\n${body}` : tag;
  }

  /** Indique si la première ligne est une balise DELETE_FILE. */
  static isDeleteHeader(mgr, rawCode) {
    const delRe = mgr.spill.DELETE_FILE_REGEX
      || /^(?:(?:#|\/\/)\s*)?=== DELETE_FILE:\s*(.+?)\s*===\s*$/;
    return Boolean(delRe.test(mgr.spill.findFirstNonEmptyLine(rawCode)));
  }

  /** Détecte le nom d'en-tête FILE ou SVG d'un bloc. */
  static detectHeaderName(mgr, rawCode) {
    const match = mgr.spill.findFirstNonEmptyLine(rawCode)
      .match(mgr.spill.FILE_TAG_REGEX);
    if (match) return match.at(1);
    return mgr.svgPreview?.hasSvg(rawCode) ? "image.svg" : null;
  }
  /** Purge un bloc du DOM en mémorisant empreinte et budget. */
  static purgeDomOnly(
    mgr, item, customMessage = "Contenu copié et purgé", skip = false
  ) {
    if (!item?.el || mgr.isItemPurged(item)) return false;
    const raw = item.isVirtualSegment
      ? item.virtualRawCode
      : mgr.spill.extractRawCode(item.el);
    if (!item.cachedCombinedCode) mgr.extractSingleItemCode(item);
    const sig = item.blockSig || mgr.computeBlockSignature(
      item.headerName, raw || item.cachedCombinedCode
    );
    if (sig) {
      item.blockSig = sig;
      mgr.rememberPurgedForTurn(item.el, sig, customMessage);
    }
    const len = String(item.cachedCombinedCode || "").length;
    if (len > 0 && !skip) {
      mgr.tokenBudget?.recordPurgedBlock?.(
        `${item.headerName || "bloc"}|${len}`, len
      );
    }
    const purgeNode = !mgr.hasUnpurgedVirtualSiblings(item);
    if (mgr.controlsUi) {
      return mgr.controlsUi.applyDomPurge(item, customMessage, purgeNode);
    }
    item.purged = true;
    if (purgeNode) item.el.setAttribute("data-gmc-purged", "true");
    return true;
  }

  /** Purge tous les blocs suivis et compacte les anciens tours. */
  static purgeAll(mgr) {
    let any = false;
    mgr.trackedBlocks.forEach((b) => {
      if (mgr.purgeDomOnly(b, "Purge manuelle")) any = true;
    });
    if (any || mgr.compactOldConversationTurns() > 0) {
      mgr.refreshAllBlockControls();
      mgr.onPurge?.();
    }
  }
  /** Transmet ou copie puis purge une liste de blocs cibles. */
  static async copyAndPurgeTargets(mgr, targets, isAutoCycle = false) {
    if (window.GmcBlockAckHelper) {
      return window.GmcBlockAckHelper.copyAndPurgeTargets(
        targets, isAutoCycle, mgr
      );
    }
    const list = Array.isArray(targets)
      ? targets.filter((it) => it && !mgr.isItemPurged(it))
      : [];
    const payload = list
      .map((it) => mgr.extractSingleItemCode(it))
      .filter(Boolean)
      .join("\n\n");
    if (!payload) return 0;
    const clip = typeof navigator !== "undefined"
      ? navigator?.clipboard
      : window?.navigator?.clipboard;
    await clip?.writeText?.(payload);
    list.forEach((it) => mgr.purgeDomOnly(it));
    const last = list.at(-1);
    if (last && !isAutoCycle && !mgr.hasNextUnpurgedBlock(last)) {
      mgr.maybeAutoSendSuite(last);
    }
    return list.length;
  }

  /** Enregistre un segment suivi et insère son placeholder. */
  static registerTrackedSegment(
    mgr, pre, seg, preExisting, insertAnchor = true
  ) {
    const item = mgr.controlsUi.buildTrackedBlockItem(
      pre, seg.headerName, preExisting, mgr
    );
    const segCode = seg.content ?? seg.code ?? "";
    item.isDeleteBlock = Boolean(seg.isDeleteBlock);
    if (seg.isVirtualSegment) {
      item.isVirtualSegment = true;
      item.isLastVirtualSegment = Boolean(seg.isLastVirtualSegment);
      item.virtualRawCode = segCode;
    }
    item.blockSig = mgr.computeBlockSignature(seg.headerName, segCode);
    mgr.trackedBlocks.push(item);
    if (insertAnchor) {
      pre.parentNode.insertBefore(item.placeholderEl, pre);
      pre.classList.add("gmc-collapsed-code");
    }
    const prevMsg = item.blockSig
      ? mgr.getPurgedMessageForTurn(pre, item.blockSig)
      : null;
    if (prevMsg) mgr.purgeDomOnly(item, prevMsg, true);
  }
}

window.GmcBlockPurgeHelper = BlockPurgeHelper;

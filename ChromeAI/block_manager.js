// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Gestion du repliage, du regroupement par tour, de la purge DOM et de l'auto-Continue.
 */
class CodeBlockManager {
  /** Initialise les détecteurs, les seuils de compaction DOM et les assistants. */
  constructor(
    spillDetector, chatInjector, onPurgeCallback = null, svgPreview = null,
    tokenBudget = null, onManualCopyCallback = null, canAutoSuiteFn = null
  ) {
    this.spill = spillDetector;
    this.chat = chatInjector;
    this.onPurge = onPurgeCallback;
    this.onManualCopy = onManualCopyCallback;
    this.canAutoSuite = typeof canAutoSuiteFn === "function" ? canAutoSuiteFn : () => true;
    this.svgPreview = svgPreview;
    this.tokenBudget = tokenBudget;
    this.verifier = window.GmcBlockVerificationHelper ? new window.GmcBlockVerificationHelper(chatInjector, spillDetector) : null;
    this.controlsUi = window.GmcBlockControlsUiHelper ? new window.GmcBlockControlsUiHelper(spillDetector, svgPreview) : null;
    this.grouper = window.GmcTurnBlockGrouperHelper ? new window.GmcTurnBlockGrouperHelper() : null;
    this.suiteHelper = window.GmcSuiteBannerHelper ? new window.GmcSuiteBannerHelper(chatInjector, this.canAutoSuite) : null;
    this.MAX_SAFE_LINES = 75;
    this.MAX_ACTIVE_DOM_BLOCKS = 4;
    this.MAX_VISIBLE_TURNS = 4;
    this.TURN_SELECTOR = '.mZJni, .pWvJNd, [data-scope-id="turn"], [data-aim-turn], [data-turn-id], message-content, model-response, user-query, .ds-message, .ds-markdown';
    this.compactor = window.GmcTurnCompactorHelper ? new window.GmcTurnCompactorHelper(this.MAX_VISIBLE_TURNS, this.TURN_SELECTOR) : null;
    this.trackedBlocks = [];
    this.onRunFileTest = null;
    this._isScanning = false;
  }

  /** Calcule une empreinte stable par en-tête et début de contenu. */
  computeBlockSignature(headerName, rawCode) {
    const hdr = String(headerName || "").trim();
    return hdr ? `${hdr}|${String(rawCode || "").replace(/\s+/g, " ").trim().slice(0, 160)}` : "";
  }

  /** Mémorise l'état purgé d'un bloc pour son tour de conversation parent. */
  rememberPurgedForTurn(el, sig, customMessage) {
    this.grouper?.rememberPurgedForTurn(this.findTurnContainer(el), sig, customMessage);
  }

  /** Retourne le message de purge si ce bloc a déjà été purgé dans ce tour. */
  getPurgedMessageForTurn(el, sig) {
    return this.grouper ? this.grouper.getPurgedMessageForTurn(this.findTurnContainer(el), sig) : null;
  }
  /** Vérifie si un bloc suivi a déjà été purgé du DOM. */
  isItemPurged(item) {
    if (!item) return false;
    return item.isVirtualSegment ? Boolean(item.purged) : Boolean(item.purged || item.el?.getAttribute?.("data-gmc-purged") === "true");
  }

  /** Indique si d'autres segments virtuels partagent encore ce <pre> sans être purgés. */
  hasUnpurgedVirtualSiblings(item) {
    return Boolean(item?.isVirtualSegment && item.el && this.trackedBlocks.some((b) => b && b !== item && b.el === item.el && !this.isItemPurged(b)));
  }

  /** Retire les blocs dont le nœud DOM a été détaché. */
  pruneDisconnectedBlocks() {
    this.trackedBlocks = this.trackedBlocks.filter((b) => b?.el && b.el.isConnected !== false);
  }

  /** Retourne tous les blocs suivis encore non purgés. */
  getUnpurgedBlocks() {
    return this.trackedBlocks.filter((b) => b?.el && b.el.isConnected !== false && !this.isItemPurged(b));
  }

  /** Retourne les blocs non purgés à partir de startItem inclus. */
  getUnpurgedBlocksFrom(startItem) {
    if (!this._isScanning) this.scan(false);
    let idx = this.trackedBlocks.indexOf(startItem);
    if (idx < 0 && startItem?.headerName) {
      idx = this.trackedBlocks.findIndex((b) => b?.headerName === startItem.headerName && !this.isItemPurged(b));
    }
    const slice = idx >= 0 ? this.trackedBlocks.slice(idx) : this.trackedBlocks;
    return slice.filter((b) => b?.el && b.el.isConnected !== false && !this.isItemPurged(b));
  }

  getUnpurgedCount() { return this.getUnpurgedBlocks().length; }
  resetAutoSuiteQuota() { this.suiteHelper?.resetQuota(); }
  preserveScrollAround(_targetEl, mutatorFn) { return mutatorFn(); }

  /** Formate le libellé affiché dans la carte placeholder d'un bloc. */
  formatLabel(headerName, lineCount, hasSpill, hasSvg = false) {
    const svgTag = hasSvg ? " [SVG — survoler pour aperçu]" : "";
    if (hasSpill) return `🚨 ${headerName}${svgTag} (${lineCount} lignes — débordement hors bloc récupéré)`;
    if (lineCount > this.MAX_SAFE_LINES) return `⚠️ ${headerName}${svgTag} (${lineCount} lignes — bloc long > 75)`;
    return `${hasSvg ? "🖼️" : "📄"} ${headerName}${svgTag} (${lineCount} lignes)`;
  }

  /** Garantit la présence de la balise FILE en tête du contenu. */
  ensureHeaderLine(headerName, codeText, isDelete = false) {
    if (window.GmcBlockAckHelper) return window.GmcBlockAckHelper.ensureHeaderLine(headerName, codeText, this.spill, isDelete);
    const hdr = String(headerName || "").trim();
    const body = String(codeText || "").trim();
    if (!hdr || hdr === "image.svg" || this.spill.FILE_TAG_REGEX.test(this.spill.findFirstNonEmptyLine(body))) return body;
    if (isDelete) return `=== DELETE_FILE: ${hdr} ===\n=== END_FILE ===`;
    const tag = hdr.includes("|") ? `=== FILE_PART: ${hdr} ===` : `=== FILE: ${hdr} ===`;
    return body ? `${tag}\n${body}` : tag;
  }
  /** Capture un instantané du code d'un bloc dès le pointerdown avant re-render. */
  captureTargetSnapshot(item) {
    if (!item || this.isItemPurged(item) || item.awaitingWatcherAck) return "";
    const snap = this.extractSingleItemCode(item);
    if (snap) item._capturedPayload = snap;
    return snap;
  }

  /** Extrait le code complet d'un bloc suivi avec son en-tête. */
  extractSingleItemCode(item) {
    if (window.GmcBlockAckHelper) return window.GmcBlockAckHelper.extractSingleItemCode(item, this);
    const baseCode = item?.isVirtualSegment ? item.virtualRawCode : this.spill.extractRawCode(item.el);
    return this.ensureHeaderLine(item.headerName, baseCode, Boolean(item?.isDeleteBlock));
  }

  /** Extrait le code d'un bloc seul ou de tout un groupe de tour. */
  extractCombinedCode(item) {
    return window.GmcBlockAckHelper ? window.GmcBlockAckHelper.extractCombinedCode(item, this) : this.extractSingleItemCode(item);
  }

  /** Purge un bloc du DOM en mémorisant son empreinte et sa taille dans le budget. */
  purgeDomOnly(item, customMessage = "Contenu copié et purgé", skipBudget = false) {
    if (!item?.el || this.isItemPurged(item)) return false;
    const raw = item.isVirtualSegment ? item.virtualRawCode : this.spill.extractRawCode(item.el);
    if (!item.cachedCombinedCode) this.extractSingleItemCode(item);
    const sig = item.blockSig || this.computeBlockSignature(item.headerName, raw || item.cachedCombinedCode);
    if (sig) { item.blockSig = sig; this.rememberPurgedForTurn(item.el, sig, customMessage); }
    const len = String(item.cachedCombinedCode || "").length;
    if (len > 0 && !skipBudget) this.tokenBudget?.recordPurgedBlock?.(`${item.headerName || "bloc"}|${len}`, len);
    const purgeDomNode = !this.hasUnpurgedVirtualSiblings(item);
    if (this.controlsUi) return this.controlsUi.applyDomPurge(item, customMessage, purgeDomNode);
    item.purged = true;
    if (purgeDomNode) item.el.setAttribute("data-gmc-purged", "true");
    return true;
  }

  isSpilledItem(item) {
    return Boolean(item?.hasSpill || item?.spilledNodes?.length > 0 || item?.cardEl?.classList?.contains?.("gmc-spilled"));
  }

  refreshAllBlockControls() {
    for (const it of this.trackedBlocks) {
      if (it?.el && it.el.isConnected !== false) { this.attachHeaderControls(it.el, it); this.syncItem(it); }
    }
  }

  purgeAll() {
    let any = false;
    this.trackedBlocks.forEach((b) => { if (this.purgeDomOnly(b, "Purge manuelle")) any = true; });
    if (any || this.compactOldConversationTurns() > 0) { this.refreshAllBlockControls(); this.onPurge?.(); }
  }

  compactOldConversationTurns() { return this.compactor ? this.compactor.compactOldTurns() : 0; }
  async copyAndPurgeTargets(targets, isAutoCycle = false) {
    if (window.GmcBlockAckHelper) return window.GmcBlockAckHelper.copyAndPurgeTargets(targets, isAutoCycle, this);
    const list = Array.isArray(targets) ? targets.filter((it) => it && !this.isItemPurged(it)) : [];
    const payload = list.map((it) => this.extractSingleItemCode(it)).filter(Boolean).join("\n\n");
    if (!payload) return 0;
    const clip = typeof navigator !== "undefined" ? navigator?.clipboard : window?.navigator?.clipboard;
    await clip?.writeText?.(payload);
    list.forEach((it) => this.purgeDomOnly(it));
    const last = list.at(-1);
    if (last && !isAutoCycle && !this.hasNextUnpurgedBlock(last)) this.maybeAutoSendSuite(last);
    return list.length;
  }

  async copyAndPurgeSingle(item) { return (!item || this.isItemPurged(item) || item.awaitingWatcherAck) ? 0 : this.copyAndPurgeTargets([item], false); }
  async copyAndPurgeAll(isAutoCycle = false) { return this.copyAndPurgeTargets(this.getUnpurgedBlocks(), isAutoCycle); }
  async copyAndPurgeFrom(startItem) { return this.copyAndPurgeTargets(this.getUnpurgedBlocksFrom(startItem), false); }

  async copyOnly(item) {
    const text = this.extractCombinedCode(item);
    const clip = typeof navigator !== "undefined" ? navigator?.clipboard : window?.navigator?.clipboard;
    try { await clip?.writeText?.(text); } catch (_err) {}
    return text;
  }

  findTurnContainer(el) { return this.verifier ? this.verifier.findTurnContainer(el) : (el?.parentElement || null); }
  hasSuitePromptAfterBlock(item) { return this.verifier ? this.verifier.hasSuitePromptAfterBlock(item) : false; }
  maybeAutoSendSuite(item) { return this.suiteHelper ? this.suiteHelper.scheduleAutoSuite(item, this) : false; }

  hasNextUnpurgedBlock(currentItem) {
    const idx = this.trackedBlocks.indexOf(currentItem);
    return idx >= 0 && this.trackedBlocks.slice(idx + 1).some((b) => b?.el && b.el.isConnected !== false && !this.isItemPurged(b));
  }

  async copyAndPurge(item) {
    const members = Array.isArray(item?.groupItems) && item.groupItems.length > 1 ? item.groupItems : [item];
    await this.copyAndPurgeTargets(members, false);
  }

  toggleBlockDisplay(item) { this.grouper?.toggleBlockDisplay(item, this); }
  groupTurnBlocks() { this.pruneDisconnectedBlocks(); this.grouper?.groupTurnBlocks(this.trackedBlocks, (el) => this.findTurnContainer(el)); }
  buildFallbackAttachmentName(headerName) { return this.verifier ? this.verifier.buildFallbackAttachmentName(headerName) : (headerName || "bloc.txt") + ".txt"; }
  async verifyWithAi(item) {
    if (!this.verifier) return;
    this.resetAutoSuiteQuota();
    await this.verifier.verifyWithAi(item, (it) => this.extractSingleItemCode(it));
  }

  syncItem(item) { if (item?.el && this.controlsUi) { item._mgrRef = this; this.controlsUi.syncItemVisuals(item, this); } }
  createPurgeBtn(item) { return this.controlsUi ? this.controlsUi.createPurgeBtn(item, (it) => this.copyAndPurgeSingle(it), (it) => this.captureTargetSnapshot(it)) : document.createElement("button"); }
  createDownloadBtn(item) { return this.controlsUi ? this.controlsUi.createDownloadBtn(item, (it) => this.extractCombinedCode(it)) : document.createElement("button"); }
  attachHeaderControls(pre, item) { this.controlsUi?.attachHeaderControls(pre, item); }

  isDeleteHeader(rawCode) {
    const delRe = this.spill.DELETE_FILE_REGEX || /^(?:(?:#|\/\/)\s*)?=== DELETE_FILE:\s*(.+?)\s*===\s*$/;
    return Boolean(delRe.test(this.spill.findFirstNonEmptyLine(rawCode)));
  }

  detectHeaderName(rawCode) {
    const m = this.spill.findFirstNonEmptyLine(rawCode).match(this.spill.FILE_TAG_REGEX);
    return m ? m.at(1) : (this.svgPreview?.hasSvg(rawCode) ? "image.svg" : null);
  }

  registerTrackedSegment(pre, seg, preExisting, insertAnchor = true) {
    const item = this.controlsUi.buildTrackedBlockItem(pre, seg.headerName, preExisting, this);
    const segCode = seg.content ?? seg.code ?? "";
    item.isDeleteBlock = Boolean(seg.isDeleteBlock);
    if (seg.isVirtualSegment) { item.isVirtualSegment = true; item.isLastVirtualSegment = Boolean(seg.isLastVirtualSegment); item.virtualRawCode = segCode; }
    item.blockSig = this.computeBlockSignature(seg.headerName, segCode);
    this.trackedBlocks.push(item);
    if (insertAnchor) { pre.parentNode.insertBefore(item.placeholderEl, pre); pre.classList.add("gmc-collapsed-code"); }
    const prevPurgeMsg = item.blockSig ? this.getPurgedMessageForTurn(pre, item.blockSig) : null;
    if (prevPurgeMsg) this.purgeDomOnly(item, prevPurgeMsg, true);
  }

  scan(preExisting = false) {
    if (this._isScanning) return;
    this._isScanning = true;
    try {
      if (window.GmcBlockAckHelper?.scanDocumentBlocks) { window.GmcBlockAckHelper.scanDocumentBlocks(this, preExisting); return; }
      this.pruneDisconnectedBlocks();
    } finally {
      this._isScanning = false;
    }
  }
}
window.GmcCodeBlockManager = CodeBlockManager;

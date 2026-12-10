// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Gestion du repliage, du regroupement par tour, de la purge DOM et de l'auto-Continue.
 */
class CodeBlockManager {
  /** Initialise les détecteurs, les seuils de compaction DOM et les assistants. */
  constructor(spillDetector, chatInjector, onPurgeCallback = null, svgPreview = null, tokenBudget = null, onManualCopyCallback = null, canAutoSuiteFn = null) {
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
    this.trackedBlocks = new Array();
    this.onRunFileTest = null;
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
    if (startItem?.el && startItem.el.isConnected === false) this.scan(false);
    let idx = this.trackedBlocks.indexOf(startItem);
    if (idx < 0 && startItem?.headerName) idx = this.trackedBlocks.findIndex((b) => b?.headerName === startItem.headerName && !this.isItemPurged(b));
    const slice = idx >= 0 ? this.trackedBlocks.slice(idx) : this.trackedBlocks;
    return slice.filter((b) => b?.el && b.el.isConnected !== false && !this.isItemPurged(b));
  }

  /** Compte les blocs encore non purgés. */
  getUnpurgedCount() {
    return this.getUnpurgedBlocks().length;
  }

  /** Réinitialise le compteur d'envois automatiques de Continue. */
  resetAutoSuiteQuota() {
    this.suiteHelper?.resetQuota();
  }

  /** Exécute une mutation DOM sans modifier le défilement. */
  preserveScrollAround(_targetEl, mutatorFn) {
    return mutatorFn();
  }

  /** Formate le libellé affiché dans l'en-tête d'un bloc suivi. */
  formatLabel(headerName, lineCount, hasSpill, hasSvg = false) {
    const svgTag = hasSvg ? " [SVG — survoler pour aperçu]" : "";
    if (hasSpill) return `🚨 ${headerName}${svgTag} (${lineCount} lignes — débordement hors bloc récupéré)`;
    if (lineCount > this.MAX_SAFE_LINES) return `⚠️ ${headerName}${svgTag} (${lineCount} lignes — bloc long > 75)`;
    return `${hasSvg ? "🖼️" : "📄"} ${headerName}${svgTag} (${lineCount} lignes)`;
  }

  /** Garantit la présence de la balise FILE / FILE_PART / DELETE_FILE en première ligne. */
  ensureHeaderLine(headerName, codeText, isDelete = false) {
    return window.GmcBlockAckHelper ? window.GmcBlockAckHelper.ensureHeaderLine(headerName, codeText, this.spill, isDelete) : String(codeText || "").trim();
  }

  /** Capture immédiatement le code extrait d'un bloc dès pointerdown/mousedown. */
  captureTargetSnapshot(item) {
    if (!item || this.isItemPurged(item) || item.awaitingWatcherAck) return "";
    const snap = this.extractSingleItemCode(item);
    if (snap) item._capturedPayload = snap;
    return snap;
  }

  /** Extrait le code complet (bloc ou segment virtuel + débordement éventuel) avec en-tête garanti. */
  extractSingleItemCode(item) {
    const isDel = Boolean(item?.isDeleteBlock);
    if (this.isItemPurged(item) && item.cachedCombinedCode) return this.ensureHeaderLine(item.headerName, item.cachedCombinedCode, isDel);
    if (item?.isVirtualSegment) {
      let extraAfter = "";
      if (item.isLastVirtualSegment) {
        const sp = this.spill.collect(item.el);
        item.spilledNodes = sp.nodes;
        extraAfter = sp.afterText;
      }
      const combinedSeg = this.ensureHeaderLine(item.headerName, [item.virtualRawCode, extraAfter].filter(Boolean).join("\n"), isDel);
      if (combinedSeg) item.cachedCombinedCode = combinedSeg;
      return combinedSeg;
    }
    const baseCode = this.spill.extractRawCode(item.el);
    const sp = this.spill.collect(item.el);
    item.spilledNodes = sp.nodes;
    const combined = this.ensureHeaderLine(item.headerName, [sp.beforeText, baseCode, sp.afterText].filter(Boolean).join("\n"), isDel);
    if (combined) item.cachedCombinedCode = combined;
    return combined;
  }
  /** Extrait le code d'un bloc seul ou de tout un groupe de tour. */
  extractCombinedCode(item) {
    if (Array.isArray(item?.groupItems) && item.groupItems.length > 1) {
      return item.groupItems.map((m) => this.extractSingleItemCode(m)).filter(Boolean).join("\n\n");
    }
    return this.extractSingleItemCode(item);
  }

  /** Purge le contenu DOM d'un bloc en conservant son cache mémoire. */
  purgeDomOnly(item, customMessage = "Contenu copié et purgé", skipBudget = false) {
    const { el, headerName } = item;
    if (!el || this.isItemPurged(item)) return false;
    const rawBeforePurge = item.isVirtualSegment ? item.virtualRawCode : this.spill.extractRawCode(el);
    if (!item.cachedCombinedCode) this.extractSingleItemCode(item);
    const sig = item.blockSig || this.computeBlockSignature(headerName, rawBeforePurge || item.cachedCombinedCode);
    if (sig) {
      item.blockSig = sig;
      this.rememberPurgedForTurn(el, sig, customMessage);
    }
    const codeLen = String(item.cachedCombinedCode || "").length;
    if (codeLen > 0 && !skipBudget) this.tokenBudget?.recordPurgedBlock?.(`${headerName || "bloc"}|${codeLen}`, codeLen);
    const purgeDomNode = !this.hasUnpurgedVirtualSiblings(item);
    if (this.controlsUi) return this.controlsUi.applyDomPurge(item, customMessage, purgeDomNode);
    item.purged = true;
    if (purgeDomNode) el.setAttribute("data-gmc-purged", "true");
    return true;
  }

  /** Indique si un bloc présente un débordement hors <pre>. */
  isSpilledItem(item) {
    return Boolean(item?.hasSpill || item?.spilledNodes?.length > 0 || item?.cardEl?.classList?.contains?.("gmc-spilled"));
  }

  /** Synchronise les contrôles et l'affichage de tous les blocs suivis. */
  refreshAllBlockControls() {
    for (const it of this.trackedBlocks) {
      if (it?.el && it.el.isConnected !== false) {
        this.attachHeaderControls(it.el, it);
        this.syncItem(it);
      }
    }
  }

  /** Purge tous les blocs non purgés et replie les tours anciens. */
  purgeAll() {
    let any = false;
    this.trackedBlocks.forEach((b) => { if (this.purgeDomOnly(b, "Purge manuelle")) any = true; });
    const turns = this.compactOldConversationTurns();
    if (any || turns > 0) {
      this.refreshAllBlockControls();
      if (typeof this.onPurge === "function") this.onPurge();
    }
  }

  /** Replie les anciens tours de conversation au-delà de MAX_VISIBLE_TURNS. */
  compactOldConversationTurns() {
    return this.compactor ? this.compactor.compactOldTurns() : 0;
  }

  /** Transmet au watcher ou copie dans le presse-papiers avant purge. */
  async confirmCopyTargets(targets, payload) {
    if (window.GmcBlockAckHelper) return window.GmcBlockAckHelper.copyAndConfirmBeforePurge(targets, payload, this);
    try { await navigator.clipboard.writeText(payload); } catch (_e) {}
    return true;
  }
  /** Copie dans le presse-papiers, attend confirmation du watcher puis purge. */
  async copyAndPurgeTargets(targets, isAutoCycle = false) {
    const liveTargets = window.GmcBlockAckHelper ? window.GmcBlockAckHelper.resolveLiveTargets(targets, this) : (Array.isArray(targets) ? targets.filter(Boolean) : new Array());
    const readyTargets = liveTargets.filter((it) => !this.isItemPurged(it) && !it.awaitingWatcherAck);
    if (readyTargets.length === 0) return 0;
    const payload = readyTargets.map((it) => { const p = it._capturedPayload || this.extractSingleItemCode(it); it._capturedPayload = ""; return p; }).filter(Boolean).join("\n\n");
    if (!payload || !(await this.confirmCopyTargets(readyTargets, payload))) return 0;
    let purgedCount = 0;
    for (const item of readyTargets) { if (this.purgeDomOnly(item)) purgedCount += 1; }
    if (purgedCount > 0) {
      this.refreshAllBlockControls();
      if (typeof this.onPurge === "function") this.onPurge();
      if (!isAutoCycle && typeof this.onManualCopy === "function") this.onManualCopy();
      const lastItem = readyTargets.at(-1);
      if (lastItem && !this.hasNextUnpurgedBlock(lastItem)) this.maybeAutoSendSuite(lastItem);
    }
    return purgedCount;
  }

  async copyAndPurgeSingle(item) { return (!item || this.isItemPurged(item) || item.awaitingWatcherAck) ? 0 : this.copyAndPurgeTargets([item], false); }
  async copyAndPurgeAll(isAutoCycle = false) { return this.copyAndPurgeTargets(this.getUnpurgedBlocks(), isAutoCycle); }
  async copyAndPurgeFrom(startItem) { return this.copyAndPurgeTargets(this.getUnpurgedBlocksFrom(startItem), false); }
  async copyOnly(item) { const text = this.extractCombinedCode(item); try { await navigator.clipboard.writeText(text); } catch (_err) {} return text; }
  findTurnContainer(el) { return this.verifier ? this.verifier.findTurnContainer(el) : (el?.parentElement || null); }
  hasSuitePromptAfterBlock(item) { return this.verifier ? this.verifier.hasSuitePromptAfterBlock(item) : false; }
  maybeAutoSendSuite(item) { return this.suiteHelper ? this.suiteHelper.scheduleAutoSuite(item, this) : false; }
  hasNextUnpurgedBlock(currentItem) { const idx = this.trackedBlocks.indexOf(currentItem); return idx >= 0 && this.trackedBlocks.slice(idx + 1).some((b) => b?.el && b.el.isConnected !== false && !this.isItemPurged(b)); }
  async copyAndPurge(item) { const members = Array.isArray(item?.groupItems) && item.groupItems.length > 1 ? item.groupItems : [item]; await this.copyAndPurgeTargets(members, false); }
  toggleBlockDisplay(item) { this.grouper?.toggleBlockDisplay(item, this); }
  groupTurnBlocks() { this.pruneDisconnectedBlocks(); this.grouper?.groupTurnBlocks(this.trackedBlocks, (el) => this.findTurnContainer(el)); }
  buildFallbackAttachmentName(headerName) { return this.verifier ? this.verifier.buildFallbackAttachmentName(headerName) : (headerName || "bloc.txt") + ".txt"; }
  async verifyWithAi(item) { if (!this.verifier) return; this.resetAutoSuiteQuota(); await this.verifier.verifyWithAi(item, (it) => this.extractSingleItemCode(it)); }
  syncItem(item) { if (item?.el && this.controlsUi) { item._mgrRef = this; this.controlsUi.syncItemVisuals(item, this); } }
  createPurgeBtn(item) { return this.controlsUi ? this.controlsUi.createPurgeBtn(item, (it) => this.copyAndPurgeSingle(it), (it) => this.captureTargetSnapshot(it)) : document.createElement("button"); }
  createDownloadBtn(item) { return this.controlsUi ? this.controlsUi.createDownloadBtn(item, (it) => this.extractCombinedCode(it)) : document.createElement("button"); }
  attachHeaderControls(pre, item) { this.controlsUi?.attachHeaderControls(pre, item); }
  isDeleteHeader(rawCode) { const first = this.spill.findFirstNonEmptyLine(rawCode); return Boolean((this.spill.DELETE_FILE_REGEX || /^(?:(?:#|\/\/)\s*)?=== DELETE_FILE:\s*(.+?)\s*===\s*$/).test(first)); }
  detectHeaderName(rawCode) { const m = this.spill.findFirstNonEmptyLine(rawCode).match(this.spill.FILE_TAG_REGEX); return m ? m.at(1) : (this.svgPreview?.hasSvg(rawCode) ? "image.svg" : null); }

  /** Enregistre un segment FILE / FILE_PART / DELETE_FILE dans trackedBlocks. */
  registerTrackedSegment(pre, seg, preExisting, insertAnchor = true) {
    const item = this.controlsUi.buildTrackedBlockItem(pre, seg.headerName, preExisting, this);
    item.isDeleteBlock = Boolean(seg.isDeleteBlock);
    if (seg.isVirtualSegment) { item.isVirtualSegment = true; item.isLastVirtualSegment = Boolean(seg.isLastVirtualSegment); item.virtualRawCode = seg.code; }
    item.blockSig = this.computeBlockSignature(seg.headerName, seg.code);
    this.trackedBlocks.push(item);
    if (insertAnchor) { pre.parentNode.insertBefore(item.placeholderEl, pre); pre.classList.add("gmc-collapsed-code"); }
    const prevPurgeMsg = item.blockSig ? this.getPurgedMessageForTurn(pre, item.blockSig) : null;
    if (prevPurgeMsg) this.purgeDomOnly(item, prevPurgeMsg, true);
  }

  /** Analyse les balises <pre> du DOM et regroupe les blocs par tour. */
  scan(preExisting = false) {
    this.pruneDisconnectedBlocks();
    for (const pre of document.querySelectorAll("pre")) {
      if (pre.getAttribute("data-gmc-processed") === "true") continue;
      const rawCode = this.spill.extractRawCode(pre);
      const isDel = this.isDeleteHeader(rawCode);
      if (!rawCode.includes("\n") && !preExisting && !isDel) continue;
      const headerName = this.detectHeaderName(rawCode);
      if (!headerName || !this.controlsUi) continue;
      pre.setAttribute("data-gmc-processed", "true");
      const merged = typeof this.spill.splitMergedBlocks === "function" ? this.spill.splitMergedBlocks(rawCode) : [];
      if (merged.length > 1) merged.forEach((seg, idx) => this.registerTrackedSegment(pre, { ...seg, isVirtualSegment: true, isLastVirtualSegment: idx === merged.length - 1 }, preExisting, idx === 0));
      else this.registerTrackedSegment(pre, { headerName, isDeleteBlock: isDel, code: rawCode }, preExisting, true);
    }
    this.groupTurnBlocks();
    for (const item of this.trackedBlocks) { this.attachHeaderControls(item.el, item); this.syncItem(item); }
  }
}
window.GmcCodeBlockManager = CodeBlockManager;

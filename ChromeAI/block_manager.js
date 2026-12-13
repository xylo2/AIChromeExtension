// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Repliage, regroupement par tour, purge DOM et auto-Continue. */
class CodeBlockManager {
  /** Initialise les détecteurs, seuils DOM et assistants. */
  constructor(
    spillDetector, chatInjector, onPurgeCallback = null,
    svgPreview = null, tokenBudget = null,
    onManualCopyCallback = null, canAutoSuiteFn = null
  ) {
    window.GmcBlockPurgeHelper?.initManager(this, {
      spillDetector, chatInjector, onPurgeCallback, svgPreview,
      tokenBudget, onManualCopyCallback, canAutoSuiteFn
    });
  }
  /** Calcule une empreinte stable par en-tête et début de code. */
  computeBlockSignature(headerName, rawCode) {
    const hdr = String(headerName || "").trim();
    const head = String(rawCode || "").replace(/\s+/g, " ").trim();
    return hdr ? `${hdr}|${head.slice(0, 160)}` : "";
  }
  /** Mémorise l'état purgé d'un bloc pour son tour parent. */
  rememberPurgedForTurn(el, sig, customMessage) {
    const turn = this.findTurnContainer(el);
    this.grouper?.rememberPurgedForTurn(turn, sig, customMessage);
  }
  /** Retourne le message de purge si déjà purgé dans ce tour. */
  getPurgedMessageForTurn(el, sig) {
    if (!this.grouper) return null;
    return this.grouper.getPurgedMessageForTurn(
      this.findTurnContainer(el), sig
    );
  }
  /** Vérifie si un bloc suivi a déjà été purgé du DOM. */
  isItemPurged(item) {
    if (!item) return false;
    if (item.isVirtualSegment) return Boolean(item.purged);
    const attr = item.el?.getAttribute?.("data-gmc-purged");
    return Boolean(item.purged || attr === "true");
  }
  /** Indique si d'autres segments virtuels partagent ce pre. */
  hasUnpurgedVirtualSiblings(item) {
    return Boolean(
      item?.isVirtualSegment && item.el && this.trackedBlocks.some(
        (b) => b && b !== item && b.el === item.el && !this.isItemPurged(b)
      )
    );
  }
  /** Retire les blocs dont le nœud DOM a été détaché. */
  pruneDisconnectedBlocks() {
    this.trackedBlocks = this.trackedBlocks.filter(
      (b) => b?.el && b.el.isConnected !== false
    );
  }
  /** Retourne tous les blocs suivis encore non purgés. */
  getUnpurgedBlocks() {
    return this.trackedBlocks.filter(
      (b) => b?.el && b.el.isConnected !== false && !this.isItemPurged(b)
    );
  }
  /** Retourne les blocs non purgés à partir de startItem inclus. */
  getUnpurgedBlocksFrom(startItem) {
    if (window.GmcBlockPurgeHelper) {
      return window.GmcBlockPurgeHelper.getUnpurgedBlocksFrom(this, startItem);
    }
    if (!this._isScanning) this.scan(false);
    const idx = this.trackedBlocks.indexOf(startItem);
    const slice = idx >= 0
      ? this.trackedBlocks.slice(idx)
      : this.trackedBlocks;
    return slice.filter(
      (b) => b?.el && b.el.isConnected !== false && !this.isItemPurged(b)
    );
  }
  /** Retourne le nombre de blocs non purgés. */
  getUnpurgedCount() {
    return this.getUnpurgedBlocks().length;
  }
  /** Réinitialise le quota d'auto-envoi Suite. */
  resetAutoSuiteQuota() {
    this.suiteHelper?.resetQuota();
  }
  /** Exécute une mutation DOM en conservant le défilement. */
  preserveScrollAround(_targetEl, mutatorFn) {
    return mutatorFn();
  }
  /** Formate le libellé affiché dans la carte placeholder. */
  formatLabel(headerName, lineCount, hasSpill, hasSvg = false) {
    if (window.GmcBlockPurgeHelper) {
      return window.GmcBlockPurgeHelper.formatLabel(
        this, headerName, lineCount, hasSpill, hasSvg
      );
    }
    return `📄 ${headerName} (${lineCount} lignes)`;
  }
  /** Garantit la présence de la balise FILE en tête du contenu. */
  ensureHeaderLine(headerName, codeText, isDelete = false) {
    if (window.GmcBlockPurgeHelper) {
      return window.GmcBlockPurgeHelper.ensureHeaderLine(
        this, headerName, codeText, isDelete
      );
    }
    if (window.GmcBlockAckHelper) {
      return window.GmcBlockAckHelper.ensureHeaderLine(
        headerName, codeText, this.spill, isDelete
      );
    }
    return String(codeText || "").trim();
  }
  /** Capture un instantané du code dès le pointerdown. */
  captureTargetSnapshot(item) {
    if (!item || this.isItemPurged(item) || item.awaitingWatcherAck) return "";
    const snap = this.extractSingleItemCode(item);
    if (snap) item._capturedPayload = snap;
    return snap;
  }
  /** Extrait le code complet d'un bloc suivi avec son en-tête. */
  extractSingleItemCode(item) {
    if (window.GmcBlockAckHelper) {
      return window.GmcBlockAckHelper.extractSingleItemCode(item, this);
    }
    const baseCode = item?.isVirtualSegment
      ? item.virtualRawCode : this.spill.extractRawCode(item.el);
    return this.ensureHeaderLine(
      item.headerName, baseCode, Boolean(item?.isDeleteBlock)
    );
  }
  /** Extrait le code d'un bloc seul ou d'un groupe de tour. */
  extractCombinedCode(item) {
    return window.GmcBlockAckHelper
      ? window.GmcBlockAckHelper.extractCombinedCode(item, this)
      : this.extractSingleItemCode(item);
  }
  /** Purge un bloc du DOM en mémorisant empreinte et budget. */
  purgeDomOnly(item, customMessage = "Contenu copié et purgé", skip = false) {
    return Boolean(window.GmcBlockPurgeHelper?.purgeDomOnly(
      this, item, customMessage, skip
    ));
  }
  /** Indique si un bloc présente un débordement hors pre. */
  isSpilledItem(item) {
    return Boolean(
      item?.hasSpill || item?.spilledNodes?.length > 0
      || item?.cardEl?.classList?.contains?.("gmc-spilled")
    );
  }
  /** Rafraîchit les contrôles et l'état visuel des blocs actifs. */
  refreshAllBlockControls() {
    for (const it of this.trackedBlocks) {
      if (it?.el && it.el.isConnected !== false) {
        this.attachHeaderControls(it.el, it);
        this.syncItem(it);
      }
    }
  }
  /** Purge tous les blocs suivis et compacte les anciens tours. */
  purgeAll() {
    window.GmcBlockPurgeHelper?.purgeAll(this);
  }
  /** Compacte les anciens tours de conversation hors seuil. */
  compactOldConversationTurns() {
    return this.compactor ? this.compactor.compactOldTurns() : 0;
  }
  /** Transmet ou copie puis purge une liste de blocs cibles. */
  async copyAndPurgeTargets(targets, isAutoCycle = false) {
    if (window.GmcBlockPurgeHelper) {
      return window.GmcBlockPurgeHelper.copyAndPurgeTargets(
        this, targets, isAutoCycle
      );
    }
    if (window.GmcBlockAckHelper) {
      return window.GmcBlockAckHelper.copyAndPurgeTargets(
        targets, isAutoCycle, this
      );
    }
    return 0;
  }
  /** Copie et purge un seul bloc suivi. */
  async copyAndPurgeSingle(item) {
    if (!item || this.isItemPurged(item) || item.awaitingWatcherAck) return 0;
    return this.copyAndPurgeTargets([item], false);
  }
  /** Copie et purge l'ensemble des blocs non purgés. */
  async copyAndPurgeAll(isAutoCycle = false) {
    return this.copyAndPurgeTargets(this.getUnpurgedBlocks(), isAutoCycle);
  }
  /** Copie et purge les blocs non purgés à partir de startItem. */
  async copyAndPurgeFrom(startItem) {
    return this.copyAndPurgeTargets(
      this.getUnpurgedBlocksFrom(startItem), false
    );
  }
  /** Copie le code combiné d'un bloc sans le purger du DOM. */
  async copyOnly(item) {
    const text = this.extractCombinedCode(item);
    const clip = typeof navigator !== "undefined"
      ? navigator?.clipboard : window?.navigator?.clipboard;
    try { await clip?.writeText?.(text); } catch (_err) {}
    return text;
  }
  /** Retourne le conteneur du tour parent de el. */
  findTurnContainer(el) {
    return this.verifier
      ? this.verifier.findTurnContainer(el) : (el?.parentElement || null);
  }
  /** Indique si un prompt Suite suit déjà le bloc. */
  hasSuitePromptAfterBlock(item) {
    return Boolean(this.verifier?.hasSuitePromptAfterBlock(item));
  }
  /** Planifie l'auto-envoi Suite après le bloc courant. */
  maybeAutoSendSuite(item) {
    return Boolean(this.suiteHelper?.scheduleAutoSuite(item, this));
  }
  /** Indique s'il reste un bloc non purgé après currentItem. */
  hasNextUnpurgedBlock(currentItem) {
    const idx = this.trackedBlocks.indexOf(currentItem);
    if (idx < 0) return false;
    return this.trackedBlocks.slice(idx + 1).some(
      (b) => b?.el && b.el.isConnected !== false && !this.isItemPurged(b)
    );
  }
  /** Copie et purge un bloc ou tout son groupe de tour. */
  async copyAndPurge(item) {
    const hasGroup = Array.isArray(item?.groupItems)
      && item.groupItems.length > 1;
    await this.copyAndPurgeTargets(hasGroup ? item.groupItems : [item], false);
  }
  /** Bascule l'affichage déplié/replié d'un bloc. */
  toggleBlockDisplay(item) { this.grouper?.toggleBlockDisplay(item, this); }
  /** Regroupe les blocs appartenant à un même tour. */
  groupTurnBlocks() {
    this.pruneDisconnectedBlocks();
    this.grouper?.groupTurnBlocks(
      this.trackedBlocks, (el) => this.findTurnContainer(el)
    );
  }
  /** Construit un nom de pièce jointe de repli. */
  buildFallbackAttachmentName(headerName) {
    return this.verifier
      ? this.verifier.buildFallbackAttachmentName(headerName)
      : `${headerName || "bloc.txt"}.txt`;
  }
  /** Soumet un bloc à l'IA pour vérifier sa récupération. */
  async verifyWithAi(item) {
    if (!this.verifier) return;
    this.resetAutoSuiteQuota();
    await this.verifier.verifyWithAi(
      item, (it) => this.extractSingleItemCode(it)
    );
  }
  /** Synchronise l'état visuel d'un bloc suivi. */
  syncItem(item) {
    if (!item?.el || !this.controlsUi) return;
    item._mgrRef = this;
    this.controlsUi.syncItemVisuals(item, this);
  }
  /** Crée le bouton d'envoi et purge d'un bloc. */
  createPurgeBtn(item) {
    if (!this.controlsUi) return document.createElement("button");
    return this.controlsUi.createPurgeBtn(
      item, (it) => this.copyAndPurgeSingle(it),
      (it) => this.captureTargetSnapshot(it)
    );
  }
  /** Crée le bouton de téléchargement local d'un bloc. */
  createDownloadBtn(item) {
    if (!this.controlsUi) return document.createElement("button");
    return this.controlsUi.createDownloadBtn(
      item, (it) => this.extractCombinedCode(it)
    );
  }
  /** Attache les contrôles d'en-tête sur un bloc pre. */
  attachHeaderControls(pre, item) {
    this.controlsUi?.attachHeaderControls(pre, item);
  }
  /** Indique si la première ligne est une balise DELETE_FILE. */
  isDeleteHeader(rawCode) {
    return Boolean(window.GmcBlockPurgeHelper?.isDeleteHeader(this, rawCode));
  }
  /** Détecte le nom d'en-tête FILE ou SVG d'un bloc. */
  detectHeaderName(rawCode) {
    return window.GmcBlockPurgeHelper?.detectHeaderName(this, rawCode) || null;
  }
  /** Enregistre un segment suivi et insère son placeholder. */
  registerTrackedSegment(pre, seg, preExisting, insertAnchor = true) {
    window.GmcBlockPurgeHelper?.registerTrackedSegment(
      this, pre, seg, preExisting, insertAnchor
    );
  }
  /** Parcourt le document pour indexer les blocs de code. */
  scan(preExisting = false) {
    if (this._isScanning) return;
    this._isScanning = true;
    try {
      if (window.GmcBlockAckHelper?.scanDocumentBlocks) {
        window.GmcBlockAckHelper.scanDocumentBlocks(this, preExisting);
        return;
      }
      this.pruneDisconnectedBlocks();
    } finally { this._isScanning = false; }
  }
}
window.GmcCodeBlockManager = CodeBlockManager;

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Repliage, regroupement par tour, purge DOM et auto-Continue.
 */
class CodeBlockManager {
  /** Initialise les détecteurs, seuils DOM et assistants. */
  constructor(
    spillDetector, chatInjector, onPurgeCallback = null,
    svgPreview = null, tokenBudget = null,
    onManualCopyCallback = null, canAutoSuiteFn = null
  ) {
    this.spill = spillDetector;
    this.chat = chatInjector;
    this.onPurge = onPurgeCallback;
    this.onManualCopy = onManualCopyCallback;
    this.canAutoSuite = typeof canAutoSuiteFn === "function"
      ? canAutoSuiteFn
      : () => true;
    this.svgPreview = svgPreview;
    this.tokenBudget = tokenBudget;
    const Verifier = window.GmcBlockVerificationHelper;
    this.verifier = Verifier
      ? new Verifier(chatInjector, spillDetector)
      : null;
    const Controls = window.GmcBlockControlsUiHelper;
    this.controlsUi = Controls
      ? new Controls(spillDetector, svgPreview)
      : null;
    const Grouper = window.GmcTurnBlockGrouperHelper;
    this.grouper = Grouper ? new Grouper() : null;
    const Suite = window.GmcSuiteBannerHelper;
    this.suiteHelper = Suite
      ? new Suite(chatInjector, this.canAutoSuite)
      : null;
    this.MAX_SAFE_LINES = 75;
    this.MAX_ACTIVE_DOM_BLOCKS = 4;
    this.MAX_VISIBLE_TURNS = 4;
    this.TURN_SELECTOR = '.mZJni, .pWvJNd, [data-scope-id="turn"], '
      + '[data-aim-turn], [data-turn-id], message-content, '
      + 'model-response, user-query, .ds-message, .ds-markdown';
    const Compactor = window.GmcTurnCompactorHelper;
    this.compactor = Compactor
      ? new Compactor(this.MAX_VISIBLE_TURNS, this.TURN_SELECTOR)
      : null;
    this.trackedBlocks = [];
    this.onRunFileTest = null;
    this._isScanning = false;
  }
  /** Calcule une empreinte stable par en-tête et début de code. */
  computeBlockSignature(headerName, rawCode) {
    const hdr = String(headerName || "").trim();
    const head = String(rawCode || "").replace(/\s+/g, " ").trim();
    return hdr ? `${hdr}|${head.slice(0, 160)}` : "";
  }

  /** Mémorise l'état purgé d'un bloc pour son tour parent. */
  rememberPurgedForTurn(el, sig, customMessage) {
    this.grouper?.rememberPurgedForTurn(
      this.findTurnContainer(el), sig, customMessage
    );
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
      item?.isVirtualSegment
      && item.el
      && this.trackedBlocks.some(
        (b) => b && b !== item && b.el === item.el
          && !this.isItemPurged(b)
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
    if (!this._isScanning) this.scan(false);
    let idx = this.trackedBlocks.indexOf(startItem);
    if (idx < 0 && startItem?.headerName) {
      idx = this.trackedBlocks.findIndex(
        (b) => b?.headerName === startItem.headerName
          && !this.isItemPurged(b)
      );
    }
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
    const svgTag = hasSvg ? " [SVG — survoler pour aperçu]" : "";
    if (hasSpill) {
      return `🚨 ${headerName}${svgTag} (${lineCount} lignes — `
        + "débordement hors bloc récupéré)";
    }
    if (lineCount > this.MAX_SAFE_LINES) {
      return `⚠️ ${headerName}${svgTag} (${lineCount} lignes — `
        + "bloc long > 75)";
    }
    const icon = hasSvg ? "🖼️" : "📄";
    return `${icon} ${headerName}${svgTag} (${lineCount} lignes)`;
  }
  /** Garantit la présence de la balise FILE en tête du contenu. */
  ensureHeaderLine(headerName, codeText, isDelete = false) {
    if (window.GmcBlockAckHelper) {
      return window.GmcBlockAckHelper.ensureHeaderLine(
        headerName, codeText, this.spill, isDelete
      );
    }
    const hdr = String(headerName || "").trim();
    const body = String(codeText || "").trim();
    const first = this.spill.findFirstNonEmptyLine(body);
    if (!hdr || hdr === "image.svg" || this.spill.FILE_TAG_REGEX.test(first)) {
      return body;
    }
    if (isDelete) return `=== DELETE_FILE: ${hdr} ===\n=== END_FILE ===`;
    const tag = hdr.includes("|")
      ? `=== FILE_PART: ${hdr} ===`
      : `=== FILE: ${hdr} ===`;
    return body ? `${tag}\n${body}` : tag;
  }

  /** Capture un instantané du code dès le pointerdown. */
  captureTargetSnapshot(item) {
    if (!item || this.isItemPurged(item) || item.awaitingWatcherAck) {
      return "";
    }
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
      ? item.virtualRawCode
      : this.spill.extractRawCode(item.el);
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
    if (!item?.el || this.isItemPurged(item)) return false;
    const raw = item.isVirtualSegment
      ? item.virtualRawCode
      : this.spill.extractRawCode(item.el);
    if (!item.cachedCombinedCode) this.extractSingleItemCode(item);
    const sig = item.blockSig || this.computeBlockSignature(
      item.headerName, raw || item.cachedCombinedCode
    );
    if (sig) {
      item.blockSig = sig;
      this.rememberPurgedForTurn(item.el, sig, customMessage);
    }
    const len = String(item.cachedCombinedCode || "").length;
    if (len > 0 && !skip) {
      this.tokenBudget?.recordPurgedBlock?.(
        `${item.headerName || "bloc"}|${len}`, len
      );
    }
    const purgeNode = !this.hasUnpurgedVirtualSiblings(item);
    if (this.controlsUi) {
      return this.controlsUi.applyDomPurge(item, customMessage, purgeNode);
    }
    item.purged = true;
    if (purgeNode) item.el.setAttribute("data-gmc-purged", "true");
    return true;
  }

  /** Indique si un bloc présente un débordement hors pre. */
  isSpilledItem(item) {
    return Boolean(
      item?.hasSpill
      || item?.spilledNodes?.length > 0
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
    let any = false;
    this.trackedBlocks.forEach((b) => {
      if (this.purgeDomOnly(b, "Purge manuelle")) any = true;
    });
    if (any || this.compactOldConversationTurns() > 0) {
      this.refreshAllBlockControls();
      this.onPurge?.();
    }
  }
  /** Compacte les anciens tours de conversation hors seuil. */
  compactOldConversationTurns() {
    return this.compactor ? this.compactor.compactOldTurns() : 0;
  }

  /** Transmet ou copie puis purge une liste de blocs cibles. */
  async copyAndPurgeTargets(targets, isAutoCycle = false) {
    if (window.GmcBlockAckHelper) {
      return window.GmcBlockAckHelper.copyAndPurgeTargets(
        targets, isAutoCycle, this
      );
    }
    const list = Array.isArray(targets)
      ? targets.filter((it) => it && !this.isItemPurged(it))
      : [];
    const payload = list
      .map((it) => this.extractSingleItemCode(it))
      .filter(Boolean)
      .join("\n\n");
    if (!payload) return 0;
    const clip = typeof navigator !== "undefined"
      ? navigator?.clipboard
      : window?.navigator?.clipboard;
    await clip?.writeText?.(payload);
    list.forEach((it) => this.purgeDomOnly(it));
    const last = list.at(-1);
    if (last && !isAutoCycle && !this.hasNextUnpurgedBlock(last)) {
      this.maybeAutoSendSuite(last);
    }
    return list.length;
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
      ? navigator?.clipboard
      : window?.navigator?.clipboard;
    try { await clip?.writeText?.(text); } catch (_err) {}
    return text;
  }
  /** Retourne le conteneur du tour parent de el. */
  findTurnContainer(el) {
    if (this.verifier) return this.verifier.findTurnContainer(el);
    return el?.parentElement || null;
  }

  /** Indique si un prompt Suite suit déjà le bloc. */
  hasSuitePromptAfterBlock(item) {
    if (!this.verifier) return false;
    return this.verifier.hasSuitePromptAfterBlock(item);
  }

  /** Planifie l'auto-envoi Suite après le bloc courant. */
  maybeAutoSendSuite(item) {
    if (!this.suiteHelper) return false;
    return this.suiteHelper.scheduleAutoSuite(item, this);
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
    const members = hasGroup ? item.groupItems : [item];
    await this.copyAndPurgeTargets(members, false);
  }

  /** Bascule l'affichage déplié/replié d'un bloc. */
  toggleBlockDisplay(item) {
    this.grouper?.toggleBlockDisplay(item, this);
  }

  /** Regroupe les blocs appartenant à un même tour. */
  groupTurnBlocks() {
    this.pruneDisconnectedBlocks();
    this.grouper?.groupTurnBlocks(
      this.trackedBlocks, (el) => this.findTurnContainer(el)
    );
  }

  /** Construit un nom de pièce jointe de repli. */
  buildFallbackAttachmentName(headerName) {
    if (this.verifier) {
      return this.verifier.buildFallbackAttachmentName(headerName);
    }
    return `${headerName || "bloc.txt"}.txt`;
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
    const delRe = this.spill.DELETE_FILE_REGEX
      || /^(?:(?:#|\/\/)\s*)?=== DELETE_FILE:\s*(.+?)\s*===\s*$/;
    return Boolean(delRe.test(this.spill.findFirstNonEmptyLine(rawCode)));
  }
  /** Détecte le nom d'en-tête FILE ou SVG d'un bloc. */
  detectHeaderName(rawCode) {
    const match = this.spill.findFirstNonEmptyLine(rawCode)
      .match(this.spill.FILE_TAG_REGEX);
    if (match) return match.at(1);
    return this.svgPreview?.hasSvg(rawCode) ? "image.svg" : null;
  }
  /** Enregistre un segment suivi et insère son placeholder. */
  registerTrackedSegment(pre, seg, preExisting, insertAnchor = true) {
    const item = this.controlsUi.buildTrackedBlockItem(
      pre, seg.headerName, preExisting, this
    );
    const segCode = seg.content ?? seg.code ?? "";
    item.isDeleteBlock = Boolean(seg.isDeleteBlock);
    if (seg.isVirtualSegment) {
      item.isVirtualSegment = true;
      item.isLastVirtualSegment = Boolean(seg.isLastVirtualSegment);
      item.virtualRawCode = segCode;
    }
    item.blockSig = this.computeBlockSignature(seg.headerName, segCode);
    this.trackedBlocks.push(item);
    if (insertAnchor) {
      pre.parentNode.insertBefore(item.placeholderEl, pre);
      pre.classList.add("gmc-collapsed-code");
    }
    const prevMsg = item.blockSig
      ? this.getPurgedMessageForTurn(pre, item.blockSig) : null;
    if (prevMsg) this.purgeDomOnly(item, prevMsg, true);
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

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { BlockAckHelper } from "./block_ack_helper";
import type { TrackedBlockItem } from "./block_controls_render";
import type { BlockControlsUiHelper } from "./block_controls_ui";
import type { BlockPurgeManagerTarget, CodeBlockManagerOptions } from "./block_purge_helper";
import { BlockPurgeHelper } from "./block_purge_helper";
import type { BlockVerificationHelper } from "./block_verifier";
import type { SuiteBannerHelper } from "./suite_banner";
import type { TurnCompactorHelper } from "./turn_compactor";
import type { TurnBlockGrouperHelper } from "./turn_grouper";

/** Repliage, regroupement par tour, purge DOM et auto-Continue. */
export class CodeBlockManager implements BlockPurgeManagerTarget {
  spill!: CodeBlockManagerOptions["spillDetector"];
  chat: CodeBlockManagerOptions["chatInjector"] = null;
  onPurge: (() => void) | null = null;
  onManualCopy: (() => void) | null = null;
  canAutoSuite: () => boolean = () => true;
  svgPreview: CodeBlockManagerOptions["svgPreview"] = null;
  tokenBudget: CodeBlockManagerOptions["tokenBudget"] = null;
  verifier!: BlockVerificationHelper;
  controlsUi!: BlockControlsUiHelper;
  grouper!: TurnBlockGrouperHelper;
  suiteHelper!: SuiteBannerHelper;
  compactor!: TurnCompactorHelper;
  MAX_SAFE_LINES = 75;
  MAX_ACTIVE_DOM_BLOCKS = 4;
  MAX_VISIBLE_TURNS = 4;
  TURN_SELECTOR = "";
  trackedBlocks: TrackedBlockItem[] = [];
  onRunFileTest: ((filePath: string) => void) | null = null;
  _isScanning = false;

  /** Initialise les détecteurs, seuils DOM et assistants. */
  constructor(
    spillDetector: CodeBlockManagerOptions["spillDetector"],
    chatInjector: CodeBlockManagerOptions["chatInjector"] = null,
    onPurgeCallback: (() => void) | null = null,
    svgPreview: CodeBlockManagerOptions["svgPreview"] = null,
    tokenBudget: CodeBlockManagerOptions["tokenBudget"] = null,
    onManualCopyCallback: (() => void) | null = null,
    canAutoSuiteFn: (() => boolean) | null = null
  ) {
    BlockPurgeHelper.initManager(this, {
      spillDetector,
      chatInjector,
      onPurgeCallback,
      svgPreview,
      tokenBudget,
      onManualCopyCallback,
      canAutoSuiteFn,
    });
  }

  /** Calcule une empreinte stable par en-tête et début de code. */
  computeBlockSignature(headerName: string, rawCode: string): string {
    const hdr = String(headerName || "").trim();
    const head = String(rawCode || "").replace(/\s+/g, " ").trim();
    return hdr ? `${hdr}|${head.slice(0, 160)}` : "";
  }

  /** Mémorise l'état purgé d'un bloc pour son tour parent. */
  rememberPurgedForTurn(el: Element, sig: string, customMessage: string): void {
    const turn = this.findTurnContainer(el);
    this.grouper.rememberPurgedForTurn(turn, sig, customMessage);
  }

  /** Retourne le message de purge si déjà purgé dans ce tour. */
  getPurgedMessageForTurn(el: Element, sig: string): string | null {
    return this.grouper.getPurgedMessageForTurn(this.findTurnContainer(el), sig);
  }

  /** Vérifie si un bloc suivi a déjà été purgé du DOM. */
  isItemPurged(item: TrackedBlockItem | null | undefined): boolean {
    if (!item) return false;
    if (item.isVirtualSegment) return Boolean(item.purged);
    const attr = item.el?.getAttribute?.("data-gmc-purged");
    return Boolean(item.purged || attr === "true");
  }

  /** Indique si d'autres segments virtuels partagent ce pre. */
  hasUnpurgedVirtualSiblings(item: TrackedBlockItem): boolean {
    return Boolean(
      item?.isVirtualSegment
      && item.el
      && this.trackedBlocks.some(
        (b) => b && b !== item && b.el === item.el && !this.isItemPurged(b)
      )
    );
  }

  /** Retire les blocs dont le nœud DOM a été détaché. */
  pruneDisconnectedBlocks(): void {
    this.trackedBlocks = this.trackedBlocks.filter(
      (b) => b?.el && b.el.isConnected !== false
    );
  }

  /** Retourne tous les blocs suivis encore non purgés. */
  getUnpurgedBlocks(): TrackedBlockItem[] {
    return this.trackedBlocks.filter(
      (b) => b?.el && b.el.isConnected !== false && !this.isItemPurged(b)
    );
  }

  /** Retourne les blocs non purgés à partir de startItem inclus. */
  getUnpurgedBlocksFrom(startItem: TrackedBlockItem): TrackedBlockItem[] {
    return BlockPurgeHelper.getUnpurgedBlocksFrom(this, startItem);
  }

  /** Retourne le nombre de blocs non purgés. */
  getUnpurgedCount(): number {
    return this.getUnpurgedBlocks().length;
  }

  /** Réinitialise le quota d'auto-envoi Suite. */
  resetAutoSuiteQuota(): void {
    this.suiteHelper.resetQuota();
  }

  /** Exécute une mutation DOM en conservant le défilement. */
  preserveScrollAround<T>(_targetEl: Element | null, mutatorFn: () => T): T {
    return mutatorFn();
  }

  /** Formate le libellé affiché dans la carte placeholder. */
  formatLabel(
    headerName: string,
    lineCount: number,
    hasSpill: boolean,
    hasSvg = false
  ): string {
    return BlockPurgeHelper.formatLabel(
      this,
      headerName,
      lineCount,
      hasSpill,
      hasSvg
    );
  }
  /** Garantit la présence de la balise FILE en tête du contenu. */
  ensureHeaderLine(
    headerName: string,
    codeText: string,
    isDelete = false
  ): string {
    return BlockPurgeHelper.ensureHeaderLine(this, headerName, codeText, isDelete);
  }

  /** Capture un instantané du code dès le pointerdown. */
  captureTargetSnapshot(item: TrackedBlockItem): string {
    if (!item || this.isItemPurged(item) || item.awaitingWatcherAck) return "";
    const snap = this.extractSingleItemCode(item);
    if (snap) item._capturedPayload = snap;
    return snap;
  }

  /** Extrait le code complet d'un bloc suivi avec son en-tête. */
  extractSingleItemCode(item: TrackedBlockItem): string {
    return BlockAckHelper.extractSingleItemCode(item, this);
  }

  /** Extrait le code d'un bloc seul ou d'un groupe de tour. */
  extractCombinedCode(item: TrackedBlockItem): string {
    return BlockAckHelper.extractCombinedCode(item, this);
  }

  /** Purge un bloc du DOM en mémorisant empreinte et budget. */
  purgeDomOnly(
    item: TrackedBlockItem,
    customMessage = "Contenu copié et purgé",
    skip = false
  ): boolean {
    return BlockPurgeHelper.purgeDomOnly(this, item, customMessage, skip);
  }

  /** Indique si un bloc présente un débordement hors pre. */
  isSpilledItem(item: TrackedBlockItem): boolean {
    return Boolean(
      item?.hasSpill
      || (item?.spilledNodes?.length || 0) > 0
      || item?.cardEl?.classList?.contains?.("gmc-spilled")
    );
  }

  /** Rafraîchit les contrôles et l'état visuel des blocs actifs. */
  refreshAllBlockControls(): void {
    for (const it of this.trackedBlocks) {
      if (it?.el && it.el.isConnected !== false) {
        this.attachHeaderControls(it.el, it);
        this.syncItem(it);
      }
    }
  }

  /** Purge tous les blocs suivis et compacte les anciens tours. */
  purgeAll(): void {
    BlockPurgeHelper.purgeAll(this);
  }

  /** Compacte les anciens tours de conversation hors seuil. */
  compactOldConversationTurns(): number {
    return this.compactor.compactOldTurns();
  }

  /** Transmet ou copie puis purge une liste de blocs cibles. */
  async copyAndPurgeTargets(
    targets: TrackedBlockItem[],
    isAutoCycle = false
  ): Promise<number> {
    return BlockPurgeHelper.copyAndPurgeTargets(this, targets, isAutoCycle);
  }

  /** Copie et purge un seul bloc suivi. */
  async copyAndPurgeSingle(item: TrackedBlockItem): Promise<number> {
    if (!item || this.isItemPurged(item) || item.awaitingWatcherAck) return 0;
    return this.copyAndPurgeTargets([item], false);
  }

  /** Copie et purge l'ensemble des blocs non purgés. */
  async copyAndPurgeAll(isAutoCycle = false): Promise<number> {
    return this.copyAndPurgeTargets(this.getUnpurgedBlocks(), isAutoCycle);
  }

  /** Copie et purge les blocs non purgés à partir de startItem. */
  async copyAndPurgeFrom(startItem: TrackedBlockItem): Promise<number> {
    return this.copyAndPurgeTargets(this.getUnpurgedBlocksFrom(startItem), false);
  }

  /** Copie le code combiné d'un bloc sans le purger du DOM. */
  async copyOnly(item: TrackedBlockItem): Promise<string> {
    const text = this.extractCombinedCode(item);
    const clip = typeof navigator !== "undefined" ? navigator?.clipboard : null;
    try {
      await clip?.writeText?.(text);
    } catch {}
    return text;
  }

  /** Retourne le conteneur du tour parent de el. */
  findTurnContainer(el: Element | null): Element | null {
    return this.verifier.findTurnContainer(el);
  }

  /** Indique si un prompt Suite suit déjà le bloc. */
  hasSuitePromptAfterBlock(item: TrackedBlockItem): boolean {
    return this.verifier.hasSuitePromptAfterBlock(item);
  }

  /** Planifie l'auto-envoi Suite après le bloc courant. */
  maybeAutoSendSuite(item: TrackedBlockItem): boolean {
    return this.suiteHelper.scheduleAutoSuite(item, this as never);
  }

  /** Indique s'il reste un bloc non purgé après currentItem. */
  hasNextUnpurgedBlock(currentItem: TrackedBlockItem): boolean {
    const idx = this.trackedBlocks.indexOf(currentItem);
    if (idx < 0) return false;
    return this.trackedBlocks.slice(idx + 1).some(
      (b) => b?.el && b.el.isConnected !== false && !this.isItemPurged(b)
    );
  }

  /** Copie et purge un bloc ou tout son groupe de tour. */
  async copyAndPurge(item: TrackedBlockItem): Promise<void> {
    const hasGroup = Array.isArray(item?.groupItems) && item.groupItems.length > 1;
    await this.copyAndPurgeTargets(hasGroup ? item.groupItems! : [item], false);
  }

  /** Bascule l'affichage déplié/replié d'un bloc. */
  toggleBlockDisplay(item: TrackedBlockItem): void {
    this.grouper.toggleBlockDisplay(item, this as never);
  }

  /** Regroupe les blocs appartenant à un même tour. */
  groupTurnBlocks(): void {
    this.pruneDisconnectedBlocks();
    this.grouper.groupTurnBlocks(
      this.trackedBlocks,
      (el) => this.findTurnContainer(el)
    );
  }

  /** Construit un nom de pièce jointe de repli. */
  buildFallbackAttachmentName(headerName: string): string {
    return this.verifier.buildFallbackAttachmentName(headerName);
  }

  /** Soumet un bloc à l'IA pour vérifier sa récupération. */
  async verifyWithAi(item: TrackedBlockItem): Promise<void> {
    this.resetAutoSuiteQuota();
    await this.verifier.verifyWithAi(item, (it) => this.extractSingleItemCode(it as TrackedBlockItem));
  }

  /** Synchronise l'état visuel d'un bloc suivi. */
  syncItem(item: TrackedBlockItem): void {
    if (!item?.el || !this.controlsUi) return;
    item._mgrRef = this as never;
    this.controlsUi.syncItemVisuals(item, this as never);
  }

  /** Crée le bouton d'envoi et purge d'un bloc. */
  createPurgeBtn(item: TrackedBlockItem): HTMLButtonElement {
    return this.controlsUi.createPurgeBtn(
      item,
      (it) => this.copyAndPurgeSingle(it),
      (it) => this.captureTargetSnapshot(it)
    );
  }

  /** Crée le bouton de téléchargement local d'un bloc. */
  createDownloadBtn(item: TrackedBlockItem): HTMLButtonElement {
    return this.controlsUi.createDownloadBtn(
      item,
      (it) => this.extractCombinedCode(it)
    );
  }

  /** Attache les contrôles d'en-tête sur un bloc pre. */
  attachHeaderControls(pre: Element, item: TrackedBlockItem): void {
    this.controlsUi.attachHeaderControls(pre, item);
  }

  /** Indique si la première ligne est une balise DELETE_FILE. */
  isDeleteHeader(rawCode: string): boolean {
    return BlockPurgeHelper.isDeleteHeader(this, rawCode);
  }

  /** Détecte le nom d'en-tête FILE ou SVG d'un bloc. */
  detectHeaderName(rawCode: string): string | null {
    return BlockPurgeHelper.detectHeaderName(this, rawCode);
  }

  /** Enregistre un segment suivi et insère son placeholder. */
  registerTrackedSegment(
    pre: Element,
    seg: Parameters<typeof BlockPurgeHelper.registerTrackedSegment>[2],
    preExisting: boolean,
    insertAnchor = true
  ): void {
    BlockPurgeHelper.registerTrackedSegment(
      this,
      pre,
      seg,
      preExisting,
      insertAnchor
    );
  }

  /** Parcourt le document pour indexer les blocs de code. */
  scan(preExisting = false): void {
    if (this._isScanning) return;
    this._isScanning = true;
    try {
      BlockAckHelper.scanDocumentBlocks(this, preExisting);
    } finally {
      this._isScanning = false;
    }
  }
}

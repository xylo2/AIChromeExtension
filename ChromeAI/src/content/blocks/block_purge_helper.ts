// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { SvgPreviewManager } from "../svg/svg_preview";
import type { BlockAckManagerTarget } from "./block_ack_helper";
import { BlockAckHelper } from "./block_ack_helper";
import type { TrackedBlockItem } from "./block_controls_render";
import { BlockControlsUiHelper } from "./block_controls_ui";
import type { VerifierChatTarget } from "./block_verifier";
import { BlockVerificationHelper } from "./block_verifier";
import { SuiteBannerHelper } from "./suite_banner";
import { TurnCompactorHelper } from "./turn_compactor";
import { TurnBlockGrouperHelper } from "./turn_grouper";

/** Options d'initialisation transmises au constructeur de CodeBlockManager. */
export interface CodeBlockManagerOptions {
  spillDetector: BlockAckManagerTarget["spill"] & {
    DELETE_FILE_REGEX?: RegExp;
    findCodeBlockWrapper(el: Element | null): Element | null;
  };
  chatInjector: VerifierChatTarget | null;
  onPurgeCallback?: (() => void) | null;
  svgPreview?: SvgPreviewManager | null;
  tokenBudget?: { recordPurgedBlock?: (blockId: string, charLength: number) => void } | null;
  onManualCopyCallback?: (() => void) | null;
  canAutoSuiteFn?: (() => boolean) | null;
}

/** Contrat complet de CodeBlockManager manipulé par BlockPurgeHelper. */
export interface BlockPurgeManagerTarget extends Omit<BlockAckManagerTarget, "purgeDomOnly"> {
  chat: VerifierChatTarget | null;
  canAutoSuite: () => boolean;
  svgPreview: SvgPreviewManager | null;
  tokenBudget: { recordPurgedBlock?: (blockId: string, charLength: number) => void } | null;
  verifier: BlockVerificationHelper;
  controlsUi: BlockControlsUiHelper;
  grouper: TurnBlockGrouperHelper;
  suiteHelper: SuiteBannerHelper;
  compactor: TurnCompactorHelper;
  MAX_SAFE_LINES: number;
  MAX_ACTIVE_DOM_BLOCKS: number;
  MAX_VISIBLE_TURNS: number;
  TURN_SELECTOR: string;
  onRunFileTest: ((filePath: string) => void) | null;
  _isScanning: boolean;
  purgeDomOnly(item: TrackedBlockItem, customMessage?: string, skip?: boolean): boolean;
  extractSingleItemCode(item: TrackedBlockItem): string;
  computeBlockSignature(headerName: string, rawCode: string): string;
  rememberPurgedForTurn(el: Element, sig: string, customMessage: string): void;
  getPurgedMessageForTurn(el: Element, sig: string): string | null;
  hasUnpurgedVirtualSiblings(item: TrackedBlockItem): boolean;
  compactOldConversationTurns(): number;
}

/** Initialisation, sélection, purge DOM et copie des blocs suivis. */
export class BlockPurgeHelper {
  /** Initialise les détecteurs, seuils DOM et assistants du manager. */
  static initManager(mgr: BlockPurgeManagerTarget, opts: CodeBlockManagerOptions): void {
    mgr.spill = opts.spillDetector;
    mgr.chat = opts.chatInjector;
    mgr.onPurge = opts.onPurgeCallback ?? null;
    mgr.onManualCopy = opts.onManualCopyCallback ?? null;
    mgr.canAutoSuite = typeof opts.canAutoSuiteFn === "function"
      ? opts.canAutoSuiteFn
      : () => true;
    mgr.svgPreview = opts.svgPreview ?? null;
    mgr.tokenBudget = opts.tokenBudget ?? null;
    mgr.verifier = new BlockVerificationHelper(mgr.chat, mgr.spill);
    mgr.controlsUi = new BlockControlsUiHelper(mgr.spill as never, mgr.svgPreview);
    mgr.grouper = new TurnBlockGrouperHelper();
    mgr.suiteHelper = new SuiteBannerHelper(mgr.chat as never, mgr.canAutoSuite);
    mgr.MAX_SAFE_LINES = 75;
    mgr.MAX_ACTIVE_DOM_BLOCKS = 4;
    mgr.MAX_VISIBLE_TURNS = 4;
    mgr.TURN_SELECTOR = '.mZJni, .pWvJNd, [data-scope-id="turn"], '
      + '[data-aim-turn], [data-turn-id], message-content, '
      + 'model-response, user-query, .ds-message, .ds-markdown';
    mgr.compactor = new TurnCompactorHelper(mgr.MAX_VISIBLE_TURNS, mgr.TURN_SELECTOR);
    mgr.trackedBlocks = [];
    mgr.onRunFileTest = null;
    mgr._isScanning = false;
  }

  /** Retourne les blocs non purgés à partir de startItem inclus. */
  static getUnpurgedBlocksFrom(
    mgr: BlockPurgeManagerTarget,
    startItem: TrackedBlockItem
  ): TrackedBlockItem[] {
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
  static formatLabel(
    mgr: Pick<BlockPurgeManagerTarget, "MAX_SAFE_LINES">,
    headerName: string,
    lineCount: number,
    hasSpill: boolean,
    hasSvg = false
  ): string {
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
  static ensureHeaderLine(
    mgr: Pick<BlockPurgeManagerTarget, "spill">,
    headerName: string,
    codeText: string,
    isDelete = false
  ): string {
    return BlockAckHelper.ensureHeaderLine(headerName, codeText, mgr.spill, isDelete);
  }

  /** Indique si la première ligne est une balise DELETE_FILE. */
  static isDeleteHeader(
    mgr: { spill: CodeBlockManagerOptions["spillDetector"] },
    rawCode: string
  ): boolean {
    const delRe = mgr.spill.DELETE_FILE_REGEX
      || /^(?:(?:#|\/\/)\s*)?=== DELETE_FILE:\s*(.+?)\s*===\s*$/;
    return Boolean(delRe.test(mgr.spill.findFirstNonEmptyLine(rawCode)));
  }

  /** Détecte le nom d'en-tête FILE ou SVG d'un bloc. */
  static detectHeaderName(
    mgr: Pick<BlockPurgeManagerTarget, "spill" | "svgPreview">,
    rawCode: string
  ): string | null {
    const match = mgr.spill.findFirstNonEmptyLine(rawCode)
      .match(mgr.spill.FILE_TAG_REGEX || /^$/);
    if (match && match[1]) return match[1];
    return mgr.svgPreview?.hasSvg(rawCode) ? "image.svg" : null;
  }

  /** Purge un bloc du DOM en mémorisant empreinte et budget. */
  static purgeDomOnly(
    mgr: BlockPurgeManagerTarget,
    item: TrackedBlockItem,
    customMessage = "Contenu copié et purgé",
    skip = false
  ): boolean {
    if (!item?.el || mgr.isItemPurged(item)) return false;
    const raw = item.isVirtualSegment
      ? (item.virtualRawCode || "")
      : mgr.spill.extractRawCode(item.el);
    if (!item.cachedCombinedCode) mgr.extractSingleItemCode(item);
    const sig = item.blockSig || mgr.computeBlockSignature(
      item.headerName,
      raw || item.cachedCombinedCode || ""
    );
    if (sig) {
      item.blockSig = sig;
      mgr.rememberPurgedForTurn(item.el, sig, customMessage);
    }
    const len = String(item.cachedCombinedCode || "").length;
    if (len > 0 && !skip) {
      mgr.tokenBudget?.recordPurgedBlock?.(
        `${item.headerName || "bloc"}|${len}`,
        len
      );
    }
    const purgeNode = !mgr.hasUnpurgedVirtualSiblings(item);
    return mgr.controlsUi.applyDomPurge(item, customMessage, purgeNode);
  }

  /** Purge tous les blocs suivis et compacte les anciens tours. */
  static purgeAll(mgr: BlockPurgeManagerTarget): void {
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
  static async copyAndPurgeTargets(
    mgr: BlockPurgeManagerTarget,
    targets: TrackedBlockItem[],
    isAutoCycle = false
  ): Promise<number> {
    return BlockAckHelper.copyAndPurgeTargets(targets, isAutoCycle, mgr);
  }

  /** Enregistre un segment suivi et insère son placeholder. */
  static registerTrackedSegment(
    mgr: BlockPurgeManagerTarget,
    pre: Element,
    seg: {
      headerName: string;
      isDeleteBlock?: boolean;
      content?: string;
      code?: string;
      isVirtualSegment?: boolean;
      isLastVirtualSegment?: boolean;
    },
    preExisting: boolean,
    insertAnchor = true
  ): void {
    const item = mgr.controlsUi.buildTrackedBlockItem(
      pre,
      seg.headerName,
      preExisting,
      mgr as never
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
    if (insertAnchor && pre.parentNode) {
      pre.parentNode.insertBefore(item.placeholderEl, pre);
      pre.classList.add("gmc-collapsed-code");
    }
    const prevMsg = item.blockSig
      ? mgr.getPurgedMessageForTurn(pre, item.blockSig)
      : null;
    if (prevMsg) mgr.purgeDomOnly(item, prevMsg, true);
  }
}

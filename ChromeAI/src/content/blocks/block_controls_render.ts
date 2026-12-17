// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { SvgSanitizerHelper } from "../svg/svg_sanitizer";
import type { BlockHeaderItemTarget, BlockHeaderSpillTarget } from "./block_header_helper";
import type { BlockHeaderUiHelper } from "./block_header_helper";

/** Élément de bloc suivi complet avec ses boutons et conteneurs. */
export interface TrackedBlockItem extends BlockHeaderItemTarget {
  el: Element;
  headerName: string;
  placeholderEl: HTMLDivElement;
  mainRow: HTMLDivElement;
  groupListEl: HTMLDivElement;
  labelEl: HTMLSpanElement;
  toggleBtn: HTMLButtonElement | null;
  verifyBtn: HTMLButtonElement | null;
  batchBtn: HTMLButtonElement | null;
  downloadBtn: HTMLButtonElement | null;
  placeholderPurgeBtn?: HTMLButtonElement | null;
  testFileBtn?: HTMLButtonElement | null;
  purgeButtons: HTMLButtonElement[];
  spilledNodes: Element[];
  purged: boolean;
  preExisting: boolean;
  cardEl: HTMLDivElement;
  _groupPurgeBtn: HTMLButtonElement | null;
  _capturedPayload: string;
  awaitingWatcherAck?: boolean;
  hasSpill?: boolean;
  isDeleteBlock?: boolean;
  isVirtualSegment?: boolean;
  isLastVirtualSegment?: boolean;
  virtualRawCode?: string;
  blockSig?: string;
  cachedCombinedCode?: string;
  purgeMessage?: string;
  groupItems?: TrackedBlockItem[] | null;
  groupLeadRef?: TrackedBlockItem | null;
  secondaryCardEl?: Element | null;
  origParent?: Node | null;
  origNextSibling?: Node | null;
  spilledMerged?: boolean;
  isVerifyingSpill?: boolean;
}

/** Contrat minimal attendu de BlockControlsUiHelper par GmcBlockControlsRender. */
export interface BlockControlsUiTarget {
  MAX_SAFE_LINES: number;
  spill: BlockHeaderSpillTarget;
  headerUi: BlockHeaderUiHelper | null;
  svgPreview?: {
    hasSvg(code: string): boolean;
    bindHoverTarget?(targetEl: Element, getSourceText: () => string): void;
  } | null;
  createCardActionBtn(
    className: string,
    text: string,
    title: string,
    onClickFn: () => unknown,
    onPrepareFn?: (() => unknown) | null
  ): HTMLButtonElement;
  createDownloadBtn(
    item: TrackedBlockItem,
    getCodeFn: (it: TrackedBlockItem) => string
  ): HTMLButtonElement;
  createPurgeBtn(
    item: TrackedBlockItem,
    onPurgeFn: (it: TrackedBlockItem) => unknown,
    onPrepareFn?: ((it: TrackedBlockItem) => unknown) | null
  ): HTMLButtonElement;
  detectFileTypeBadge(headerName: string): string;
  formatCombinedLanguages(badges: string[]): string;
  reintegrateSpilledIntoPre(item: TrackedBlockItem, combinedCode: string): void;
  isSvgCapableBadge(badge: string): boolean;
}

/** Contrat minimal attendu de CodeBlockManager pour le rendu de cartes. */
export interface BlockRenderManagerTarget {
  onRunFileTest?: ((filePath: string) => void) | null;
  toggleBlockDisplay(item: TrackedBlockItem): void;
  verifyWithAi(item: TrackedBlockItem): unknown;
  extractCombinedCode(item: TrackedBlockItem): string;
  extractSingleItemCode(item: TrackedBlockItem): string;
  copyAndPurgeSingle(item: TrackedBlockItem): unknown;
  copyAndPurgeFrom(item: TrackedBlockItem): unknown;
  captureTargetSnapshot?(item: TrackedBlockItem): string;
  getUnpurgedBlocksFrom?(item: TrackedBlockItem): TrackedBlockItem[];
  isItemPurged(item: TrackedBlockItem): boolean;
  formatLabel(
    headerName: string,
    lineCount: number,
    hasSpill: boolean,
    hasSvg?: boolean
  ): string;
}

/** Construction des placeholders et synchronisation visuelle des blocs. */
export class GmcBlockControlsRender {
  /** Instancie l'objet de suivi d'un <pre> et sa carte placeholder. */
  static buildTrackedBlockItem(
    ui: BlockControlsUiTarget,
    pre: Element,
    headerName: string,
    preExisting: boolean,
    mgr: BlockRenderManagerTarget
  ): TrackedBlockItem {
    const placeholderEl = document.createElement("div");
    placeholderEl.className = "gmc-placeholder";
    const mainRow = document.createElement("div");
    mainRow.className = "gmc-placeholder-main";
    const labelEl = document.createElement("span");
    const actionsEl = document.createElement("div");
    actionsEl.className = "gmc-placeholder-actions";
    const groupListEl = document.createElement("div");
    groupListEl.className = "gmc-group-list";
    groupListEl.style.display = "none";
    const item: TrackedBlockItem = {
      el: pre,
      headerName,
      placeholderEl,
      mainRow,
      groupListEl,
      labelEl,
      toggleBtn: null,
      verifyBtn: null,
      batchBtn: null,
      downloadBtn: null,
      purgeButtons: [],
      spilledNodes: [],
      purged: false,
      preExisting,
      cardEl: placeholderEl,
      _groupPurgeBtn: null,
      _capturedPayload: "",
    };
    GmcBlockControlsRender.populateItemButtons(
      ui,
      item,
      actionsEl,
      headerName,
      mgr
    );
    mainRow.append(labelEl, actionsEl);
    placeholderEl.append(mainRow, groupListEl);
    return item;
  }
  /** Attache les boutons d'action sur un item de suivi nouvellement créé. */
  static populateItemButtons(
    ui: BlockControlsUiTarget,
    item: TrackedBlockItem,
    actionsEl: HTMLElement,
    headerName: string,
    mgr: BlockRenderManagerTarget
  ): void {
    item.toggleBtn = ui.createCardActionBtn(
      "gmc-toggle-btn",
      "Afficher",
      "Afficher ou masquer le code",
      () => mgr.toggleBlockDisplay(item)
    );
    item.verifyBtn = ui.createCardActionBtn(
      "gmc-verify-btn",
      "",
      "Vérifier ce bloc avec l'IA",
      () => mgr.verifyWithAi(item)
    );
    const verifySvg = SvgSanitizerHelper.buildIconSvg("verify");
    item.verifyBtn.appendChild?.(verifySvg);
    item.downloadBtn = ui.createDownloadBtn(
      item,
      (it) => mgr.extractCombinedCode(it)
    );
    item.placeholderPurgeBtn = ui.createPurgeBtn(
      item,
      (it) => mgr.copyAndPurgeSingle(it),
      (it) => mgr.captureTargetSnapshot?.(it)
    );
    item.batchBtn = ui.createCardActionBtn(
      "gmc-batch-purge-btn gmc-header-batch-btn",
      "📋 Copier & purger",
      "Copier et purger ce bloc et les suivants",
      () => mgr.copyAndPurgeFrom(item)
    );
    actionsEl.append(
      item.toggleBtn,
      item.downloadBtn,
      item.verifyBtn,
      item.placeholderPurgeBtn
    );
    const isTestRe = /(?:\.test\.(?:js|mjs|cjs|ts)|(?:^|\/)test_[^/]+\.py)$/i;
    if (typeof mgr?.onRunFileTest === "function" && isTestRe.test(headerName)) {
      item.testFileBtn = ui.createCardActionBtn(
        "gmc-test-file-btn",
        "🧪 Tester ce fichier",
        "Exécuter ce fichier de test",
        () => mgr.onRunFileTest!(headerName)
      );
      actionsEl.appendChild(item.testFileBtn);
    }
  }

  /** Synchronise le libellé de langages et le bouton de lot de l'en-tête. */
  static syncHeaderAndBatchButton(
    ui: BlockControlsUiTarget,
    item: TrackedBlockItem,
    members: TrackedBlockItem[],
    mgr: BlockRenderManagerTarget
  ): void {
    const rem = typeof mgr.getUnpurgedBlocksFrom === "function"
      ? mgr.getUnpurgedBlocksFrom(item)
      : members.filter((m) => !mgr.isItemPurged(m));
    const wrapper = ui.spill.findCodeBlockWrapper(item.el);
    if (wrapper && ui.headerUi) {
      const langs = ui.formatCombinedLanguages(
        members.map((m) => ui.detectFileTypeBadge(m.headerName))
      );
      ui.headerUi.updateHeaderLanguageLabel(wrapper, langs);
    }
    if (item.batchBtn?.style && !item.awaitingWatcherAck) {
      item.batchBtn.style.display = rem.length === 0 ? "none" : "inline-flex";
      if (rem.length > 0) {
        const plural = rem.length > 1 ? "s" : "";
        item.batchBtn.textContent = mgr.isItemPurged(item)
          ? `📋 Copier le reste & purger (${rem.length} bloc${plural})`
          : rem.length > 1
            ? `📋 Copier à partir d'ici & purger (${rem.length} blocs)`
            : "📋 Copier & purger";
      }
    }
  }

  /** Synchronise le contenu et les alertes d'un bloc individuel actif. */
  static syncSingleBlockContent(
    ui: BlockControlsUiTarget,
    item: TrackedBlockItem,
    mgr: BlockRenderManagerTarget
  ): void {
    const code = mgr.extractSingleItemCode(item);
    const lineCount = code ? code.split("\n").length : 0;
    const hasSpill = Boolean(item.spilledNodes?.length > 0);
    ui.reintegrateSpilledIntoPre(item, code);
    const badge = ui.detectFileTypeBadge(item.headerName);
    const hasSvg = ui.isSvgCapableBadge(badge)
      && Boolean(ui.svgPreview?.hasSvg(code));
    item.hasSpill = hasSpill;
    if (item.downloadBtn?.style) {
      item.downloadBtn.style.display = hasSvg ? "inline-flex" : "none";
    }
    if (hasSvg && ui.svgPreview?.bindHoverTarget) {
      /** Extrait le texte complet du bloc pour l'aperçu SVG. */
      const getText = () => mgr.extractCombinedCode(item);
      ui.svgPreview.bindHoverTarget(item.placeholderEl, getText);
      ui.svgPreview.bindHoverTarget(item.el, getText);
    }
    item.placeholderEl.classList?.toggle("gmc-spilled", hasSpill);
    const oversized = !hasSpill && lineCount > ui.MAX_SAFE_LINES;
    item.placeholderEl.classList?.toggle("gmc-oversized", oversized);
    if (item.labelEl) {
      item.labelEl.textContent = mgr.formatLabel(
        item.headerName,
        lineCount,
        hasSpill,
        hasSvg
      );
    }
  }
}

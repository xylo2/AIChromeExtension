// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { SvgSanitizerHelper } from "../svg/svg_sanitizer";
import type {
  BlockControlsUiTarget,
  BlockRenderManagerTarget,
  TrackedBlockItem,
} from "./block_controls_render";
import { GmcBlockControlsRender } from "./block_controls_render";
import type { BlockHeaderSpillTarget } from "./block_header_helper";
import { BlockHeaderUiHelper } from "./block_header_helper";

/** Contrat minimal de CodeBlockManager avec ses assistants de groupe. */
export interface BlockControlsManagerTarget extends BlockRenderManagerTarget {
  grouper?: {
    reintegrateSpilledIntoPre?: (
      item: TrackedBlockItem,
      combinedCode: string
    ) => void;
    applyDomPurge?: (
      item: TrackedBlockItem,
      customMessage: string,
      purgeDomNode?: boolean
    ) => boolean;
    hideNativeFooterCaution?: (
      spill: unknown,
      wrapper: Element | null,
      pre?: Element | null
    ) => void;
    renderGroupMembersList?: (
      item: TrackedBlockItem,
      members: TrackedBlockItem[],
      mgr: BlockControlsManagerTarget,
      controlsUi: BlockControlsUiHelper
    ) => void;
  } | null;
}

/**
 * Création des placeholders, boutons d'action et synchronisation visuelle.
 */
export class BlockControlsUiHelper implements BlockControlsUiTarget {
  readonly spill: BlockHeaderSpillTarget;
  readonly svgPreview: (BlockControlsUiTarget["svgPreview"] & {
    downloadSvg?: (rawText: string, headerName?: string) => boolean;
  }) | null;
  readonly headerUi: BlockHeaderUiHelper;
  readonly MAX_SAFE_LINES = 75;

  constructor(
    spillDetector: BlockHeaderSpillTarget,
    svgPreview: BlockControlsUiHelper["svgPreview"] = null
  ) {
    this.spill = spillDetector;
    this.svgPreview = svgPreview;
    this.headerUi = new BlockHeaderUiHelper();
  }

  /** Vérifie si le badge correspond à un format affichable en SVG. */
  isSvgCapableBadge(badge: string): boolean {
    return ["SVG", "HTML", "XML"].includes(String(badge || "").toUpperCase());
  }

  /** Déduit le badge d'extension en majuscules depuis l'en-tête FILE. */
  detectFileTypeBadge(headerName: string): string {
    return this.headerUi.detectFileTypeBadge(headerName);
  }

  /** Formate la liste des types de fichiers affichés. */
  formatCombinedLanguages(badges: string[]): string {
    return this.headerUi.formatCombinedLanguages(badges);
  }

  /** Crée un bouton d'action standardisé avec capture au pointeur. */
  createCardActionBtn(
    className: string,
    text: string,
    title: string,
    onClickFn: () => unknown,
    onPrepareFn: (() => unknown) | null = null
  ): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = text;
    btn.title = title;
    if (typeof onPrepareFn === "function") {
      /** Capture l'instantané du bloc avant le clic. */
      const prep = (e: Event) => {
        e?.stopPropagation?.();
        onPrepareFn();
      };
      btn.addEventListener("pointerdown", prep);
      btn.addEventListener("mousedown", prep);
    }
    btn.addEventListener("click", (e) => {
      e?.stopPropagation?.();
      if (btn.disabled) return;
      return onClickFn();
    });
    return btn;
  }

  /** Rapatrie le code débordé dans le <pre>. */
  reintegrateSpilledIntoPre(
    item: TrackedBlockItem,
    combinedCode: string
  ): void {
    const mgr = item?._mgrRef as BlockControlsManagerTarget | null | undefined;
    if (mgr?.grouper?.reintegrateSpilledIntoPre) {
      mgr.grouper.reintegrateSpilledIntoPre(item, combinedCode);
      return;
    }
    const hasNodes = Array.isArray(item?.spilledNodes)
      && item.spilledNodes.length > 0;
    if (!item?.el || !hasNodes) return;
    item.spilledNodes.forEach((n) => n.classList?.add("gmc-spilled-hidden"));
  }
  /** Applique la purge DOM sur un bloc suivi. */
  applyDomPurge(
    item: TrackedBlockItem,
    customMessage: string,
    purgeDomNode = true
  ): boolean {
    const mgr = item?._mgrRef as BlockControlsManagerTarget | null | undefined;
    if (mgr?.grouper?.applyDomPurge) {
      return mgr.grouper.applyDomPurge(item, customMessage, purgeDomNode);
    }
    item.purged = true;
    item.purgeMessage = customMessage;
    item._capturedPayload = "";
    if (purgeDomNode) {
      const codeNode = item.el.tagName === "CODE"
        ? item.el
        : item.el.querySelector("code") || item.el;
      codeNode.textContent = item.headerName
        ? `${item.headerName} — ${customMessage}`
        : customMessage;
      item.el.setAttribute("data-gmc-purged", "true");
      item.el.classList.add("gmc-purged-code", "gmc-collapsed-code");
    }
    (item.spilledNodes || []).forEach((n) => n.remove());
    item.spilledNodes = [];
    if (item.labelEl) {
      const hdr = item.headerName || "Bloc";
      item.labelEl.textContent = `✅ ${hdr} — ${customMessage}`;
    }
    (item.purgeButtons || []).forEach((btn) => {
      btn.disabled = true;
      btn.classList.add("gmc-purged-btn");
    });
    if (item.batchBtn?.style) {
      item.batchBtn.disabled = true;
      item.batchBtn.style.display = "none";
    }
    return true;
  }

  /** Crée un bouton de téléchargement .svg. */
  createDownloadBtn(
    item: TrackedBlockItem,
    getCodeFn: (it: TrackedBlockItem) => string
  ): HTMLButtonElement {
    const btn = this.createCardActionBtn(
      "gmc-verify-btn gmc-svg-download-btn",
      "",
      "Télécharger l'image SVG (.svg)",
      () => {
        if (this.svgPreview?.downloadSvg?.(getCodeFn(item), item.headerName)) {
          btn.textContent = "";
          btn.appendChild?.(SvgSanitizerHelper.buildIconSvg("done"));
          btn.classList.add("gmc-verified-btn");
          setTimeout(() => {
            btn.textContent = "";
            btn.appendChild?.(SvgSanitizerHelper.buildIconSvg("download"));
            btn.classList.remove("gmc-verified-btn");
          }, 1400);
        }
      }
    );
    btn.style.display = "none";
    btn.appendChild?.(SvgSanitizerHelper.buildIconSvg("download"));
    return btn;
  }

  /** Crée un bouton d'action "Copier & purger". */
  createPurgeBtn(
    item: TrackedBlockItem,
    onPurgeFn: (it: TrackedBlockItem) => unknown,
    onPrepareFn: ((it: TrackedBlockItem) => unknown) | null = null
  ): HTMLButtonElement {
    const btn = this.createCardActionBtn(
      "gmc-purge-btn",
      "",
      "Copier ce bloc dans watch_clipboard et le purger du DOM",
      () => onPurgeFn(item),
      onPrepareFn ? () => onPrepareFn(item) : null
    );
    btn.appendChild?.(SvgSanitizerHelper.buildIconSvg("copy"));
    if (!Array.isArray(item.purgeButtons)) item.purgeButtons = [];
    item.purgeButtons.push(btn);
    return btn;
  }

  /** Instancie l'objet de suivi d'un <pre> et sa carte placeholder. */
  buildTrackedBlockItem(
    pre: Element,
    headerName: string,
    preExisting: boolean,
    mgr: BlockRenderManagerTarget
  ): TrackedBlockItem {
    return GmcBlockControlsRender.buildTrackedBlockItem(
      this,
      pre,
      headerName,
      preExisting,
      mgr
    );
  }

  /** Délègue l'attachement des boutons d'en-tête à BlockHeaderUiHelper. */
  attachHeaderControls(pre: Element, item: TrackedBlockItem): void {
    this.headerUi.attachHeaderControls(this.spill, pre, item);
  }

  /** Synchronise le libellé, le style d'alerte et la visibilité. */
  syncItemVisuals(
    item: TrackedBlockItem,
    mgr: BlockControlsManagerTarget
  ): void {
    mgr?.grouper?.hideNativeFooterCaution?.(this.spill, null, item.el);
    if (item.isSecondaryInGroup) {
      if (item.placeholderEl?.style) item.placeholderEl.style.display = "none";
      return;
    }
    if (item.placeholderEl?.style) item.placeholderEl.style.display = "flex";
    const hasGroup = Array.isArray(item.groupItems) && item.groupItems.length > 1;
    const members = hasGroup ? item.groupItems! : [item];
    GmcBlockControlsRender.syncHeaderAndBatchButton(this, item, members, mgr);
    const isMulti = members.length > 1;
    item.placeholderEl.classList?.toggle("gmc-group-card", isMulti);
    if (item.mainRow?.style) {
      item.mainRow.style.display = isMulti ? "none" : "flex";
    }
    if (item.groupListEl?.style) {
      item.groupListEl.style.display = isMulti ? "flex" : "none";
    }
    if (isMulti) {
      mgr.grouper?.renderGroupMembersList?.(item, members, mgr, this);
      return;
    }
    if (!mgr.isItemPurged(item) && !item.awaitingWatcherAck) {
      GmcBlockControlsRender.syncSingleBlockContent(this, item, mgr);
    }
  }
}

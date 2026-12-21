// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { SpillDetector } from "./parser/spill_detector";
import { SvgPreviewManager } from "./svg/svg_preview";
import { SvgSanitizerHelper } from "./svg/svg_sanitizer";

/** Assistant dédié à l'aperçu et au téléchargement des blocs SVG. */
export class AssistantSvgHelper {
  private readonly preview: SvgPreviewManager;

  constructor(spill: SpillDetector) {
    this.preview = new SvgPreviewManager(spill);
  }

  /** Indique si le contenu contient un bloc SVG exploitable. */
  hasSvg(code: string): boolean {
    return this.preview.hasSvg(code);
  }

  /** Masque l'infobulle flottante d'aperçu SVG. */
  hide(): void {
    this.preview.hide();
  }

  /** Détecte et arme les blocs SVG autonomes dans la page. */
  scanStandaloneBlocks(): void {
    this.preview.scanStandaloneBlocks();
  }

  /** Crée le bouton de téléchargement .svg et lie l'aperçu au survol. */
  attachSvgControls(
    row: HTMLElement,
    pre: HTMLPreElement,
    actions: HTMLElement,
    code: string,
    header: string
  ): void {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-assistant-btn gmc-svg-download-btn";
    btn.title = "Télécharger l'image SVG (.svg)";
    btn.appendChild(SvgSanitizerHelper.buildIconSvg("download"));
    btn.addEventListener("click", (e) => {
      e?.stopPropagation?.();
      if (this.preview.downloadSvg(code, header)) {
        btn.textContent = "";
        btn.appendChild(SvgSanitizerHelper.buildIconSvg("done"));
        setTimeout(() => {
          btn.textContent = "";
          btn.appendChild(SvgSanitizerHelper.buildIconSvg("download"));
        }, 1400);
      }
    });
    actions.appendChild(btn);
    this.preview.bindHoverTarget(row, () => code);
    this.preview.bindHoverTarget(pre, () => code);
  }
}

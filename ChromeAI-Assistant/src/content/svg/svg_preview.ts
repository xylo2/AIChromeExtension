// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { SpillCollectResult } from "../parser/spill_detector";
import { SvgSanitizerHelper } from "./svg_sanitizer";

/** Contrat minimal attendu du détecteur de débordement pour les blocs SVG. */
export interface SvgSpillTarget {
  findCodeBlockWrapper(el: Element | null): Element | null;
  extractRawCode(el: Element): string;
  collect(el: Element | null): SpillCollectResult;
}

/**
 * Aperçu visuel flottant et téléchargement des blocs SVG.
 */
export class SvgPreviewManager {
  readonly spill: SvgSpillTarget;
  readonly sanitizer: SvgSanitizerHelper;
  tooltipEl: HTMLDivElement | null = null;
  activeTarget: Element | null = null;

  constructor(spillDetector: SvgSpillTarget) {
    this.spill = spillDetector;
    this.sanitizer = new SvgSanitizerHelper();
  }

  /** Construit une icône SVG vectorielle standardisée sans innerHTML. */
  createIconSvg(kind: "done" | "download"): Element {
    return SvgSanitizerHelper.buildIconSvg(kind);
  }

  /** Crée ou retourne l'infobulle flottante dédiée à l'aperçu SVG. */
  ensureTooltip(): HTMLDivElement {
    if (this.tooltipEl && this.tooltipEl.isConnected) return this.tooltipEl;
    const tip = document.createElement("div");
    tip.className = "gmc-svg-preview-tooltip";
    tip.style.display = "none";
    document.body.appendChild(tip);
    this.tooltipEl = tip;
    return tip;
  }

  /** Délègue l'assainissement d'un balisage SVG brut. */
  sanitizeSvgMarkup(rawSvg: string): string {
    return this.sanitizer.sanitizeSvgMarkup(rawSvg);
  }

  /** Extrait le balisage SVG assaini depuis un texte source. */
  extractSvgMarkup(rawText: string): string {
    return this.sanitizer.extractSvgMarkup(rawText);
  }

  /** Indique si le texte contient une balise SVG exploitable. */
  hasSvg(rawText: string): boolean {
    return Boolean(this.extractSvgMarkup(rawText));
  }

  /** Télécharge le contenu SVG au format .svg. */
  downloadSvg(rawText: string, headerName = "image.svg"): boolean {
    return this.sanitizer.downloadSvg(rawText, headerName);
  }
  /** Supprime les balises actives, attributs on* et liens externes. */
  stripUnsafeSvgAttributes(rootSvg: Element): void {
    const badTags = "script, foreignObject, embed, object, iframe, use, set";
    rootSvg.querySelectorAll?.(badTags).forEach((n) => n.remove());
    const nodes = [
      rootSvg,
      ...Array.from(rootSvg.querySelectorAll?.("*") || []),
    ];
    for (const el of nodes) {
      for (const attr of Array.from(el.attributes || [])) {
        const nameLow = String(attr.name || "").toLowerCase();
        const valTrim = String(attr.value || "").trim();
        const isExtHref = (nameLow === "href" || nameLow === "xlink:href")
          && !valTrim.startsWith("#");
        const isAnimHref = nameLow === "attributename"
          && /^(?:xlink:)?href$/i.test(valTrim);
        if (nameLow.startsWith("on") || isExtHref || isAnimHref) {
          el.removeAttribute(attr.name);
        }
      }
    }
  }

  /** Construit le conteneur d'aperçu DOM sécurisé. */
  buildSvgPreviewNode(svgMarkup: string): HTMLDivElement {
    const stage = document.createElement("div");
    stage.className = "gmc-svg-preview-stage";
    if (typeof DOMParser !== "undefined") {
      try {
        const doc = new DOMParser().parseFromString(svgMarkup, "image/svg+xml");
        const parsedSvg = doc.documentElement as Element & { style?: CSSStyleDeclaration };
        const validSvg = parsedSvg
          && parsedSvg.nodeName.toLowerCase() === "svg"
          && !doc.querySelector("parsererror");
        if (validSvg) {
          this.stripUnsafeSvgAttributes(parsedSvg);
          parsedSvg.setAttribute("width", "240");
          parsedSvg.removeAttribute("height");
          parsedSvg.classList.add("gmc-svg-preview-svg");
          if (parsedSvg.style) {
            parsedSvg.style.width = "240px";
            parsedSvg.style.height = "auto";
            parsedSvg.style.maxHeight = "240px";
          }
          stage.appendChild(document.importNode(parsedSvg, true));
          return stage;
        }
      } catch {}
    }
    const img = document.createElement("img");
    img.className = "gmc-svg-preview-img";
    img.alt = "Aperçu SVG";
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
    stage.appendChild(img);
    return stage;
  }

  /** Positionne l'infobulle d'aperçu près du curseur. */
  positionTooltip(event?: { clientX?: number; clientY?: number }): void {
    if (!this.tooltipEl || this.tooltipEl.style.display === "none") return;
    const margin = 14;
    const rect = this.tooltipEl.getBoundingClientRect();
    const w = rect.width || 240;
    const h = rect.height || 200;
    let left = (event?.clientX ?? 20) + margin;
    let top = (event?.clientY ?? 20) + margin;
    if (left + w > window.innerWidth - 10) {
      left = Math.max(10, (event?.clientX ?? 20) - w - margin);
    }
    if (top + h > window.innerHeight - 10) {
      top = Math.max(10, (event?.clientY ?? 20) - h - margin);
    }
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
  }
  /** Affiche l'aperçu SVG au survol de l'élément cible. */
  show(
    targetEl: Element,
    getSourceText: () => string,
    event?: { clientX?: number; clientY?: number }
  ): void {
    const svgMarkup = this.extractSvgMarkup(getSourceText());
    if (!svgMarkup) return this.hide();
    const tip = this.ensureTooltip();
    this.activeTarget = targetEl;
    tip.textContent = "";
    const header = document.createElement("div");
    header.className = "gmc-svg-preview-header";
    header.textContent = "🖼️ Aperçu SVG";
    tip.append(header, this.buildSvgPreviewNode(svgMarkup));
    tip.style.display = "flex";
    this.positionTooltip(event);
  }

  /** Masque l'infobulle d'aperçu flottante. */
  hide(): void {
    this.activeTarget = null;
    if (this.tooltipEl) this.tooltipEl.style.display = "none";
  }

  /** Attache les écouteurs de survol souris sur un bloc SVG. */
  bindHoverTarget(targetEl: Element | null, getSourceText: () => string): void {
    if (!targetEl || targetEl.getAttribute("data-gmc-svg-bound") === "true") {
      return;
    }
    targetEl.setAttribute("data-gmc-svg-bound", "true");
    targetEl.addEventListener("mouseenter", (e) => {
      this.show(targetEl, getSourceText, e as MouseEvent);
    });
    targetEl.addEventListener("mousemove", (e) => {
      if (this.activeTarget === targetEl) this.positionTooltip(e as MouseEvent);
    });
    targetEl.addEventListener("mouseleave", () => {
      if (this.activeTarget === targetEl) this.hide();
    });
  }

  /** Ajoute un bouton de téléchargement .svg dans l'en-tête d'un <pre>. */
  attachStandaloneDownloadButton(
    pre: Element,
    getSourceText: () => string
  ): void {
    const wrapper = this.spill.findCodeBlockWrapper(pre) || pre;
    if (
      pre.getAttribute("data-gmc-svg-dl") === "true"
      || wrapper.querySelector?.(".gmc-svg-standalone-dl")
    ) {
      return;
    }
    pre.setAttribute("data-gmc-svg-dl", "true");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-verify-btn gmc-svg-download-btn gmc-svg-standalone-dl";
    btn.title = "Télécharger l'image SVG (.svg)";
    btn.appendChild?.(this.createIconSvg("download"));
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (this.downloadSvg(getSourceText(), "image.svg")) {
        btn.textContent = "";
        btn.appendChild?.(this.createIconSvg("done"));
        btn.classList.add("gmc-verified-btn");
        setTimeout(() => {
          btn.textContent = "";
          btn.appendChild?.(this.createIconSvg("download"));
          btn.classList.remove("gmc-verified-btn");
        }, 1400);
      }
    });
    const nativeCopy = Array.from(wrapper.querySelectorAll?.("button") || []).find(
      (b) => {
        if (String(b.className || "").includes("gmc-")) return false;
        const meta = [
          b.getAttribute("aria-label") || "",
          b.getAttribute("title") || "",
          b.textContent || "",
        ].join(" ");
        return /copier|copy/i.test(meta);
      }
    );
    if (nativeCopy?.parentElement) {
      nativeCopy.parentElement.insertBefore(btn, nativeCopy.nextSibling);
    } else if (pre.parentNode) {
      const bar = document.createElement("div");
      bar.className = "gmc-placeholder";
      bar.appendChild(btn);
      pre.parentNode.insertBefore(bar, pre);
    }
  }

  /** Extrait le code complet d'un <pre> SVG avec les nœuds débordés. */
  extractFullPreText(pre: Element): string {
    const raw = this.spill.extractRawCode(pre);
    const sp = this.spill.collect(pre);
    return [sp.beforeText, raw, sp.afterText].filter(Boolean).join("\n");
  }

  /** Détecte les blocs <pre> SVG sans balise FILE et lie l'aperçu. */
  scanStandaloneBlocks(): void {
    for (const pre of Array.from(document.querySelectorAll("pre"))) {
      const skip = pre.getAttribute("data-gmc-processed") === "true"
        || pre.getAttribute("data-gmc-svg-bound") === "true"
        || pre.classList?.contains("gmc-assistant-collapsed");
      if (skip) continue;
      if (!this.hasSvg(this.extractFullPreText(pre))) continue;
      /** Extrait le contenu SVG complet de ce bloc <pre>. */
      const getText = () => this.extractFullPreText(pre);
      this.attachStandaloneDownloadButton(pre, getText);
      this.bindHoverTarget(pre, getText);
      const wrapper = this.spill.findCodeBlockWrapper(pre);
      if (wrapper && wrapper !== pre) this.bindHoverTarget(wrapper, getText);
    }
  }
}

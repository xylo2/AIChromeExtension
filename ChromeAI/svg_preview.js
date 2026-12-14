// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Aperçu visuel flottant et téléchargement des blocs SVG.
 */
class SvgPreviewManager {
  /** Initialise le détecteur de débordement et l'assainisseur SVG. */
  constructor(spillDetector) {
    this.spill = spillDetector;
    this.sanitizer = window.GmcSvgSanitizerHelper
      ? new window.GmcSvgSanitizerHelper()
      : null;
    this.tooltipEl = null;
    this.activeTarget = null;
  }

  /** Construit une icône SVG vectorielle standardisée sans innerHTML. */
  createIconSvg(kind) {
    const ns = ["http://www", "w3", "org/2000/svg"].join(".");
    /** Crée un élément dans l'espace de noms SVG. */
    const mk = (t) => (
      typeof document.createElementNS === "function"
        ? document.createElementNS(ns, t)
        : document.createElement(t)
    );
    const svg = mk("svg");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", kind === "done" ? "2.2" : "2");
    if (kind === "done") {
      const poly = mk("polyline");
      poly.setAttribute("points", "20 6 9 17 4 12");
      svg.appendChild(poly);
    } else {
      const p = mk("path");
      p.setAttribute("d", "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4");
      const poly = mk("polyline");
      poly.setAttribute("points", "7 10 12 15 17 10");
      const ln = mk("line");
      ln.setAttribute("x1", "12");
      ln.setAttribute("y1", "15");
      ln.setAttribute("x2", "12");
      ln.setAttribute("y2", "3");
      svg.append(p, poly, ln);
    }
    return svg;
  }

  /** Crée ou retourne l'infobulle flottante dédiée à l'aperçu SVG. */
  ensureTooltip() {
    if (this.tooltipEl && this.tooltipEl.isConnected) return this.tooltipEl;
    const tip = document.createElement("div");
    tip.className = "gmc-svg-preview-tooltip";
    tip.style.display = "none";
    document.body.appendChild(tip);
    this.tooltipEl = tip;
    return tip;
  }

  /** Délègue l'assainissement d'un balisage SVG brut. */
  sanitizeSvgMarkup(rawSvg) {
    return this.sanitizer ? this.sanitizer.sanitizeSvgMarkup(rawSvg) : "";
  }

  /** Extrait le balisage SVG assaini depuis un texte source. */
  extractSvgMarkup(rawText) {
    return this.sanitizer ? this.sanitizer.extractSvgMarkup(rawText) : "";
  }

  /** Indique si le texte contient une balise SVG exploitable. */
  hasSvg(rawText) {
    return Boolean(this.extractSvgMarkup(rawText));
  }

  /** Télécharge le contenu SVG au format .svg. */
  downloadSvg(rawText, headerName = "image.svg") {
    return this.sanitizer
      ? this.sanitizer.downloadSvg(rawText, headerName)
      : false;
  }
  /** Supprime les balises actives, attributs on* et liens externes. */
  stripUnsafeSvgAttributes(rootSvg) {
    const badTags = "script, foreignObject, embed, object, iframe, use, set";
    rootSvg.querySelectorAll?.(badTags).forEach((n) => n.remove());
    const nodes = [
      rootSvg,
      ...Array.from(rootSvg.querySelectorAll?.("*") || [])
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
  buildSvgPreviewNode(svgMarkup) {
    const stage = document.createElement("div");
    stage.className = "gmc-svg-preview-stage";
    if (typeof DOMParser !== "undefined") {
      try {
        const doc = new DOMParser().parseFromString(svgMarkup, "image/svg+xml");
        const parsedSvg = doc.documentElement;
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
      } catch (_err) {}
    }
    const img = document.createElement("img");
    img.className = "gmc-svg-preview-img";
    img.alt = "Aperçu SVG";
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
    stage.appendChild(img);
    return stage;
  }

  /** Positionne l'infobulle d'aperçu près du curseur. */
  positionTooltip(event) {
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
  show(targetEl, getSourceText, event) {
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
  hide() {
    this.activeTarget = null;
    if (this.tooltipEl) this.tooltipEl.style.display = "none";
  }

  /** Attache les écouteurs de survol souris sur un bloc SVG. */
  bindHoverTarget(targetEl, getSourceText) {
    if (!targetEl || targetEl.getAttribute("data-gmc-svg-bound") === "true") {
      return;
    }
    targetEl.setAttribute("data-gmc-svg-bound", "true");
    targetEl.addEventListener("mouseenter", (e) => {
      this.show(targetEl, getSourceText, e);
    });
    targetEl.addEventListener("mousemove", (e) => {
      if (this.activeTarget === targetEl) this.positionTooltip(e);
    });
    targetEl.addEventListener("mouseleave", () => {
      if (this.activeTarget === targetEl) this.hide();
    });
  }

  /** Ajoute un bouton de téléchargement .svg dans l'en-tête d'un <pre>. */
  attachStandaloneDownloadButton(pre, getSourceText) {
    const wrapper = this.spill.findCodeBlockWrapper(pre) || pre;
    if (wrapper.querySelector?.(".gmc-svg-standalone-dl")) return;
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
          b.textContent || ""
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
  extractFullPreText(pre) {
    const raw = this.spill.extractRawCode(pre);
    const sp = this.spill.collect(pre);
    return [sp.beforeText, raw, sp.afterText].filter(Boolean).join("\n");
  }

  /** Détecte les blocs <pre> SVG sans balise FILE et lie l'aperçu. */
  scanStandaloneBlocks() {
    for (const pre of document.querySelectorAll("pre")) {
      if (pre.getAttribute("data-gmc-processed") === "true") continue;
      if (!this.hasSvg(this.extractFullPreText(pre))) continue;
      /** Extrait le contenu SVG complet de ce bloc <pre>. */
      const getText = () => this.extractFullPreText(pre);
      this.attachStandaloneDownloadButton(pre, getText);
      if (pre.getAttribute("data-gmc-svg-bound") === "true") continue;
      this.bindHoverTarget(pre, getText);
      const wrapper = this.spill.findCodeBlockWrapper(pre);
      if (wrapper && wrapper !== pre) this.bindHoverTarget(wrapper, getText);
    }
  }
}
window.GmcSvgPreviewManager = SvgPreviewManager;

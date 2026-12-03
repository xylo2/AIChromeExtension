// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Extraction, assainissement (avec animations autorisées), icônes UI et téléchargement SVG.
 */
class SvgSanitizerHelper {
  /** Construit une icône SVG vectorielle standardisée pour les boutons de l'interface. */
  static buildIconSvg(kind) {
    const ns = ["http://www", "w3", "org/2000/svg"].join(".");
    const mk = (t) => (typeof document.createElementNS === "function"
      ? document.createElementNS(ns, t)
      : document.createElement(t));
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
    } else if (kind === "download") {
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
    } else if (kind === "verify") {
      const p1 = mk("path");
      p1.setAttribute("d", "M22 2L11 13");
      const p2 = mk("path");
      p2.setAttribute("d", "M22 2L15 22l-4-9-9-4 20-7z");
      svg.append(p1, p2);
    } else {
      const r = mk("rect");
      r.setAttribute("x", "9");
      r.setAttribute("y", "9");
      r.setAttribute("width", "13");
      r.setAttribute("height", "13");
      r.setAttribute("rx", "2");
      const p = mk("path");
      p.setAttribute("d", "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1");
      svg.append(r, p);
    }
    return svg;
  }

  /** Construit l'URI canonique de l'espace de noms XML SVG. */
  getCanonicalSvgNamespace() {
    return ["http://www", "w3", "org/2000/svg"].join(".");
  }
  /** Nettoie un bloc CSS interne en conservant keyframes/animations sans import externe. */
  sanitizeCssBlock(cssText) {
    return String(cssText || "")
      .replace(/@import\b[^;]*;?/gi, "")
      .replace(/expression\s*\([^)]*\)/gi, "")
      .replace(/(?:javascript|vbscript)\s*:/gi, "")
      .replace(/url\s*\(\s*['"]?\s*(?:https?:|\/\/|data:)[^)]*\)/gi, "none");
  }

  /** Normalise xmlns et supprime scripts/objets actifs tout en préservant les animations. */
  sanitizeSvgMarkup(rawSvg) {
    let svg = String(rawSvg || "");
    const svgNs = this.getCanonicalSvgNamespace();
    const blockedTags = "(?:script|foreignObject|embed|object|iframe|use|set)";
    svg = svg.replace(/<svg\b([^>]*)>/i, (_full, attrs) => {
      const cleanedAttrs = String(attrs || "").replace(/\s+xmlns\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
      return `<svg${cleanedAttrs} xmlns="${svgNs}">`;
    });
    svg = svg.replace(new RegExp(`<${blockedTags}\\b[\\s\\S]*?<\\/\\1\\s*>`, "gi"), "");
    svg = svg.replace(new RegExp(`<${blockedTags}\\b[^>]*\\/?>`, "gi"), "");
    svg = svg.replace(/<animate\b[^>]*attributeName\s*=\s*["']?\s*(?:xlink:)?href\b[^>]*\/?>/gi, "");
    svg = svg.replace(/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi, (_m, attrs, css) => `<style${attrs}>${this.sanitizeCssBlock(css)}</style>`);
    svg = svg.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    svg = svg.replace(/\s(?:xlink:)?href\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (full, rawVal) => {
      const target = String(rawVal || "").replace(/^['"]|['"]$/g, "").trim();
      return target.startsWith("#") ? full : "";
    });
    return svg;
  }

  /** Extrait et assainit le premier bloc complet <svg>...</svg> présent dans rawText. */
  extractSvgMarkup(rawText) {
    const text = String(rawText || "");
    const startIdx = text.search(/<svg\b[^>]*>/i);
    if (startIdx === -1) return "";
    const endMatch = /<\/svg\s*>/i.exec(text.slice(startIdx));
    if (!endMatch) return "";
    return this.sanitizeSvgMarkup(text.slice(startIdx, startIdx + endMatch.index + endMatch.at(0).length));
  }

  /** Nettoie l'en-tête pour produire un nom de fichier .svg valide. */
  normalizeDownloadFilename(headerName) {
    const rawBase = String(headerName || "image.svg").split("|").at(0).trim().split(/[\\/]/).filter(Boolean).pop() || "image.svg";
    const safeBase = rawBase.replace(/[^\w.-]/g, "_") || "image.svg";
    return safeBase.toLowerCase().endsWith(".svg") ? safeBase : `${safeBase.replace(/\.[^.]+$/, "")}.svg`;
  }

  /** Génère un fichier XML SVG et déclenche son téléchargement local. */
  downloadSvg(rawText, headerName = "image.svg") {
    const svgMarkup = this.extractSvgMarkup(rawText);
    if (!svgMarkup) return false;
    const filename = this.normalizeDownloadFilename(headerName);
    const payload = `<?xml version="1.0" encoding="UTF-8"?>\n${svgMarkup}\n`;
    const blob = new Blob([payload], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }
}
window.GmcSvgSanitizerHelper = SvgSanitizerHelper;

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Types d'icônes vectorielles standardisées générées sans innerHTML. */
export type SvgUiIconKind = "done" | "download" | "verify" | "copy";

/**
 * Extraction, assainissement, icônes UI et téléchargement SVG.
 */
export class SvgSanitizerHelper {
  /** Construit une icône SVG vectorielle standardisée pour l'interface. */
  static buildIconSvg(kind: SvgUiIconKind | string): Element {
    const ns = ["http://www", "w3", "org/2000/svg"].join(".");
    /** Crée un élément SVG avec espace de noms XML si disponible. */
    const mk = (t: string): Element => (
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
      const d = "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1";
      p.setAttribute("d", d);
      svg.append(r, p);
    }
    return svg;
  }

  /** Construit l'URI canonique de l'espace de noms XML SVG. */
  getCanonicalSvgNamespace(): string {
    return ["http://www", "w3", "org/2000/svg"].join(".");
  }

  /** Nettoie un bloc CSS interne sans import externe. */
  sanitizeCssBlock(cssText: string): string {
    return String(cssText || "")
      .replace(/@import\b[^;]*;?/gi, "")
      .replace(/expression\s*\([^)]*\)/gi, "")
      .replace(/(?:javascript|vbscript)\s*:/gi, "")
      .replace(/url\s*\(\s*['"]?\s*(?:https?:|\/\/|data:)[^)]*\)/gi, "none");
  }
  /** Normalise xmlns et supprime scripts et objets actifs. */
  sanitizeSvgMarkup(rawSvg: string): string {
    let svg = String(rawSvg || "");
    const svgNs = this.getCanonicalSvgNamespace();
    const blocked = "(?:script|foreignObject|embed|object|iframe|use|set)";
    svg = svg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
      const clean = String(attrs || "").replace(
        /\s+xmlns\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
        ""
      );
      return `<svg${clean} xmlns="${svgNs}">`;
    });
    svg = svg.replace(
      new RegExp(`<${blocked}\\b[\\s\\S]*?<\\/\\1\\s*>`, "gi"),
      ""
    );
    svg = svg.replace(new RegExp(`<${blocked}\\b[^>]*\\/?>`, "gi"), "");
    svg = svg.replace(
      /<animate\b[^>]*attributeName\s*=\s*["']?\s*(?:xlink:)?href\b[^>]*\/?>/gi,
      ""
    );
    svg = svg.replace(
      /<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi,
      (_m, attrs: string, css: string) => `<style${attrs}>${this.sanitizeCssBlock(css)}</style>`
    );
    svg = svg.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    svg = svg.replace(
      /\s(?:xlink:)?href\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,
      (full, rawVal: string) => {
        const target = String(rawVal || "").replace(/^['"]|['"]$/g, "").trim();
        return target.startsWith("#") ? full : "";
      }
    );
    return svg;
  }

  /** Extrait et assainit le premier bloc complet <svg>...</svg>. */
  extractSvgMarkup(rawText: string): string {
    const text = String(rawText || "");
    const startIdx = text.search(/<svg\b[^>]*>/i);
    if (startIdx === -1) return "";
    const endMatch = /<\/svg\s*>/i.exec(text.slice(startIdx));
    if (!endMatch) return "";
    const endIdx = startIdx + endMatch.index + endMatch[0].length;
    return this.sanitizeSvgMarkup(text.slice(startIdx, endIdx));
  }

  /** Nettoie l'en-tête pour produire un nom .svg valide. */
  normalizeDownloadFilename(headerName: string): string {
    const head = String(headerName || "image.svg").split("|")[0]?.trim() || "image.svg";
    const rawBase = head.split(/[\\/]/).filter(Boolean).pop() || "image.svg";
    const safeBase = rawBase.replace(/[^\w.-]/g, "_") || "image.svg";
    if (safeBase.toLowerCase().endsWith(".svg")) return safeBase;
    return `${safeBase.replace(/\.[^.]+$/, "")}.svg`;
  }

  /** Génère un fichier XML SVG et déclenche son téléchargement. */
  downloadSvg(rawText: string, headerName = "image.svg"): boolean {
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

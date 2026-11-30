// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Détection et récupération du code ayant débordé avant ou après un bloc <pre>.
 */
class SpillDetector {
  /** Initialise les expressions régulières et le moteur heuristique associé. */
  constructor() {
    this.heuristics = window.GmcSpillTextHeuristics ? new window.GmcSpillTextHeuristics() : null;
    this.FILE_TAG_REGEX = /^(?:(?:#|\/\/)\s*)?=== FILE(?:_PART)?:\s*(.+?)\s*===\s*$/;
    this.END_FILE_REGEX = /^(?:(?:#|\/\/)\s*)?=== END_FILE ===\s*$/;
    this.COMMIT_TAG_REGEX = /^(?:(?:#|\/\/)\s*)?=== COMMIT_MESSAGE ===\s*$/;
    this.TRIPLE_BACKTICK = String.fromCharCode(96).repeat(3);
  }

  /** Uniformise les espaces insécables et les fins de ligne en LF. */
  normalizeText(raw) {
    return (raw || "").replace(/\u00a0/g, " ").replace(/\r\n?/g, "\n");
  }

  /** Extrait le texte brut normalisé de la balise <code> interne ou du <pre>. */
  extractRawCode(el) {
    const codeEl = el.tagName === "CODE" ? el : (el.querySelector("code") || el);
    return this.normalizeText(codeEl.textContent).trim();
  }

  /** Retourne la première ligne non vide du bloc. */
  findFirstNonEmptyLine(rawText) {
    if (this.heuristics) return this.heuristics.findFirstNonEmptyLine(rawText);
    return this.normalizeText(rawText).split("\n").map((l) => l.trim()).find(Boolean) || "";
  }

  /** Indique si le texte est ou contient une ligne frontière FILE / END_FILE. */
  isBoundaryTag(text) {
    const lines = this.normalizeText(text).split("\n").map((l) => l.trim()).filter(Boolean);
    return lines.some((ln) => this.heuristics ? this.heuristics.isBoundaryTag(ln) : /^===\s*(?:FILE|END_FILE|COMMIT_MESSAGE)/.test(ln));
  }

  /** Détecte les artefacts internes FollowUp à exclure du code. */
  isFollowUpArtifact(text) { return this.heuristics ? this.heuristics.isFollowUpArtifact(text) : false; }

  /** Identifie les textes d'interface Google AI ou noms de langages isolés. */
  isUiOrLangNoise(text) { return this.heuristics ? this.heuristics.isUiOrLangNoise(text) : false; }

  /** Évalue heuristiquement si un paragraphe contient du code débordé. */
  looksLikeSpilledCode(text) {
    const t = text.trim();
    if (!t.includes("\n") && /:\s*$/.test(t) && !/^(?:def|class|if|elif|else|for|while|try|except|finally|with|switch|case|default)\b/.test(t)) return false;
    if (!t.includes("\n") && /\b(?:voici|corrigé|lignes|chacun|bloc|blocs|fichier|dans|avec|pour|cette|ceci|cela|here|below|following)\b/i.test(t) && !/^(?:\/\/|#|\/\*|import|from|const|let|var|def|class|function)\b/.test(t)) return false;
    return this.heuristics ? this.heuristics.looksLikeSpilledCode(text) : false;
  }
  /** Remonte les ancêtres d'un <pre> jusqu'à son conteneur de carte de code unique. */
  findCodeBlockWrapper(el) {
    const explicit = el?.closest?.(".aiModeUiCodeBlock__Container, .BpxUDf, .md-code-block");
    if (explicit && explicit.querySelectorAll?.("pre").length === 1) return explicit;
    let curr = el;
    for (let depth = 0; depth < 3 && curr && curr.parentElement; depth++) {
      const parent = curr.parentElement;
      const hasProse = Array.from(parent.children).some((c) => c !== curr && (/^(P|UL|OL|H[1-6])$/.test(c.tagName) || (c.tagName === "DIV" && !c.querySelector("pre") && (c.textContent || "").trim().length > 25)));
      if (parent.querySelectorAll("pre").length > 1 || ["ARTICLE", "MAIN", "SECTION"].includes(parent.tagName) || hasProse) break;
      curr = parent;
    }
    return curr;
  }

  /** Convertit récursivement un nœud DOM en texte brut en préservant les sauts de ligne. */
  extractFormattedText(node) {
    if (!node) return "";
    if (node.nodeType === Node.TEXT_NODE) return this.normalizeText(node.textContent);
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    if (node.tagName === "BR") return "\n";
    let inner = "";
    for (const child of node.childNodes || []) inner += this.extractFormattedText(child);
    return /^(DIV|P|LI|PRE|BLOCKQUOTE|TR)$/.test(node.tagName) ? `${inner}\n` : inner;
  }

  /** Trouve le nœud frère précédent ou suivant le conteneur du bloc de code. */
  findEdgeSibling(el, direction) {
    const curr = this.findCodeBlockWrapper(el);
    const prop = direction === "prev" ? "previousSibling" : "nextSibling";
    return curr ? curr[prop] : null;
  }

  /** Parcourt les frères adjacents dans une direction pour récupérer le code débordé. */
  scanDirection(startNode, direction) {
    const nodes = [], chunks = [], ticks = this.TRIPLE_BACKTICK, prop = direction === "prev" ? "previousSibling" : "nextSibling";
    for (let sib = startNode; sib && nodes.length < 120; sib = sib[prop]) {
      if (sib.nodeType !== Node.ELEMENT_NODE || sib.classList?.contains("gmc-floating-bar")) continue;
      if (sib.classList?.contains("gmc-placeholder") || sib.querySelector?.(".gmc-placeholder")) break;
      const innerPre = sib.tagName === "PRE" ? sib : sib.querySelector?.("pre");
      if (innerPre) {
        if (innerPre.getAttribute("data-gmc-processed") === "true" || innerPre.getAttribute("data-gmc-purged") === "true") break;
        const preRaw = this.extractRawCode(innerPre), first = this.findFirstNonEmptyLine(preRaw);
        if (this.isBoundaryTag(first) || first.startsWith(ticks) || preRaw === ticks) break;
        nodes.push(sib); chunks.push(ticks + "\n" + preRaw + "\n" + ticks); continue;
      }
      if (["HR", "UL", "OL"].includes(sib.tagName) || /^H[1-6]$/.test(sib.tagName)) break;
      const rawFmt = this.extractFormattedText(sib), trimmed = rawFmt.trim();
      if (!trimmed) continue;
      if (this.isFollowUpArtifact(trimmed) || this.isBoundaryTag(trimmed) || trimmed.startsWith(ticks)) break;
      if (this.isUiOrLangNoise(trimmed)) { if (direction === "prev") break; continue; }
      if (!this.looksLikeSpilledCode(trimmed)) break;
      nodes.push(sib); chunks.push(rawFmt.replace(/\n+$/, ""));
    }
    if (direction === "prev") { nodes.reverse(); chunks.reverse(); }
    return { nodes, chunks };
  }

  /** Collecte et assemble les fragments débordés avant et après l'élément <pre>. */
  collect(el) {
    if (!el || el.getAttribute("data-gmc-purged") === "true") return { nodes: [], text: "", beforeText: "", afterText: "" };
    const before = this.scanDirection(this.findEdgeSibling(el, "prev"), "prev"), after = this.scanDirection(this.findEdgeSibling(el, "next"), "next");
    const text = [...before.chunks, ...after.chunks].join("\n").replace(/\n{3,}/g, "\n\n").trim();
    return { nodes: [...before.nodes, ...after.nodes], text, beforeText: before.chunks.join("\n").trim(), afterText: after.chunks.join("\n").trim() };
  }
}
window.GmcSpillDetector = SpillDetector;

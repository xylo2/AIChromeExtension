// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Détection et récupération du code ou Markdown ayant débordé avant ou après un <pre>.
 */
class SpillDetector {
  /** Initialise les expressions régulières et le moteur heuristique associé. */
  constructor() {
    this.heuristics = window.GmcSpillTextHeuristics ? new window.GmcSpillTextHeuristics() : null;
    this.FILE_TAG_REGEX = /^(?:(?:#|\/\/)\s*)?=== (?:FILE(?:_PART)?|DELETE_FILE):\s*(.+?)\s*===\s*$/;
    this.DELETE_FILE_REGEX = /^(?:(?:#|\/\/)\s*)?=== DELETE_FILE:\s*(.+?)\s*===\s*$/;
    this.END_FILE_REGEX = /^(?:(?:#|\/\/)\s*)?=== END_FILE ===\s*$/;
    this.COMMIT_TAG_REGEX = /^(?:(?:#|\/\/)\s*)?=== COMMIT_MESSAGE ===\s*$/;
    this.TRIPLE_BACKTICK = String.fromCharCode(96).repeat(3);
  }

  /** Uniformise les espaces insécables et les fins de ligne en LF. */
  normalizeText(raw) { return (raw || "").replace(/\u00a0/g, " ").replace(/\r\n?/g, "\n"); }

  /** Extrait le texte brut normalisé de la balise <code> interne ou du <pre>. */
  extractRawCode(el) {
    const codeEl = el.tagName === "CODE" ? el : (el.querySelector("code") || el);
    return this.normalizeText(codeEl.textContent).trim();
  }

  /** Retourne la première ligne non vide du bloc. */
  findFirstNonEmptyLine(rawText) {
    return this.heuristics ? this.heuristics.findFirstNonEmptyLine(rawText) : (this.normalizeText(rawText).split("\n").map((l) => l.trim()).find(Boolean) || "");
  }

  /** Indique si le texte est ou contient une ligne frontière FILE / DELETE_FILE / END_FILE. */
  isBoundaryTag(text) {
    const lines = this.normalizeText(text).split("\n").map((l) => l.trim()).filter(Boolean);
    return lines.some((ln) => this.heuristics ? this.heuristics.isBoundaryTag(ln) : /^===\s*(?:FILE|DELETE_FILE|END_FILE|COMMIT_MESSAGE)/.test(ln));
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
  /** Découpe un texte fusionnant plusieurs balises FILE / FILE_PART / DELETE_FILE en segments distincts. */
  splitMergedBlocks(rawText) {
    const lines = this.normalizeText(rawText).split("\n");
    const segments = [];
    let current = null;
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      const mTag = trimmed.match(this.FILE_TAG_REGEX);
      if (mTag) {
        if (current) segments.push({ ...current, code: current.lines.join("\n").trim() });
        current = { headerName: mTag.at(1).trim(), isDeleteBlock: this.DELETE_FILE_REGEX.test(trimmed), lines: [rawLine] };
        continue;
      }
      if (!current) continue;
      if (this.END_FILE_REGEX.test(trimmed)) {
        segments.push({ ...current, code: current.lines.join("\n").trim() });
        current = null;
        continue;
      }
      current.lines.push(rawLine);
    }
    if (current) segments.push({ ...current, code: current.lines.join("\n").trim() });
    return segments;
  }

  /** Remonte les ancêtres d'un <pre> jusqu'à son conteneur de carte de code unique (jusqu'à 6 niveaux). */
  findCodeBlockWrapper(el) {
    const explicit = el?.closest?.(".aiModeUiCodeBlock__Container, .BpxUDf, .md-code-block, .ds-markdown-code-block");
    if (explicit && explicit.querySelectorAll?.("pre").length === 1) return explicit;
    let curr = el;
    const turnSel = '.mZJni, .pWvJNd, [data-scope-id="turn"], [data-aim-turn], [data-turn-id], model-response, .ds-markdown, .ds-message';
    for (let depth = 0; depth < 6 && curr && curr.parentElement; depth++) {
      const parent = curr.parentElement;
      const isTurn = parent.matches?.(turnSel);
      const hasProse = Array.from(parent.children || []).some((c) => c !== curr && !c.classList?.contains?.("gmc-placeholder") && (/^(P|UL|OL|H[1-6]|BLOCKQUOTE)$/.test(c.tagName) || (c.tagName === "DIV" && !c.querySelector?.("pre") && !this.isUiOrLangNoise(c.textContent || "") && (c.textContent || "").trim().length > 25)));
      if (isTurn || parent.querySelectorAll?.("pre").length > 1 || ["ARTICLE", "MAIN", "SECTION"].includes(parent.tagName) || hasProse) break;
      curr = parent;
    }
    return curr;
  }

  /** Convertit un élément liste (UL/OL) en lignes Markdown indentées. */
  formatListToMarkdown(listNode, depth = 0) {
    const isOrdered = listNode.tagName === "OL";
    const indent = "  ".repeat(depth);
    const lines = [];
    let idx = 1;
    for (const child of listNode.childNodes || []) {
      if (child.nodeType !== Node.ELEMENT_NODE || child.tagName !== "LI") continue;
      const prefix = isOrdered ? `${idx}. ` : "- ";
      idx += 1;
      const inlineParts = [], subLists = [];
      for (const sub of child.childNodes || []) {
        if (sub.nodeType === Node.ELEMENT_NODE && (sub.tagName === "UL" || sub.tagName === "OL")) subLists.push(this.formatListToMarkdown(sub, depth + 1));
        else inlineParts.push(this.extractMarkdownText(sub, depth));
      }
      const itemBody = inlineParts.join("").replace(/\n+/g, " ").trim();
      if (itemBody) lines.push(`${indent}${prefix}${itemBody}`);
      for (const sl of subLists) { if (sl) lines.push(sl); }
    }
    return lines.join("\n");
  }
  /** Convertit récursivement un nœud DOM en Markdown brut en préservant titres, listes et code. */
  extractMarkdownText(node, listDepth = 0) {
    if (!node) return "";
    if (node.nodeType === Node.TEXT_NODE) return this.normalizeText(node.textContent);
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = String(node.tagName || "").toUpperCase();
    if (tag === "BR") return "\n";
    if (tag === "HR") return "---\n";
    if (tag === "UL" || tag === "OL") return `${this.formatListToMarkdown(node, listDepth)}\n`;
    if (tag === "CODE" && !node.closest?.("pre")) return `${String.fromCharCode(96)}${this.normalizeText(node.textContent).trim()}${String.fromCharCode(96)}`;
    if (tag === "PRE") return `${this.TRIPLE_BACKTICK}\n${this.extractRawCode(node)}\n${this.TRIPLE_BACKTICK}\n`;
    let inner = "";
    for (const child of node.childNodes || []) inner += this.extractMarkdownText(child, listDepth);
    const trimmed = inner.replace(/\n+$/, "");
    if (/^H[1-6]$/.test(tag)) return `${"#".repeat(Number(tag.slice(1)))} ${trimmed.trim()}\n`;
    if (tag === "BLOCKQUOTE") return `${trimmed.split("\n").map((l) => `> ${l}`).join("\n")}\n`;
    return /^(DIV|P|LI|TR)$/.test(tag) ? `${inner}\n` : inner;
  }

  /** Vérifie si un marqueur === END_FILE === explicite (isolé ou en fin de ligne) suit startNode. */
  hasClosingEndFileAhead(startNode) {
    for (let sib = startNode, steps = 0; sib && steps < 120; sib = sib.nextSibling, steps += 1) {
      if (sib.nodeType !== Node.ELEMENT_NODE || sib.classList?.contains("gmc-floating-bar")) continue;
      if (sib.classList?.contains("gmc-placeholder") || sib.querySelector?.(".gmc-placeholder")) return false;
      const raw = this.normalizeText(sib.textContent || "");
      for (const ln of raw.split("\n").map((l) => l.trim()).filter(Boolean)) {
        if (this.END_FILE_REGEX.test(ln) || this.heuristics?.splitTrailingEndMarker(ln).hasEnd) return true;
        if (this.FILE_TAG_REGEX.test(ln) || this.COMMIT_TAG_REGEX.test(ln)) return false;
      }
    }
    return false;
  }

  /** Trouve le nœud frère précédent ou suivant le conteneur du bloc de code (y compris parent direct). */
  findEdgeSibling(el, direction) {
    const curr = this.findCodeBlockWrapper(el);
    if (!curr) return null;
    const prop = direction === "prev" ? "previousSibling" : "nextSibling";
    if (curr[prop]) return curr[prop];
    const p = curr.parentElement;
    const turnSel = '.mZJni, .pWvJNd, [data-scope-id="turn"], [data-aim-turn], [data-turn-id], model-response, .ds-markdown, .ds-message';
    if (p && !p.matches?.(turnSel) && !["BODY", "HTML", "MAIN", "ARTICLE"].includes(p.tagName) && p.querySelectorAll?.("pre").length === 1) return p[prop] || null;
    return null;
  }

  /** Parcourt les frères adjacents dans une direction pour récupérer le code ou Markdown débordé. */
  scanDirection(startNode, direction, isMarkdownTarget = false) {
    const nodes = [], endMarkerNodes = [], chunks = [], ticks = this.TRIPLE_BACKTICK, prop = direction === "prev" ? "previousSibling" : "nextSibling";
    const boundedByEndFile = direction === "next" && this.hasClosingEndFileAhead(startNode);
    const allowMarkdownCont = direction === "next" && isMarkdownTarget;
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
      if (!boundedByEndFile && !allowMarkdownCont && (["HR", "UL", "OL"].includes(sib.tagName) || /^H[1-6]$/.test(sib.tagName))) break;
      const rawFmt = this.extractMarkdownText(sib), trimmed = rawFmt.trim();
      if (!trimmed) continue;
      if (this.isFollowUpArtifact(trimmed)) break;
      const splitEnd = this.heuristics ? this.heuristics.splitTrailingEndMarker(trimmed) : { hasEnd: this.END_FILE_REGEX.test(trimmed), beforeEnd: "" };
      if (splitEnd.hasEnd) {
        if (splitEnd.beforeEnd) { nodes.push(sib); chunks.push(splitEnd.beforeEnd); }
        else if (boundedByEndFile) endMarkerNodes.push(sib);
        break;
      }
      if (this.isBoundaryTag(trimmed) || trimmed.startsWith(ticks)) break;
      if (!boundedByEndFile && this.isUiOrLangNoise(trimmed)) { if (direction === "prev") break; continue; }
      const isContinuation = boundedByEndFile || (allowMarkdownCont && this.heuristics?.looksLikeMarkdownContinuation(sib, trimmed)) || this.looksLikeSpilledCode(trimmed);
      if (!isContinuation) break;
      nodes.push(sib); chunks.push(rawFmt.replace(/\n+$/, ""));
    }
    if (direction === "prev") { nodes.reverse(); chunks.reverse(); }
    return { nodes, endMarkerNodes, chunks };
  }

  /** Collecte et assemble les fragments débordés avant et après l'élément <pre>. */
  collect(el) {
    if (!el || el.getAttribute("data-gmc-purged") === "true") return { nodes: [], endMarkerNodes: [], text: "", beforeText: "", afterText: "" };
    const isMdTarget = Boolean(this.heuristics?.isMarkdownBlockHeader(this.extractRawCode(el)));
    const before = this.scanDirection(this.findEdgeSibling(el, "prev"), "prev", false);
    const after = this.scanDirection(this.findEdgeSibling(el, "next"), "next", isMdTarget);
    for (const marker of after.endMarkerNodes) { if (typeof marker.classList?.add === "function") marker.classList.add("gmc-spilled-hidden"); }
    const text = [...before.chunks, ...after.chunks].join("\n").replace(/\n{3,}/g, "\n\n").trim();
    return { nodes: [...before.nodes, ...after.nodes], endMarkerNodes: after.endMarkerNodes, text, beforeText: before.chunks.join("\n").trim(), afterText: after.chunks.join("\n").trim() };
  }
}
window.GmcSpillDetector = SpillDetector;

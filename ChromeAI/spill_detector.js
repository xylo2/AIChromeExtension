// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Détection et récupération du code ou Markdown ayant débordé d'un <pre>.
 */
class SpillDetector {
  /** Initialise les expressions régulières et le moteur heuristique. */
  constructor() {
    this.heuristics = window.GmcSpillTextHeuristics
      ? new window.GmcSpillTextHeuristics()
      : null;
    this.FILE_TAG_REGEX = new RegExp(
      "^(?:(?:#|//)\\s*)?=== (?:FILE(?:_PART)?|DELETE_FILE):"
        + "\\s*(.+?)\\s*===\\s*$"
    );
    this.DELETE_FILE_REGEX = new RegExp(
      "^(?:(?:#|//)\\s*)?=== DELETE_FILE:\\s*(.+?)\\s*===\\s*$"
    );
    this.END_FILE_REGEX = /^(?:(?:#|\/\/)\s*)?=== END_FILE ===\s*$/;
    this.COMMIT_TAG_REGEX = /^(?:(?:#|\/\/)\s*)?=== COMMIT_MESSAGE ===\s*$/;
    this.TRIPLE_BACKTICK = String.fromCharCode(96).repeat(3);
  }

  /** Uniformise les espaces insécables et les fins de ligne en LF. */
  normalizeText(raw) {
    return (raw || "").replace(/\u00a0/g, " ").replace(/\r\n?/g, "\n");
  }

  /** Extrait le texte brut normalisé de la balise <code> ou du <pre>. */
  extractRawCode(el) {
    const codeEl = el.tagName === "CODE" ? el : (el.querySelector("code") || el);
    return this.normalizeText(codeEl.textContent).trim();
  }

  /** Retourne la première ligne non vide du bloc. */
  findFirstNonEmptyLine(rawText) {
    if (this.heuristics) return this.heuristics.findFirstNonEmptyLine(rawText);
    const lines = this.normalizeText(rawText)
      .split("\n")
      .map((l) => l.trim());
    return lines.find(Boolean) || "";
  }

  /** Indique si le texte contient une ligne frontière FILE / END_FILE. */
  isBoundaryTag(text) {
    const lines = this.normalizeText(text)
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const fallbackRe = /^===\s*(?:FILE|DELETE_FILE|END_FILE|COMMIT_MESSAGE)/;
    return lines.some((ln) => (
      this.heuristics
        ? this.heuristics.isBoundaryTag(ln)
        : fallbackRe.test(ln)
    ));
  }

  /** Détecte les artefacts internes FollowUp à exclure du code. */
  isFollowUpArtifact(text) {
    return this.heuristics ? this.heuristics.isFollowUpArtifact(text) : false;
  }

  /** Identifie les textes d'interface ou noms de langages isolés. */
  isUiOrLangNoise(text) {
    return this.heuristics ? this.heuristics.isUiOrLangNoise(text) : false;
  }
  /** Évalue heuristiquement si un paragraphe contient du code débordé. */
  looksLikeSpilledCode(text) {
    const t = text.trim();
    const blockStartRe = new RegExp(
      "^(?:def|class|if|elif|else|for|while|try|except|finally|with"
        + "|switch|case|default)\\b"
    );
    if (!t.includes("\n") && /:\s*$/.test(t) && !blockStartRe.test(t)) {
      return false;
    }
    const proseWordsRe = new RegExp(
      "\\b(?:voici|corrigé|lignes|chacun|bloc|blocs|fichier|dans|avec"
        + "|pour|cette|ceci|cela|here|below|following)\\b",
      "i"
    );
    const codeLeadRe = new RegExp(
      "^(?:\\/\\/|#|\\/\\*|import|from|const|let|var|def|class|function)\\b"
    );
    if (!t.includes("\n") && proseWordsRe.test(t) && !codeLeadRe.test(t)) {
      return false;
    }
    return this.heuristics ? this.heuristics.looksLikeSpilledCode(text) : false;
  }

  /** Découpe un texte fusionnant plusieurs balises en segments distincts. */
  splitMergedBlocks(rawText) {
    const lines = this.normalizeText(rawText).split("\n");
    const segments = [];
    let current = null;
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      const mTag = trimmed.match(this.FILE_TAG_REGEX);
      if (mTag) {
        if (current) {
          segments.push({ ...current, code: current.lines.join("\n").trim() });
        }
        current = {
          headerName: mTag.at(1).trim(),
          isDeleteBlock: this.DELETE_FILE_REGEX.test(trimmed),
          lines: [rawLine]
        };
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
    if (current) {
      segments.push({ ...current, code: current.lines.join("\n").trim() });
    }
    return segments;
  }
  /** Remonte les ancêtres d'un <pre> jusqu'à son conteneur de carte. */
  findCodeBlockWrapper(el) {
    const explicitSel = [
      ".aiModeUiCodeBlock__Container",
      ".BpxUDf",
      ".md-code-block",
      ".ds-markdown-code-block"
    ].join(", ");
    const explicit = el?.closest?.(explicitSel);
    if (explicit && explicit.querySelectorAll?.("pre").length === 1) {
      return explicit;
    }
    let curr = el;
    const turnSel = [
      ".mZJni",
      ".pWvJNd",
      '[data-scope-id="turn"]',
      "[data-aim-turn]",
      "[data-turn-id]",
      "model-response",
      ".ds-markdown",
      ".ds-message"
    ].join(", ");
    const stopTags = ["ARTICLE", "MAIN", "SECTION"];
    for (let depth = 0; depth < 6 && curr && curr.parentElement; depth++) {
      const parent = curr.parentElement;
      const isTurn = parent.matches?.(turnSel);
      const hasProse = Array.from(parent.children || []).some((c) => {
        if (c === curr || c.classList?.contains?.("gmc-placeholder")) {
          return false;
        }
        if (/^(P|UL|OL|H[1-6]|BLOCKQUOTE)$/.test(c.tagName)) return true;
        const txt = (c.textContent || "").trim();
        return c.tagName === "DIV"
          && !c.querySelector?.("pre")
          && !this.isUiOrLangNoise(txt)
          && txt.length > 25;
      });
      const multiPre = parent.querySelectorAll?.("pre").length > 1;
      if (isTurn || multiPre || stopTags.includes(parent.tagName) || hasProse) {
        break;
      }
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
      if (child.nodeType !== Node.ELEMENT_NODE || child.tagName !== "LI") {
        continue;
      }
      const prefix = isOrdered ? `${idx}. ` : "- ";
      idx += 1;
      const inlineParts = [];
      const subLists = [];
      for (const sub of child.childNodes || []) {
        const isNestedList = sub.nodeType === Node.ELEMENT_NODE
          && (sub.tagName === "UL" || sub.tagName === "OL");
        if (isNestedList) {
          subLists.push(this.formatListToMarkdown(sub, depth + 1));
        } else {
          inlineParts.push(this.extractMarkdownText(sub, depth));
        }
      }
      const itemBody = inlineParts.join("").replace(/\n+/g, " ").trim();
      if (itemBody) lines.push(`${indent}${prefix}${itemBody}`);
      for (const sl of subLists) {
        if (sl) lines.push(sl);
      }
    }
    return lines.join("\n");
  }
  /** Convertit récursivement un nœud DOM en Markdown brut. */
  extractMarkdownText(node, listDepth = 0) {
    if (!node) return "";
    if (node.nodeType === Node.TEXT_NODE) {
      return this.normalizeText(node.textContent);
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = String(node.tagName || "").toUpperCase();
    if (tag === "BR") return "\n";
    if (tag === "HR") return "---\n";
    if (tag === "UL" || tag === "OL") {
      return `${this.formatListToMarkdown(node, listDepth)}\n`;
    }
    if (tag === "CODE" && !node.closest?.("pre")) {
      const bt = String.fromCharCode(96);
      return `${bt}${this.normalizeText(node.textContent).trim()}${bt}`;
    }
    if (tag === "PRE") {
      const ticks = this.TRIPLE_BACKTICK;
      return `${ticks}\n${this.extractRawCode(node)}\n${ticks}\n`;
    }
    let inner = "";
    for (const child of node.childNodes || []) {
      inner += this.extractMarkdownText(child, listDepth);
    }
    const trimmed = inner.replace(/\n+$/, "");
    if (/^H[1-6]$/.test(tag)) {
      return `${"#".repeat(Number(tag.slice(1)))} ${trimmed.trim()}\n`;
    }
    if (tag === "BLOCKQUOTE") {
      const quoted = trimmed.split("\n").map((l) => `> ${l}`).join("\n");
      return `${quoted}\n`;
    }
    return /^(DIV|P|LI|TR)$/.test(tag) ? `${inner}\n` : inner;
  }

  /** Vérifie si un marqueur === END_FILE === explicite suit startNode. */
  hasClosingEndFileAhead(startNode) {
    let sib = startNode;
    for (let steps = 0; sib && steps < 120; sib = sib.nextSibling, steps += 1) {
      const skipNode = sib.nodeType !== Node.ELEMENT_NODE
        || sib.classList?.contains("gmc-floating-bar");
      if (skipNode) continue;
      const isCard = sib.classList?.contains("gmc-placeholder")
        || sib.querySelector?.(".gmc-placeholder");
      if (isCard) return false;
      const raw = this.normalizeText(sib.textContent || "");
      const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
      for (const ln of lines) {
        const hasTrail = this.heuristics?.splitTrailingEndMarker(ln).hasEnd;
        if (this.END_FILE_REGEX.test(ln) || hasTrail) return true;
        if (this.FILE_TAG_REGEX.test(ln) || this.COMMIT_TAG_REGEX.test(ln)) {
          return false;
        }
      }
    }
    return false;
  }

  /** Trouve le nœud frère précédent ou suivant le bloc de code. */
  findEdgeSibling(el, direction) {
    const curr = this.findCodeBlockWrapper(el);
    if (!curr) return null;
    const prop = direction === "prev" ? "previousSibling" : "nextSibling";
    if (curr[prop]) return curr[prop];
    const p = curr.parentElement;
    const turnSel = [
      ".mZJni",
      ".pWvJNd",
      '[data-scope-id="turn"]',
      "[data-aim-turn]",
      "[data-turn-id]",
      "model-response",
      ".ds-markdown",
      ".ds-message"
    ].join(", ");
    const stopTags = ["BODY", "HTML", "MAIN", "ARTICLE"];
    const canLift = p
      && !p.matches?.(turnSel)
      && !stopTags.includes(p.tagName)
      && p.querySelectorAll?.("pre").length === 1;
    return canLift ? (p[prop] || null) : null;
  }
  /** Évalue un nœud <pre> imbriqué lors de la collecte de code débordé. */
  _classifyInnerPreSibling(sib, innerPre, state) {
    const done = innerPre.getAttribute("data-gmc-processed") === "true"
      || innerPre.getAttribute("data-gmc-purged") === "true";
    if (done) return "stop";
    const preRaw = this.extractRawCode(innerPre);
    const first = this.findFirstNonEmptyLine(preRaw);
    const isStopTag = this.isBoundaryTag(first)
      || first.startsWith(this.TRIPLE_BACKTICK)
      || preRaw === this.TRIPLE_BACKTICK;
    if (isStopTag) return "stop";
    state.nodes.push(sib);
    state.chunks.push(
      this.TRIPLE_BACKTICK + "\n" + preRaw + "\n" + this.TRIPLE_BACKTICK
    );
    return "skip";
  }

  /** Évalue un nœud frère lors de la collecte de code débordé. */
  _classifySiblingStep(sib, state, opts) {
    if (sib.nodeType !== Node.ELEMENT_NODE
      || sib.classList?.contains("gmc-floating-bar")) return "skip";
    if (sib.classList?.contains("gmc-placeholder")
      || sib.querySelector?.(".gmc-placeholder")) return "stop";
    const innerPre = sib.tagName === "PRE" ? sib : sib.querySelector?.("pre");
    if (innerPre) return this._classifyInnerPreSibling(sib, innerPre, state);
    const isMdStruct = ["HR", "UL", "OL"].includes(sib.tagName)
      || /^H[1-6]$/.test(sib.tagName);
    if (!opts.bounded && !opts.allowMd && isMdStruct) return "stop";
    const rawFmt = this.extractMarkdownText(sib);
    const trimmed = rawFmt.trim();
    if (!trimmed) return "skip";
    if (this.isFollowUpArtifact(trimmed)) return "stop";
    const splitEnd = this.heuristics
      ? this.heuristics.splitTrailingEndMarker(trimmed)
      : { hasEnd: this.END_FILE_REGEX.test(trimmed), beforeEnd: "" };
    if (splitEnd.hasEnd) {
      if (splitEnd.beforeEnd) {
        state.nodes.push(sib);
        state.chunks.push(splitEnd.beforeEnd);
      } else if (opts.bounded) {
        state.endMarkerNodes.push(sib);
      }
      return "stop";
    }
    if (this.isBoundaryTag(trimmed) || trimmed.startsWith(this.TRIPLE_BACKTICK)) {
      return "stop";
    }
    if (!opts.bounded && this.isUiOrLangNoise(trimmed)) {
      return opts.direction === "prev" ? "stop" : "skip";
    }
    const isMdCont = opts.allowMd
      && this.heuristics?.looksLikeMarkdownContinuation(sib, trimmed);
    if (!opts.bounded && !isMdCont && !this.looksLikeSpilledCode(trimmed)) {
      return "stop";
    }
    state.nodes.push(sib);
    state.chunks.push(rawFmt.replace(/\n+$/, ""));
    return "skip";
  }

  /** Parcourt les frères adjacents pour récupérer le code débordé. */
  scanDirection(startNode, direction, isMarkdownTarget = false) {
    const state = { nodes: [], endMarkerNodes: [], chunks: [] };
    const prop = direction === "prev" ? "previousSibling" : "nextSibling";
    const opts = {
      direction,
      bounded: direction === "next" && this.hasClosingEndFileAhead(startNode),
      allowMd: direction === "next" && isMarkdownTarget
    };
    for (let sib = startNode; sib && state.nodes.length < 120; sib = sib[prop]) {
      if (this._classifySiblingStep(sib, state, opts) === "stop") break;
    }
    if (direction === "prev") {
      state.nodes.reverse();
      state.chunks.reverse();
    }
    return state;
  }

  /** Collecte et assemble les fragments débordés avant et après <pre>. */
  collect(el) {
    if (!el || el.getAttribute("data-gmc-purged") === "true") {
      return {
        nodes: [], endMarkerNodes: [], text: "", beforeText: "", afterText: ""
      };
    }
    const isMdTarget = Boolean(
      this.heuristics?.isMarkdownBlockHeader(this.extractRawCode(el))
    );
    const before = this.scanDirection(
      this.findEdgeSibling(el, "prev"), "prev", false
    );
    const after = this.scanDirection(
      this.findEdgeSibling(el, "next"), "next", isMdTarget
    );
    for (const marker of after.endMarkerNodes) {
      marker.classList?.add?.("gmc-spilled-hidden");
    }
    const text = [...before.chunks, ...after.chunks]
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return {
      nodes: [...before.nodes, ...after.nodes],
      endMarkerNodes: after.endMarkerNodes,
      text,
      beforeText: before.chunks.join("\n").trim(),
      afterText: after.chunks.join("\n").trim()
    };
  }
}
window.GmcSpillDetector = SpillDetector;

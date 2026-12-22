// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { SpillTextHeuristics } from "./spill_heuristics";

/** Résultat de collecte des nœuds débordés autour d'un bloc <pre>. */
export interface SpillCollectResult {
  beforeText: string;
  afterText: string;
  nodes: Array<Element>;
}

/** Segment issu du découpage d'un <pre> contenant plusieurs balises FILE. */
export interface MergedBlockSegment {
  headerName: string;
  isDeleteBlock: boolean;
  code: string;
}

/**
 * Détecteur de débordement Markdown hors des balises <pre>.
 * Rattache les lignes situées avant la 1re balise FILE/FILE_PART ou
 * entre la fin d'un <pre> et === END_FILE === (ou la balise suivante).
 */
export class SpillDetector {
  readonly heuristics: SpillTextHeuristics;
  readonly FILE_TAG_REGEX: RegExp;
  readonly DELETE_FILE_REGEX: RegExp;
  readonly END_FILE_REGEX: RegExp;
  readonly END_TAG_REGEX: RegExp;
  readonly COMMIT_TAG_REGEX: RegExp;
  readonly NOISE_WORDS: Set<string>;
  readonly LANG_TAGS: Set<string>;

  constructor() {
    this.heuristics = new SpillTextHeuristics();
    this.FILE_TAG_REGEX = this.heuristics.FILE_TAG_REGEX;
    this.DELETE_FILE_REGEX = this.heuristics.DELETE_FILE_REGEX;
    this.END_FILE_REGEX = this.heuristics.END_FILE_REGEX;
    this.END_TAG_REGEX = /^(?:(?:#|\/\/)\s*)?=== END_(?:FILE|PART) ===$/;
    this.COMMIT_TAG_REGEX = this.heuristics.COMMIT_TAG_REGEX;
    this.NOISE_WORDS = new Set([
      "copier", "copy", "copier le code", "copy code", "copié", "copied",
      "télécharger", "download", "purger", "purge", "envoyer", "send",
      "apercu", "aperçu", "preview", "afficher", "masquer",
      "code", "extrait", "snippet", "exécuter", "run",
      "copier & purger", "copier et purger", "copier le reste",
    ]);
    this.LANG_TAGS = new Set([
      "python", "py", "javascript", "js", "typescript", "ts", "tsx", "jsx",
      "json", "html", "css", "scss", "bash", "sh", "shell", "zsh",
      "powershell", "ps1", "cmd", "bat", "sql", "yaml", "yml", "toml",
      "ini", "xml", "markdown", "md", "text", "plaintext", "txt",
      "diff", "git", "c", "cpp", "csharp", "cs", "java", "go", "rust", "rs",
      "ruby", "rb", "php", "swift", "kotlin", "r", "lua", "perl", "dockerfile",
    ]);
  }
  /** Retourne la première ligne non vide du bloc. */
  findFirstNonEmptyLine(rawText: string | null | undefined): string {
    return this.heuristics.findFirstNonEmptyLine(rawText);
  }

  /** Extrait l'en-tête FILE même précédé d'une étiquette de langage parasite. */
  extractLeadingFileHeader(rawText: string | null | undefined): {
    headerName: string;
    hasLeadingNoise: boolean;
  } | null {
    const lines = this.heuristics.normalizeText(rawText).split("\n");
    let sawNoise = false;
    let checked = 0;
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      checked += 1;
      const m = trimmed.match(this.FILE_TAG_REGEX);
      const header = m?.at(1);
      if (header) {
        return { headerName: header.trim(), hasLeadingNoise: sawNoise };
      }
      const noFence = trimmed.replace(new RegExp(String.fromCharCode(96), "g"), "").trim();
      if (checked <= 2 && this.isUiOrLangNoise(noFence)) {
        sawNoise = true;
        continue;
      }
      break;
    }
    return null;
  }

  /** Indique si la ligne est une balise FILE, DELETE_FILE ou END_FILE. */
  isBoundaryTag(text: string): boolean {
    return this.heuristics.isBoundaryTag(text);
  }

  /** Évalue heuristiquement si un texte contient du code débordé. */
  looksLikeSpilledCode(text: string): boolean {
    return this.heuristics.looksLikeSpilledCode(text);
  }

  /** Extrait le texte brut normalisé d'un bloc <pre> ou <code>. */
  extractRawCode(el: Element | null): string {
    if (!el) return "";
    const codeNode = el.tagName === "CODE"
      ? el
      : el.querySelector?.("code") || el;
    return this.heuristics.normalizeText(codeNode.textContent || "");
  }

  /** Remonte le DOM pour localiser la carte conteneur d'un bloc <pre>. */
  findCodeBlockWrapper(el: Element | null): Element | null {
    if (!el) return null;
    const directSel = [
      ".aiModeUiCodeBlock__Container",
      ".BpxUDf",
      ".md-code-block",
      ".ds-markdown-code-block",
    ].join(", ");
    const direct = el.closest?.(directSel);
    if (direct) return direct;
    let curr: Element | null = el;
    let wrapper: Element | null = null;
    const turnSel = ".mZJni, model-response, .ds-markdown, [data-scope-id='turn']";
    for (let depth = 0; depth < 8 && curr?.parentElement; depth += 1) {
      const parent = curr.parentElement;
      const tag = String(parent.tagName || "").toUpperCase();
      if (["BODY", "HTML", "MAIN", "ARTICLE"].includes(tag)) break;
      if (parent.matches?.(turnSel)) break;
      if (parent.querySelectorAll?.("pre").length > 1) break;
      wrapper = parent;
      curr = parent;
    }
    return wrapper;
  }
  /** Scinde un <pre> fusionnant plusieurs balises FILE / DELETE_FILE. */
  splitMergedBlocks(rawText: string): Array<MergedBlockSegment> {
    const lines = this.heuristics.normalizeText(rawText).split("\n");
    const segments: Array<MergedBlockSegment> = new Array();
    let curHeader = "";
    let curDelete = false;
    let curLines: Array<string> = new Array();
    const flush = () => {
      if (!curHeader) return;
      segments.push({
        headerName: curHeader,
        isDeleteBlock: curDelete,
        code: curLines.join("\n"),
      });
      curHeader = "";
      curDelete = false;
      curLines = new Array();
    };
    for (const ln of lines) {
      const trimmed = ln.trim();
      const m = trimmed.match(this.FILE_TAG_REGEX);
      const header = m?.at(1);
      if (header) {
        flush();
        curHeader = header;
        curDelete = this.DELETE_FILE_REGEX.test(trimmed);
        curLines.push(ln);
      } else if (curHeader) {
        curLines.push(ln);
      }
    }
    flush();
    return segments;
  }

  /** Convertit un nœud HTML débordé (H1-H6, UL, OL, BLOCKQUOTE, PRE) en Markdown. */
  serializeSpilledNode(node: Element): string {
    const tag = String(node?.tagName ?? "").toUpperCase();
    const bt = String.fromCharCode(96);
    const preEl = tag === "PRE" ? node : node.querySelector?.("pre");
    if (preEl) {
      const inner = this.extractRawCode(preEl).replace(/\n+$/, "");
      const fence = this.heuristics.TRIPLE_BACKTICK;
      return fence + "\n" + inner + "\n" + fence;
    }
    const inlineText = (el: Element): string => {
      if (!el?.childNodes?.length) return String(el?.textContent ?? "");
      return Array.from(el.childNodes).map((c) => {
        const cEl = c as Element;
        if (cEl.tagName === "CODE") return bt + String(cEl.textContent ?? "").trim() + bt;
        return String(c.textContent ?? "");
      }).join("");
    };
    if (/^H[1-6]$/.test(tag)) return "#".repeat(Number(tag.slice(1))) + " " + inlineText(node).trim();
    if (tag === "BLOCKQUOTE") return "> " + inlineText(node).trim();
    if (tag === "UL" || tag === "OL") {
      const items = Array.from(node.children ?? new Array()).filter((c) => c.tagName === "LI");
      if (items.length > 0) {
        return items.map((li, i) => {
          const pfx = tag === "OL" ? String(i + 1) + "." : "-";
          return pfx + " " + inlineText(li).trim();
        }).join("\n");
      }
    }
    return this.heuristics.normalizeText(inlineText(node)).trim();
  }

  /** Indique si un nœud appartient à l'interface injectée par ChromeAI. */
  isExtensionUiNode(el: Element | null): boolean {
    if (!el || el.nodeType !== 1) return false;
    const uiSel = ".gmc-placeholder, .gmc-floating-bar, .gmc-git-panel," +
      " .gmc-file-req-bar";
    return Boolean(el.matches?.(uiSel) ?? el.closest?.(uiSel));
  }

  /** Vérifie si un texte correspond uniquement à un bouton UI ou nom de langage. */
  isUiOrLangNoise(rawText: string | null | undefined): boolean {
    const clean = String(rawText ?? "").trim().toLowerCase();
    return !clean || this.NOISE_WORDS.has(clean) || this.LANG_TAGS.has(clean)
      || /^(?:copier|copy|purger|purge)\b/i.test(clean);
  }
  /** Détecte le pied de réponse Google, boutons d'action ou nœuds masqués. */
  isHostUiOrHiddenNode(el: Element | null): boolean {
    if (!el || el.nodeType !== 1) return false;
    const htmlEl = el as HTMLElement;
    const isHiddenAttr = htmlEl.hasAttribute?.("hidden")
      || htmlEl.getAttribute?.("aria-hidden") === "true";
    if (isHiddenAttr) return true;
    const inlineDisplay = String(htmlEl.style?.display || "").toLowerCase();
    const inlineVis = String(htmlEl.style?.visibility || "").toLowerCase();
    if (inlineDisplay === "none" || inlineVis === "hidden") return true;
    if (typeof window?.getComputedStyle === "function") {
      try {
        const st = window.getComputedStyle(htmlEl);
        if (st.display === "none" || st.visibility === "hidden") return true;
      } catch {}
    }
    const tag = String(htmlEl.tagName || "").toUpperCase();
    const uiTags = ["BUTTON", "SCRIPT", "STYLE", "TEMPLATE", "SVG", "NAV", "FOOTER"];
    if (uiTags.includes(tag)) return true;
    const role = String(htmlEl.getAttribute?.("role") || "").toLowerCase();
    if (["button", "toolbar", "menu", "menuitem"].includes(role)) return true;
    if (htmlEl.querySelector?.("button, [role='button'], [aria-hidden='true']," +
      " [hidden]")) {
      return true;
    }
    const txt = String(htmlEl.textContent || "").trim();
    const cautionRe = /(?:Utilisez le code avec pr[eé]caution|Use code with caution|En savoir plus|Learn more)/i;
    return cautionRe.test(txt);
  }

  /** Remonte vers le frère non vide adjacent dans la direction donnée. */
  findEdgeSibling(startEl: Element | null, dir: "prev" | "next"): Element | null {
    let cur = startEl;
    const turnSel = ".mZJni, model-response, message-content, .ds-markdown," +
      " [data-scope-id='turn']";
    while (cur) {
      const sib = dir === "prev" ? cur.previousSibling : cur.nextSibling;
      if (sib) {
        const el = sib as Element;
        if (sib.nodeType === 1 && this.isHostUiOrHiddenNode(el)) return null;
        const txt = String(el.textContent ?? "").trim();
        if ((sib.nodeType === 1 && this.isExtensionUiNode(el)) || !txt || this.isUiOrLangNoise(txt)) {
          cur = el;
          continue;
        }
        return el;
      }
      const parent = cur.parentElement;
      if (!parent || parent.tagName === "BODY" || parent.matches?.(turnSel)) break;
      cur = parent;
    }
    return null;
  }

  /** Collecte les nœuds Markdown débordés avant et après un bloc <pre>. */
  collect(preEl: Element | null): SpillCollectResult {
    const empty: SpillCollectResult = { beforeText: "", afterText: "", nodes: new Array() };
    if (!preEl) return empty;
    const nodes: Array<Element> = new Array();
    const beforeLines: Array<string> = new Array();
    const afterLines: Array<string> = new Array();
    const rawPre = this.extractRawCode(preEl);
    if (!this.extractLeadingFileHeader(rawPre)) {
      let prev = this.findEdgeSibling(preEl, "prev");
      while (prev && !prev.querySelector?.("pre") && prev.tagName !== "PRE") {
        if (this.isHostUiOrHiddenNode(prev)) break;
        const txt = this.serializeSpilledNode(prev);
        if (!txt || this.END_TAG_REGEX.test(txt)) break;
        beforeLines.unshift(txt);
        if (prev.nodeType === 1) nodes.push(prev);
        if (this.FILE_TAG_REGEX.test(txt)) break;
        prev = this.findEdgeSibling(prev, "prev");
      }
    }
    const isMarkdown = this.heuristics.isMarkdownBlockHeader(rawPre);
    const nonEmptyPreLines = rawPre.split("\n").map((l) => l.trim()).filter(Boolean);
    const endsWithMarker = nonEmptyPreLines.length > 0 && this.END_TAG_REGEX.test(nonEmptyPreLines.at(-1)!);
    if (!endsWithMarker) {
      let next = this.findEdgeSibling(preEl, "next");
      const pending: Array<{ txt: string; el: Element; isEnd: boolean; isCode: boolean }> = new Array();
      let foundEnd = false;
      while (next) {
        if (this.isHostUiOrHiddenNode(next)) break;
        const innerPre = next.tagName === "PRE" ? next : next.querySelector?.("pre");
        if (innerPre) {
          if (!isMarkdown || this.extractLeadingFileHeader(this.extractRawCode(innerPre))) break;
        }
        const rawTxt = this.serializeSpilledNode(next);
        if (!rawTxt || this.FILE_TAG_REGEX.test(rawTxt)) break;
        const { hasEnd, beforeEnd } = this.heuristics.splitTrailingEndMarker(rawTxt);
        const isPureEnd = this.END_TAG_REGEX.test(rawTxt.trim());
        const isCode = this.heuristics.looksLikeSpilledCode(next.textContent ?? rawTxt)
          || (isMarkdown && this.heuristics.looksLikeMarkdownContinuation(next, rawTxt));
        pending.push({ txt: isPureEnd ? rawTxt.trim() : beforeEnd, el: next, isEnd: isPureEnd, isCode });
        if (isPureEnd || hasEnd) { foundEnd = true; break; }
        next = this.findEdgeSibling(next, "next");
      }
      for (const entry of pending) {
        if (!foundEnd && !entry.isCode) break;
        if (entry.txt) afterLines.push(entry.txt);
        if (entry.el.nodeType === 1) nodes.push(entry.el);
      }
    }
    return { beforeText: beforeLines.join("\n"), afterText: afterLines.join("\n"), nodes };
  }
}

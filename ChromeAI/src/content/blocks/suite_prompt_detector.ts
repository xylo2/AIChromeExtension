// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Détection de l'invitation « Continue » après un bloc de code.
 */
export class SuitePromptDetectorHelper {
  /** Extrait la prose placée après un marqueur de fin mal formé. */
  extractTrailingSpillProse(preNode: Element | null): string {
    const raw = String(preNode?.textContent || "");
    if (!/(?:===\s*END_FILE\s*===|<\/?FollowUp>)/i.test(raw)) return "";
    return raw
      .replace(/===\s*END_FILE\s*===/gi, "")
      .replace(/<\/?FollowUp>/gi, "")
      .trim();
  }

  /** Collecte les textes suivant le bloc dans le tour parent. */
  collectFollowingTexts(
    item: { el: Element },
    turnRoot: Element | null
  ): string[] {
    const tailParts: string[] = [];
    if (turnRoot && typeof turnRoot.querySelectorAll === "function") {
      const sel = "p, li, div, span, pre";
      for (const node of Array.from(turnRoot.querySelectorAll(sel))) {
        const self = node === item.el
          || item.el.contains?.(node)
          || node.contains?.(item.el);
        if (self || node.closest?.(".gmc-placeholder, .gmc-floating-bar")) {
          continue;
        }
        const canPos = typeof item.el.compareDocumentPosition === "function";
        if (canPos && !(item.el.compareDocumentPosition(node) & 4)) continue;
        if (node.tagName === "PRE" || node.closest?.("pre, code")) {
          const spill = node.tagName === "PRE"
            ? this.extractTrailingSpillProse(node)
            : "";
          if (spill) tailParts.push(spill);
          continue;
        }
        const txt = String(node.textContent || "").trim();
        if (txt) tailParts.push(txt);
      }
    }
    let anc: Node | null = item.el;
    for (let up = 0; up < 8 && anc; up++) {
      let sib: Node | null = anc.nextSibling;
      for (let steps = 0; sib && steps < 20; steps++) {
        const el = sib as Element;
        const isEl = sib.nodeType === 1
          && !String(el.className || "").includes("gmc-");
        if (isEl || sib.nodeType === 3) {
          const t = String(sib.textContent || "").trim();
          if (t) tailParts.push(t);
        }
        sib = sib.nextSibling;
      }
      anc = anc.parentElement;
    }
    return tailParts;
  }

  /** Vérifie si le texte suivant invite à répondre Continue. */
  hasSuitePromptAfterBlock(
    item: { el?: Element | null } | null | undefined,
    turnRoot: Element | null
  ): boolean {
    if (!item?.el) return false;
    const tail = this.collectFollowingTexts({ el: item.el }, turnRoot)
      .join("\n")
      .replace(/[*_`]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!tail) return false;
    const directRe = new RegExp(
      "(?:r[ée]ponds?|dire|dis(?:\\s*-?\\s*moi)?|dites|[ée]cris?|tape"
        + "|envoie|indique|demande|saisis?)\\s+"
        + "(?:simplement\\s+|juste\\s+)?[«\"']?\\s*continue\\b",
      "i"
    );
    const nextRe = new RegExp(
      "\\bpour\\s+(?:la\\s+suite|recevoir\\s+la\\s+suite|continuer)"
        + "\\b[^.?!]{0,80}\\bcontinue\\b",
      "i"
    );
    return directRe.test(tail) || nextRe.test(tail);
  }
}

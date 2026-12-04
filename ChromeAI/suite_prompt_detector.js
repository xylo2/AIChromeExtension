// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Détection de l'invitation « Continue » après un bloc de code dans un tour de réponse.
 */
class SuitePromptDetectorHelper {
  /** Extrait le texte de prose situé après un marqueur de fin mal formé dans un bloc pre. */
  extractTrailingSpillProse(preNode) {
    const raw = String(preNode?.textContent || "");
    if (!/(?:===\s*END_FILE\s*===|<\/?FollowUp>)/i.test(raw)) return "";
    return raw
      .replace(/===\s*END_FILE\s*===/gi, "")
      .replace(/<\/?FollowUp>/gi, "")
      .trim();
  }

  /** Vérifie si le texte suivant le bloc invite l'utilisateur à répondre Continue. */
  hasSuitePromptAfterBlock(item, turnRoot) {
    if (!item?.el) return false;
    const tailParts = [];
    if (turnRoot && typeof turnRoot.querySelectorAll === "function") {
      for (const node of Array.from(turnRoot.querySelectorAll("p, li, div, span, pre"))) {
        if (node === item.el || item.el.contains?.(node) || node.contains?.(item.el)) continue;
        if (node.closest?.(".gmc-placeholder, .gmc-floating-bar")) continue;
        if (typeof item.el.compareDocumentPosition === "function"
          && !(item.el.compareDocumentPosition(node) & 4)) continue;
        if (node.tagName === "PRE" || node.closest?.("pre, code")) {
          const spillTxt = node.tagName === "PRE" ? this.extractTrailingSpillProse(node) : "";
          if (spillTxt) tailParts.push(spillTxt);
          continue;
        }
        const txt = String(node.textContent || "").trim();
        if (txt) tailParts.push(txt);
      }
    }
    let anc = item.el;
    for (let up = 0; up < 8 && anc; up++) {
      let sib = anc.nextSibling;
      for (let steps = 0; sib && steps < 20; steps++) {
        if ((sib.nodeType === 1 && !String(sib.className || "").includes("gmc-")) || sib.nodeType === 3) {
          const t = String(sib.textContent || "").trim();
          if (t) tailParts.push(t);
        }
        sib = sib.nextSibling;
      }
      anc = anc.parentElement;
    }
    const tail = tailParts.join("\n").replace(/[*_`]+/g, " ").replace(/\s+/g, " ").trim();
    if (!tail) return false;
    return /(?:r[ée]ponds?|dire|dis(?:\s*-?\s*moi)?|dites|[ée]cris?|tape|envoie|indique|demande|saisis?)\s+(?:simplement\s+|juste\s+)?[«"']?\s*continue\b/i.test(tail)
      || /\bpour\s+(?:la\s+suite|recevoir\s+la\s+suite|continuer)\b[^.?!]{0,80}\bcontinue\b/i.test(tail);
  }
}
window.GmcSuitePromptDetectorHelper = SuitePromptDetectorHelper;

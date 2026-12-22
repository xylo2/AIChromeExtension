// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Contrat minimal attendu de ComposerQuickButtonsManager pour le rendu. */
export interface ComposerUiTarget {
  tintedComposerEl: HTMLElement | null;
  tokenPillEl: HTMLElement;
  groupEl: HTMLElement;
}

/**
 * Utilitaires DOM de localisation des boutons natifs du compositeur,
 * d'ancrage de la pastille budget et de teinte visuelle.
 */
export class ComposerUiHelper {
  /** Retourne les boutons natifs du compositeur hors menus surgissants. */
  static getNativeComposerButtons(
    box: ParentNode | null | undefined,
    tokenPillEl: Element | null = null
  ): HTMLElement[] {
    const rmRe = /\b(?:supprimer|retirer|remove|delete|close|fermer)\b/;
    const menuSel = "[role='menu'], [role='listbox'], [role='dialog']";
    const btns = Array.from(
      box?.querySelectorAll?.<HTMLElement>("button, [role='button']") || []
    );
    return btns.filter((btn) => {
      if (btn === tokenPillEl) return false;
      if (btn.closest?.(".gmc-composer-quick-group")) return false;
      if (String(btn.className || "").includes("gmc-")) return false;
      if (btn.closest?.(menuSel)) return false;
      const role = String(btn.getAttribute?.("role") || "").toLowerCase();
      if (role.startsWith("menuitem") || role === "option") return false;
      const meta = [
        btn.getAttribute?.("aria-label") || "",
        btn.getAttribute?.("title") || "",
      ].join(" ").toLowerCase();
      return !rmRe.test(meta);
    });
  }

  /** Vérifie qu'un bouton est aligné avec le champ ou situé en dessous. */
  static isButtonAtOrBelowInput(
    btn: Element | null,
    inputEl: Element | null
  ): boolean {
    const inRect = typeof inputEl?.getBoundingClientRect === "function"
      ? inputEl.getBoundingClientRect()
      : null;
    if (!inRect || inRect.height <= 0) return true;
    if (typeof btn?.getBoundingClientRect !== "function") return true;
    const r = btn.getBoundingClientRect();
    return r.height === 0
      || r.bottom >= inRect.top - 4
      || r.top >= inRect.top - 12;
  }
  /** Localise le bouton d'ajout/trombone du compositeur. */
  static findComposerAttachButton(
    box: ParentNode | null,
    inputEl: Element | null,
    tokenPillEl: Element | null = null
  ): HTMLElement | null {
    const candidates = ComposerUiHelper.getNativeComposerButtons(box, tokenPillEl);
    const plusKw = [
      "ajouter", "importer", "plus", "upload", "attach", "fichier", "add", "outil",
    ];
    const labeled = candidates.find((btn) => {
      if (!ComposerUiHelper.isButtonAtOrBelowInput(btn, inputEl)) return false;
      const meta = [
        btn.getAttribute?.("aria-label") || "",
        btn.getAttribute?.("title") || "",
        btn.textContent || "",
      ].join(" ").toLowerCase();
      return plusKw.some((k) => meta.includes(k))
        || String(btn.textContent || "").trim() === "+";
    });
    if (labeled) return labeled;
    const bottomIcons = candidates.filter(
      (b) => Boolean(b.querySelector?.("svg"))
        && ComposerUiHelper.isButtonAtOrBelowInput(b, inputEl)
    );
    return bottomIcons.length >= 2 ? (bottomIcons[0] || null) : null;
  }

  /** Vérifie qu'un bouton de droite est bien sur la barre inférieure. */
  static isButtonAlignedWithFooter(
    btn: Element | null,
    plusBtn: Element | null
  ): boolean {
    if (!plusBtn || typeof plusBtn.getBoundingClientRect !== "function") {
      return true;
    }
    if (!btn || typeof btn.getBoundingClientRect !== "function") {
      return true;
    }
    const pRect = plusBtn.getBoundingClientRect();
    const bRect = btn.getBoundingClientRect();
    if (pRect.height <= 0 || bRect.height <= 0) return true;
    return Math.abs(bRect.top - pRect.top) <= 28;
  }

  /** Localise le bouton micro ou envoi natif à droite du compositeur. */
  static findComposerMicButton(
    box: ParentNode | null,
    excludedBtn: Element | null = null,
    tokenPillEl: Element | null = null
  ): HTMLElement | null {
    const candidates = ComposerUiHelper.getNativeComposerButtons(
      box,
      tokenPillEl
    ).filter(
      (b) => b !== excludedBtn
        && !b.contains?.(excludedBtn)
        && ComposerUiHelper.isButtonAlignedWithFooter(b, excludedBtn)
    );
    const micRe = /\b(?:micro|microphone|dict[eé]e|voice|vocal|speech|audio)\b/;
    const sendRe = /\b(?:envoyer|send|submit|ask|poser)\b/;
    const matchBy = (re: RegExp) => candidates.find((btn) => {
      const meta = [
        btn.getAttribute?.("aria-label") || "",
        btn.getAttribute?.("title") || "",
        btn.textContent || "",
      ].join(" ").toLowerCase();
      return re.test(meta);
    });
    return matchBy(micRe) || matchBy(sendRe) || null;
  }
  /** Applique la teinte progressive sur le conteneur du compositeur. */
  static applyComposerTint(
    mgr: ComposerUiTarget,
    composerBox: HTMLElement | null,
    level = "pass"
  ): void {
    const tintCls = [
      "gmc-composer-tinted", "gmc-composer-budget-green",
      "gmc-composer-budget-orange", "gmc-composer-budget-red",
    ];
    if (mgr.tintedComposerEl && mgr.tintedComposerEl !== composerBox) {
      mgr.tintedComposerEl.classList?.remove(...tintCls);
    }
    if (!composerBox?.classList) return;
    composerBox.classList.add("gmc-composer-tinted");
    composerBox.classList.remove(...tintCls.slice(1));
    const chosen = level === "fail" ? "gmc-composer-budget-red"
      : level === "warn" ? "gmc-composer-budget-orange" : "gmc-composer-budget-green";
    composerBox.classList.add(chosen);
    mgr.tintedComposerEl = composerBox;
  }

  /** Positionne la pastille budget à droite près du micro. */
  static mountBudgetPillNearMic(
    mgr: ComposerUiTarget,
    composerBox: HTMLElement | null,
    pillEl: HTMLElement | null,
    plusBtn: Element | null = null
  ): void {
    if (!composerBox || !pillEl) return;
    if (pillEl.style) pillEl.style.display = "inline-flex";
    pillEl.classList?.remove("gmc-budget-inline-right");
    const rightBtn = ComposerUiHelper.findComposerMicButton(
      composerBox, plusBtn, mgr.tokenPillEl
    );
    const otherBtns = ComposerUiHelper.getNativeComposerButtons(
      composerBox, mgr.tokenPillEl
    ).filter(
      (b) => b !== plusBtn
        && !b.contains?.(plusBtn)
        && b !== pillEl
        && ComposerUiHelper.isButtonAlignedWithFooter(b, plusBtn)
    );
    const rightTarget = rightBtn || (otherBtns.at(-1) || null);
    if (rightTarget?.parentElement) {
      let anchor: HTMLElement = rightTarget;
      while (anchor.parentElement && anchor.parentElement !== composerBox
        && anchor.parentElement.children.length <= 1) {
        anchor = anchor.parentElement;
      }
      if (anchor.parentElement && (pillEl.parentElement !== anchor.parentElement
        || pillEl.nextSibling !== anchor)) {
        anchor.parentElement.insertBefore(pillEl, anchor);
      }
      return;
    }
    pillEl.classList?.add("gmc-budget-inline-right");
    if (pillEl.parentElement !== mgr.groupEl) mgr.groupEl.appendChild(pillEl);
  }

  /** Insère le groupe de boutons rapides à droite du + dans la barre de pied. */
  static insertQuickGroupNearPlus(
    groupEl: HTMLElement,
    box: HTMLElement,
    plusBtn: HTMLElement | null,
    inputEl: Element | null
  ): void {
    if (plusBtn) {
      let anchor: HTMLElement = plusBtn;
      while (anchor.parentElement && anchor.parentElement !== box
        && !anchor.parentElement.contains(inputEl)) {
        const gp = anchor.parentElement.parentElement;
        const gpCs = gp && typeof window?.getComputedStyle === "function"
          ? window.getComputedStyle(gp)
          : null;
        if (gpCs?.display === "grid") break;
        anchor = anchor.parentElement;
      }
      const row = anchor.parentElement;
      if (row && !row.contains(inputEl)) {
        row.style.display = "flex";
        row.style.flexDirection = "row";
        row.style.alignItems = "center";
        row.style.width = "auto";
        row.style.maxWidth = "100%";
        if (groupEl.parentElement !== row || anchor.nextSibling !== groupEl) {
          groupEl.classList.remove("gmc-composer-below");
          row.insertBefore(groupEl, anchor.nextSibling);
        }
        return;
      }
    }
    if (box && groupEl.parentElement !== box) {
      groupEl.classList.add("gmc-composer-below");
      box.appendChild(groupEl);
    }
  }
}

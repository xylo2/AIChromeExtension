// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { TokenBadgeState } from "../budget/token_budget";
import type { ComposerUiTarget } from "./composer_ui_helper";
import { ComposerUiHelper } from "./composer_ui_helper";

/** Contrat minimal de l'injecteur de chat attendu par ComposerQuickButtonsManager. */
export interface ComposerChatTarget {
  pendingAttachmentName?: string;
  findChatInputElement(): HTMLElement | null;
}

/** Contrat minimal du gestionnaire de budget pour la pastille tokens. */
export interface ComposerBudgetTarget {
  formatBadgeState(): TokenBadgeState;
  reset(): void;
  recordManualAttachment?(attachId: string, byteSize?: number): void;
}

/** Action prioritaire suggérée dans la barre de conversation. */
export interface GuidedActionSpec {
  id: string;
  label: string;
  title: string;
}

/**
 * Positionnement des boutons rapides, de la pastille tokens,
 * suivi des pièces jointes et teinte du compositeur.
 */
export class ComposerQuickButtonsManager implements ComposerUiTarget {
  readonly chat: ComposerChatTarget;
  readonly bottomRow: HTMLElement | null;
  readonly exportBtn: HTMLElement | null;
  readonly budget: ComposerBudgetTarget | null;
  tintedComposerEl: HTMLElement | null = null;
  manualFileListenerBound = false;
  readonly EXCUSES = [
    "Ça marchait pourtant sur ma branche avant le rebase quantique.",
    "Ce n'est pas un bug, c'est une fonctionnalité non documentée.",
    "Le cache du presse-papiers a décidé de prendre sa pause café.",
    "Les rayons cosmiques ont dû inverser un bit dans le worker.",
    "C'est un comportement nominal sous alignement de Saturne.",
    "Chez moi ça compile, le problème vient de la gravité locale.",
  ];
  readonly groupEl: HTMLDivElement;
  readonly tokenPillEl: HTMLButtonElement;

  constructor(
    chatInjector: ComposerChatTarget,
    bottomRow: HTMLElement | null,
    exportBtn: HTMLElement | null,
    tokenBudget: ComposerBudgetTarget | null = null
  ) {
    this.chat = chatInjector;
    this.bottomRow = bottomRow;
    this.exportBtn = exportBtn;
    this.budget = tokenBudget;
    this.groupEl = document.createElement("div");
    this.groupEl.className = "gmc-composer-quick-group";
    this.tokenPillEl = document.createElement("button");
    this.tokenPillEl.type = "button";
    this.tokenPillEl.className = "gmc-budget-pill";
    this.tokenPillEl.textContent = "📊 0 / 1M tok";
    this.tokenPillEl.addEventListener?.("click", () => {
      if (this.budget) {
        this.budget.reset();
        this.syncTokenPillDisplay();
      }
    });
  }

  /** Tire aléatoirement une excuse humoristique de développeur. */
  pickExcuse(): string {
    const idx = Math.floor(Math.random() * this.EXCUSES.length);
    return this.EXCUSES[idx] || this.EXCUSES[0]!;
  }

  /** Met à jour le texte, la couleur et l'infobulle de tokenPillEl. */
  syncTokenPillDisplay(explicitLevel: string | null = null): string {
    const fallback: TokenBadgeState = {
      level: "pass",
      label: "📊 0 / 1M tok",
      title: "",
    };
    const info = this.budget ? this.budget.formatBadgeState() : fallback;
    const lvl = explicitLevel || info.level || "pass";
    this.tokenPillEl.textContent = info.label;
    if (info.title) this.tokenPillEl.title = info.title;
    this.tokenPillEl.classList?.remove(
      "state-pass",
      "state-warn",
      "state-fail",
      "state-running"
    );
    this.tokenPillEl.classList?.add("state-" + lvl);
    return lvl;
  }
  /** Détermine l'action prioritaire suggérée dans la barre. */
  resolveGuidedAction({
    watcherState,
  }: {
    watcherState?: { running?: boolean; hasSyntaxError?: boolean; lastEvent?: string | null } | null;
    canCommitMsg?: boolean;
  }): GuidedActionSpec | null {
    if (!watcherState?.running) return null;
    const rawEv = String(watcherState.lastEvent || "").trim();
    if (watcherState.hasSyntaxError || /^\[SYNTAXE\]/i.test(rawEv)) {
      return {
        id: "fix_syntax",
        label: "🚨 Corriger syntaxe",
        title: "Envoyer l'erreur de syntaxe à l'IA",
      };
    }
    return null;
  }

  /** Indique si la conversation AI est démarrée. */
  hasStartedConversation(): boolean {
    const turnSel = [
      "[data-scope-id='turn']",
      "[data-aim-turn]",
      "[data-turn-id]",
      "message-content",
      "model-response",
      "user-query",
      ".conversation-container",
      ".ds-message",
      ".ds-markdown",
    ].join(", ");
    if (document.querySelector(turnSel)) return true;
    const inputEl = this.chat.findChatInputElement();
    return Boolean(inputEl && this.isBottomComposer(inputEl));
  }

  /** Insère le groupe de boutons rapides dans la barre flottante. */
  attachToFloatingBar(): void {
    this.groupEl.classList.remove("gmc-composer-below");
    if (!this.bottomRow) return;
    const wrongParent = this.groupEl.parentElement !== this.bottomRow;
    const wrongPos = this.groupEl.nextSibling !== this.exportBtn;
    if (wrongParent || wrongPos) {
      this.bottomRow.insertBefore(this.groupEl, this.exportBtn);
    }
  }

  /** Vérifie que le champ appartient au compositeur inférieur. */
  isBottomComposer(inputEl: HTMLElement | null): boolean {
    if (!inputEl || inputEl.closest('form[action="/search"], [role="search"]')) {
      return false;
    }
    if (typeof inputEl.getBoundingClientRect !== "function") return true;
    const rect = inputEl.getBoundingClientRect();
    const viewH = window.innerHeight || 0;
    if (rect.height === 0 && document.hidden) return true;
    return rect.height > 0 && (viewH === 0 || rect.top >= viewH * 0.45);
  }

  /** Délègue la recherche des boutons natifs du compositeur. */
  getNativeComposerButtons(box: ParentNode | null): HTMLElement[] {
    return ComposerUiHelper.getNativeComposerButtons(box, this.tokenPillEl);
  }

  /** Délègue la recherche du bouton d'ajout/trombone. */
  findComposerAttachButton(
    box: ParentNode | null,
    inputEl: Element | null
  ): HTMLElement | null {
    return ComposerUiHelper.findComposerAttachButton(
      box,
      inputEl,
      this.tokenPillEl
    );
  }

  /** Délègue la recherche du bouton micro ou envoi natif. */
  findComposerMicButton(
    box: ParentNode | null,
    excludedBtn: Element | null = null
  ): HTMLElement | null {
    return ComposerUiHelper.findComposerMicButton(
      box,
      excludedBtn,
      this.tokenPillEl
    );
  }
  /** Compte les fichiers joints manuellement dans le compositeur. */
  trackManualAttachments(): void {
    const noDoc = !this.budget
      || typeof document === "undefined"
      || this.manualFileListenerBound
      || typeof document.addEventListener !== "function";
    if (noDoc) return;
    this.manualFileListenerBound = true;
    document.addEventListener("change", (ev) => {
      const inp = ev?.target as HTMLInputElement | null;
      const isFile = inp?.tagName === "INPUT"
        && inp.type === "file"
        && Boolean(inp.files?.length);
      if (!isFile || !inp.files) return;
      for (const f of Array.from(inp.files)) {
        if (f?.name && f.name === this.chat?.pendingAttachmentName) continue;
        const key = `input:${f?.name || "file"}:${f?.size || 0}`;
        this.budget?.recordManualAttachment?.(key, Number(f?.size || 0));
      }
      this.syncTokenPillDisplay();
    }, true);
  }

  /** Applique la teinte progressive sur le conteneur du compositeur. */
  applyComposerTint(composerBox: HTMLElement | null, level = "pass"): void {
    ComposerUiHelper.applyComposerTint(this, composerBox, level);
  }

  /** Positionne la pastille budget à droite près du micro. */
  mountBudgetPillNearMic(
    composerBox: HTMLElement | null,
    pillEl: HTMLElement | null,
    plusBtn: Element | null = null
  ): void {
    ComposerUiHelper.mountBudgetPillNearMic(
      this,
      composerBox,
      pillEl,
      plusBtn
    );
  }

  /** Insère le groupe de boutons rapides à droite du + sur la barre. */
  insertQuickGroupNearPlus(
    box: HTMLElement,
    plusBtn: HTMLElement,
    inputEl: Element | null
  ): void {
    ComposerUiHelper.insertQuickGroupNearPlus(
      this.groupEl,
      box,
      plusBtn,
      inputEl
    );
  }

  /** Localise le conteneur global du compositeur. */
  findFullComposerBox(
    inputEl: HTMLElement
  ): { box: HTMLElement; plusBtn: HTMLElement } | null {
    let box = inputEl.parentElement;
    let firstWithPlus: { box: HTMLElement; plusBtn: HTMLElement } | null = null;
    const stopTags = ["BODY", "HTML", "MAIN", "ARTICLE"];
    const turnSel = [
      "[data-scope-id='turn']",
      "[data-aim-turn]",
      "[data-turn-id]",
      ".ds-message",
      ".ds-markdown",
    ].join(", ");
    for (let depth = 0; depth < 9 && box; depth++) {
      if (stopTags.includes(String(box.tagName || "").toUpperCase())) break;
      if (box.querySelector?.(turnSel)) break;
      const plusBtn = this.findComposerAttachButton(box, inputEl);
      if (plusBtn && box.contains(plusBtn) && box.contains(inputEl)) {
        if (!firstWithPlus) firstWithPlus = { box, plusBtn };
        const hasRight = this.findComposerMicButton(box, plusBtn)
          || this.getNativeComposerButtons(box).filter(
            (b) => b !== plusBtn && !b.contains?.(plusBtn)
          ).length >= 1;
        if (hasRight) return { box, plusBtn };
      }
      box = box.parentElement;
    }
    return firstWithPlus;
  }

  /** Monte les boutons rapides, teinte le compositeur et place la pastille. */
  mount(
    externalPill: HTMLElement | null = null,
    explicitLevel: string | null = null
  ): void {
    document.querySelectorAll(".gmc-composer-quick-group").forEach((el) => {
      if (el !== this.groupEl) el.remove?.();
    });
    const pillEl = externalPill || this.tokenPillEl;
    if (!this.hasStartedConversation()) {
      this.groupEl.remove?.();
      pillEl?.remove?.();
      return;
    }
    this.groupEl.style.display = "inline-flex";
    const inputEl = this.chat.findChatInputElement();
    if (!inputEl || !this.isBottomComposer(inputEl)) {
      this.attachToFloatingBar();
      return;
    }
    const found = this.findFullComposerBox(inputEl);
    if (found?.plusBtn?.parentElement && found.box.contains(found.plusBtn)) {
      this.trackManualAttachments();
      const lvl = this.syncTokenPillDisplay(explicitLevel);
      if (externalPill && externalPill !== this.tokenPillEl) {
        externalPill.textContent = this.tokenPillEl.textContent;
        externalPill.title = this.tokenPillEl.title;
      }
      this.applyComposerTint(found.box, lvl);
      this.mountBudgetPillNearMic(found.box, pillEl, found.plusBtn);
      this.insertQuickGroupNearPlus(found.box, found.plusBtn, inputEl);
      return;
    }
    this.attachToFloatingBar();
  }
}

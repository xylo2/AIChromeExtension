// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { TokenBadgeState } from "../budget/token_budget";
import type { ComposerUiTarget } from "./composer_ui_helper";
import { ComposerUiHelper } from "./composer_ui_helper";

/** Contrat minimal de l'injecteur de chat attendu par ComposerQuickButtonsManager. */
export interface ComposerChatTarget {
  findChatInputElement(): HTMLElement | null;
}

/** Contrat minimal du gestionnaire de budget pour la pastille tokens. */
export interface ComposerBudgetTarget {
  formatBadgeState(): TokenBadgeState;
  recordManualAttachment?(attachId: string, byteSize?: number): void;
}

/** Positionnement des boutons rapides, de la pastille tokens et teinte du champ. */
export class ComposerQuickButtonsManager implements ComposerUiTarget {
  readonly chat: ComposerChatTarget;
  readonly budget: ComposerBudgetTarget | null;
  tintedComposerEl: HTMLElement | null = null;
  manualFileListenerBound = false;
  readonly groupEl: HTMLDivElement;
  readonly tokenPillEl: HTMLButtonElement;

  private readonly EXCUSES = [
    "Ça marchait pourtant sur ma branche avant le rebase quantique.",
    "Ce n'est pas un bug, c'est une fonctionnalité non documentée.",
    "Le cache du presse-papiers a décidé de prendre sa pause café.",
    "Les rayons cosmiques ont dû inverser un bit dans le worker.",
    "C'est un comportement nominal sous alignement de Saturne.",
    "Chez moi ça compile, le problème vient de la gravité locale.",
  ];

  constructor(
    chatInjector: ComposerChatTarget,
    tokenBudget: ComposerBudgetTarget | null = null
  ) {
    this.chat = chatInjector;
    this.budget = tokenBudget;
    this.groupEl = document.createElement("div");
    this.groupEl.className = "gmc-composer-quick-group";
    this.tokenPillEl = document.createElement("button");
    this.tokenPillEl.type = "button";
    this.tokenPillEl.className = "gmc-budget-pill";
    this.tokenPillEl.textContent = "📊 0 / 1M tok";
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

  /** Compte les fichiers joints par sélecteur ou collage Ctrl+V. */
  trackManualAttachments(): void {
    const noDoc = !this.budget
      || typeof document === "undefined"
      || this.manualFileListenerBound
      || typeof document.addEventListener !== "function";
    if (noDoc) return;
    this.manualFileListenerBound = true;
    const recordFiles = (files: FileList | File[], prefix: string): void => {
      for (const f of Array.from(files)) {
        const key = `${prefix}:${f?.name || "file"}:${f?.size || 0}`;
        this.budget?.recordManualAttachment?.(key, Number(f?.size || 0));
      }
      const lvl = this.syncTokenPillDisplay();
      ComposerUiHelper.applyComposerTint(this, this.tintedComposerEl, lvl);
    };
    document.addEventListener("change", (ev) => {
      const inp = ev?.target as HTMLInputElement | null;
      if (inp?.tagName === "INPUT" && inp.type === "file" && inp.files?.length) {
        recordFiles(inp.files, "input");
      }
    }, true);
    document.addEventListener("paste", (ev) => {
      const clipFiles = (ev as ClipboardEvent)?.clipboardData?.files;
      if (clipFiles?.length) {
        recordFiles(clipFiles, "paste");
      }
    }, true);
  }

  /** Vérifie que le champ appartient au compositeur principal du chat. */
  isBottomComposer(inputEl: HTMLElement | null): boolean {
    if (!inputEl || inputEl.closest('form[action="/search"], [role="search"]')) {
      return false;
    }
    if (typeof inputEl.getBoundingClientRect !== "function") {
      return true;
    }
    return inputEl.getBoundingClientRect().height > 0;
  }
  /** Localise le conteneur global du compositeur et son bouton + éventuel. */
  findFullComposerBox(
    inputEl: HTMLElement
  ): { box: HTMLElement; plusBtn: HTMLElement | null } | null {
    const richHost = inputEl.closest?.("rich-textarea") as HTMLElement | null;
    let box = (richHost || inputEl).parentElement;
    let fallbackBox: { box: HTMLElement; plusBtn: HTMLElement | null } | null = null;
    const stopTags = ["BODY", "HTML", "MAIN", "ARTICLE"];
    const turnSel = "[data-scope-id='turn'], [data-aim-turn], .ds-message," +
      " .ds-markdown";

    for (let depth = 0; depth < 9 && box; depth++) {
      if (stopTags.includes(String(box.tagName || "").toUpperCase())) break;
      if (box.querySelector?.(turnSel)) break;

      const plusBtn = ComposerUiHelper.findComposerAttachButton(box, inputEl, null);
      if (plusBtn && box.contains(plusBtn) && box.contains(inputEl)) {
        return { box, plusBtn };
      }
      if (!fallbackBox && box.contains(inputEl)) {
        fallbackBox = { box, plusBtn: null };
      }
      box = box.parentElement;
    }
    return fallbackBox;
  }

  /** Monte le groupe rapide, teinte le champ et place la pastille de tokens. */
  mount(): void {
    document.querySelectorAll(".gmc-composer-quick-group").forEach((el) => {
      if (el !== this.groupEl) el.remove?.();
    });
    const inputEl = this.chat.findChatInputElement();
    if (!inputEl || !this.isBottomComposer(inputEl)) {
      return;
    }
    const found = this.findFullComposerBox(inputEl);
    if (found) {
      this.groupEl.style.display = "inline-flex";
      if (this.budget) {
        this.trackManualAttachments();
        const lvl = this.syncTokenPillDisplay();
        ComposerUiHelper.applyComposerTint(this, found.box, lvl);
        ComposerUiHelper.mountBudgetPillNearMic(
          this,
          found.box,
          this.tokenPillEl,
          found.plusBtn
        );
      }
      ComposerUiHelper.insertQuickGroupNearPlus(
        this.groupEl,
        found.box,
        found.plusBtn,
        inputEl
      );
    }
  }
}

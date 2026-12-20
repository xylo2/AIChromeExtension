// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { ComposerUiTarget } from "./composer_ui_helper";
import { ComposerUiHelper } from "./composer_ui_helper";

/** Contrat minimal de l'injecteur de chat attendu par ComposerQuickButtonsManager. */
export interface ComposerChatTarget {
  findChatInputElement(): HTMLElement | null;
}

/** Positionnement du groupe de boutons rapides dans le compositeur. */
export class ComposerQuickButtonsManager implements ComposerUiTarget {
  readonly chat: ComposerChatTarget;
  readonly tintedComposerEl: HTMLElement | null = null;
  readonly tokenPillEl: HTMLElement = document.createElement("span");
  readonly groupEl: HTMLDivElement;

  private readonly EXCUSES = [
    "Ça marchait pourtant sur ma branche avant le rebase quantique.",
    "Ce n'est pas un bug, c'est une fonctionnalité non documentée.",
    "Le cache du presse-papiers a décidé de prendre sa pause café.",
    "Les rayons cosmiques ont dû inverser un bit dans le worker.",
    "C'est un comportement nominal sous alignement de Saturne.",
    "Chez moi ça compile, le problème vient de la gravité locale.",
  ];

  constructor(chatInjector: ComposerChatTarget) {
    this.chat = chatInjector;
    this.groupEl = document.createElement("div");
    this.groupEl.className = "gmc-composer-quick-group";
  }

  /** Tire aléatoirement une excuse humoristique de développeur. */
  pickExcuse(): string {
    const idx = Math.floor(Math.random() * this.EXCUSES.length);
    return this.EXCUSES[idx] || this.EXCUSES[0]!;
  }

  /** Vérifie que le champ appartient au compositeur principal du chat. */
  isBottomComposer(inputEl: HTMLElement | null): boolean {
    if (!inputEl || inputEl.closest('form[action="/search"], [role="search"]')) {
      return false;
    }
    if (inputEl.closest("form.composer-box, .composer-box")) {
      return true;
    }
    if (typeof inputEl.getBoundingClientRect !== "function") {
      return true;
    }
    const rect = inputEl.getBoundingClientRect();
    const viewH = window.innerHeight || 0;
    return rect.height > 0 && (viewH === 0 || rect.top >= viewH * 0.45);
  }
  /** Localise le conteneur global du compositeur et son bouton + éventuel. */
  findFullComposerBox(
    inputEl: HTMLElement
  ): { box: HTMLElement; plusBtn: HTMLElement | null } | null {
    const richHost = inputEl.closest?.("rich-textarea") as HTMLElement | null;
    let box = (richHost || inputEl).parentElement;
    let fallbackBox: { box: HTMLElement; plusBtn: HTMLElement | null } | null = null;
    const stopTags = ["BODY", "HTML", "MAIN", "ARTICLE"];
    const turnSel = "[data-scope-id='turn'], [data-aim-turn], .ds-message, .ds-markdown";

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

  /** Monte le groupe de boutons rapides à droite du bouton + ou sous le champ. */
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
      ComposerUiHelper.insertQuickGroupNearPlus(
        this.groupEl,
        found.box,
        found.plusBtn,
        inputEl
      );
    }
  }
}

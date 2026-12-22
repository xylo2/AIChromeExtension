// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { TokenBudgetManager } from "./budget/token_budget";
import { ChatInjector } from "./composer/chat_injector";
import { ComposerQuickButtonsManager } from "./composer/composer_ui";
import { ComposerUiHelper } from "./composer/composer_ui_helper";
import { ConsignesMdLoader } from "./consignes_loader";

/** Monte les boutons rapides et la jauge de contexte près du champ. */
export class AssistantQuickBar {
  readonly chat = new ChatInjector();
  readonly budget = new TokenBudgetManager();
  readonly composer = new ComposerQuickButtonsManager(this.chat, this.budget);
  readonly consignes = new ConsignesMdLoader();
  private mounted = false;
  private enabled = true;

  /** Crée un bouton rapide stylisé. */
  private makeBtn(
    cls: string,
    label: string,
    onClick: (btn: HTMLButtonElement) => void
  ): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `gmc-composer-btn ${cls}`;
    btn.textContent = label;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick(btn);
    });
    return btn;
  }

  /** Insère un prompt dans le chat et actualise la jauge de contexte. */
  private sendTrackedPrompt(prompt: string, autoSubmit: boolean): boolean {
    const ok = this.chat.insertPrompt(prompt, autoSubmit);
    if (ok && autoSubmit) {
      this.budget.recordPayload(prompt);
      this.composer.syncTokenPillDisplay();
    }
    return ok;
  }

  /** Initialise les boutons rapides, le clic pastille et la fermeture menu. */
  private setupButtons(): void {
    if (this.mounted) {
      return;
    }
    this.mounted = true;

    const yesBtn = this.makeBtn("gmc-quick-yes-btn", "Oui", () => {
      this.sendTrackedPrompt("Oui", true);
    });
    const nextBtn = this.makeBtn("gmc-quick-next-btn", "Continue", () => {
      this.sendTrackedPrompt("Continue", true);
    });
    const consBtn = this.makeBtn("gmc-composer-consignes", "💡 Consignes ▾", (b) => {
      void this.consignes.toggleMenu(b, (t, auto) => this.sendTrackedPrompt(t, auto));
    });
    const excBtn = this.makeBtn("gmc-composer-excuse", "😅 Excuse", () => {
      this.sendTrackedPrompt(this.composer.pickExcuse(), false);
    });

    this.composer.tokenPillEl.addEventListener("click", (e) => {
      e.stopPropagation();
      const prompt = this.budget.buildVerificationPrompt();
      this.sendTrackedPrompt(prompt, true);
    });

    this.composer.groupEl.append(yesBtn, nextBtn, consBtn, excBtn);
    document.addEventListener?.("click", (e) => {
      if (e.target !== consBtn) {
        this.consignes.closeMenu();
      }
    });
  }

  /** Monte ou met à jour la barre rapide et la jauge de contexte. */
  mount(): void {
    if (!this.enabled) {
      return;
    }
    this.setupButtons();
    this.budget.syncFromStorage(() => {
      if (this.enabled) {
        this.composer.mount();
      }
    });
    this.composer.mount();
  }

  /** Réactive et affiche immédiatement les boutons et la jauge de contexte. */
  enable(): void {
    this.enabled = true;
    this.mount();
  }

  /** Verrouille et retire les boutons, la jauge, la file et la teinte. */
  unmount(): void {
    this.enabled = false;
    this.consignes.closeMenu();
    this.chat.promptQueue.clearQueue();
    this.composer.groupEl.remove();
    this.composer.tokenPillEl.remove();
    ComposerUiHelper.applyComposerTint(this.composer, null);
    document
      .querySelectorAll(".gmc-composer-quick-group, .gmc-consignes-menu," +
        " .gmc-budget-pill")
      .forEach((el) => el.remove());
  }
}

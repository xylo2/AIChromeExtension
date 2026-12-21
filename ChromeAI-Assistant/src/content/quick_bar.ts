// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { ChatInjector } from "./composer/chat_injector";
import { ComposerQuickButtonsManager } from "./composer/composer_ui";
import { ConsignesMdLoader } from "./consignes_loader";

/** Monte les boutons rapides Oui, Continue, Consignes et Excuse près du champ. */
export class AssistantQuickBar {
  readonly chat = new ChatInjector();
  readonly composer = new ComposerQuickButtonsManager(this.chat);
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

  /** Initialise les 4 boutons rapides et la fermeture extérieure du menu. */
  private setupButtons(): void {
    if (this.mounted) {
      return;
    }
    this.mounted = true;

    const yesBtn = this.makeBtn("gmc-quick-yes-btn", "Oui", () => {
      this.chat.insertPrompt("Oui", true);
    });
    const nextBtn = this.makeBtn("gmc-quick-next-btn", "Continue", () => {
      this.chat.insertPrompt("Continue", true);
    });
    const consBtn = this.makeBtn("gmc-composer-consignes", "💡 Consignes ▾", (b) => {
      void this.consignes.toggleMenu(b, (t, auto) => this.chat.insertPrompt(t, auto));
    });
    const excBtn = this.makeBtn("gmc-composer-excuse", "😅 Excuse", () => {
      this.chat.insertPrompt(this.composer.pickExcuse(), false);
    });

    this.composer.groupEl.append(yesBtn, nextBtn, consBtn, excBtn);
    document.addEventListener?.("click", (e) => {
      if (e.target !== consBtn) {
        this.consignes.closeMenu();
      }
    });
  }

  /** Monte ou met à jour la barre rapide dans le compositeur. */
  mount(): void {
    if (!this.enabled) {
      return;
    }
    this.setupButtons();
    this.composer.mount();
  }

  /** Réactive et affiche immédiatement les boutons rapides dans la page. */
  enable(): void {
    this.enabled = true;
    this.mount();
  }

  /** Verrouille et retire tous les boutons rapides lors de la désactivation. */
  unmount(): void {
    this.enabled = false;
    this.consignes.closeMenu();
    this.composer.groupEl.remove();
    document
      .querySelectorAll(".gmc-composer-quick-group, .gmc-consignes-menu")
      .forEach((el) => el.remove());
  }
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Rendu DOM et interactions visuelles de la popup ChromeAI. */
class WatcherPopupView {
  /** Mémorise les identifiants des champs configurables. */
  constructor(configInputIds) {
    this.CONFIG_INPUT_IDS = configInputIds;
  }

  /** Retourne l'élément DOM correspondant à l'identifiant. */
  getEl(id) {
    return document.getElementById(id);
  }

  /** Garde les champs de configuration éditables à tout moment. */
  setConfigInputsLocked(locked) {
    const isLocked = Boolean(locked);
    for (const id of this.CONFIG_INPUT_IDS) {
      const el = this.getEl(id);
      if (el) {
        el.disabled = isLocked;
      }
    }
  }

  /** Affiche la commande PowerShell d'enregistrement natif. */
  showInstallHelp(installCommand) {
    const helpBox = this.getEl("installHelpBox");
    if (!helpBox) return;
    if (!installCommand) {
      helpBox.style.display = "none";
      return;
    }
    const cmdEl = this.getEl("installCommandText");
    if (cmdEl) cmdEl.textContent = installCommand;
    helpBox.style.display = "block";
  }

  /** Met à jour l'aide d'installation et l'état de la popup. */
  renderState(state) {
    const running = Boolean(state && state.running);
    this.setConfigInputsLocked(false);
    if (running) {
      this.showInstallHelp(null);
    } else if (state?.installCmd || state?.installCommand) {
      this.showInstallHelp(state.installCmd || state.installCommand);
    }
  }
}
window.GmcPopupView = WatcherPopupView;

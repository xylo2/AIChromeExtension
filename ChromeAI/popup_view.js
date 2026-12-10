// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Rendu DOM et interactions visuelles de la popup ChromeAI.
 */
class WatcherPopupView {
  /** Mémorise les identifiants des champs de configuration verrouillables de la popup. */
  constructor(configInputIds) {
    this.CONFIG_INPUT_IDS = configInputIds;
  }

  /** Raccourci retournant l'élément DOM correspondant à l'identifiant fourni. */
  getEl(id) { return document.getElementById(id); }

  /** Verrouille ou déverrouille les champs de configuration selon l'état d'exécution. */
  setConfigInputsLocked(locked) {
    const isLocked = Boolean(locked);
    for (const id of this.CONFIG_INPUT_IDS) {
      const el = this.getEl(id);
      if (el) {
        el.disabled = isLocked;
        el.title = isLocked ? "Arrêtez watch_clipboard avant de modifier ce paramètre." : "";
      }
    }
  }

  /** Affiche ou masque l'encadré de message d'erreur dans la popup. */
  showError(msg) {
    const box = this.getEl("errText") || this.getEl("errorBox");
    if (!box) return;
    box.textContent = msg || "";
  }

  /** Affiche la commande PowerShell d'enregistrement de l'hôte natif si manquant. */
  showInstallHelp(installCommand) {
    const helpBox = this.getEl("installHelpBox");
    if (!helpBox) return;
    if (!installCommand) { helpBox.style.display = "none"; return; }
    const cmdEl = this.getEl("installCommandText");
    if (cmdEl) cmdEl.textContent = installCommand;
    helpBox.style.display = "block";
  }

  /** Met à jour les boutons Démarrer/Arrêter et l'aide d'installation selon l'état. */
  renderState(state) {
    const running = Boolean(state && state.running);
    this.setConfigInputsLocked(running);
    const startBtn = this.getEl("startBtn");
    const stopBtn = this.getEl("stopBtn");
    if (startBtn) startBtn.disabled = running;
    if (stopBtn) stopBtn.disabled = !running;
    if (running) {
      this.showInstallHelp(null);
    } else if (state?.installCmd || state?.installCommand) {
      this.showInstallHelp(state.installCmd || state.installCommand);
    }
  }
}
window.GmcPopupView = WatcherPopupView;

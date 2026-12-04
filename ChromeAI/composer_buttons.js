// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Compatibilité de chargement de ComposerQuickButtonsManager (délégué à composer_ui.js).
 */
if (!window.GmcComposerQuickButtonsManager) {
  class ComposerQuickButtonsFallback {
    /** Initialise l'état minimal des boutons rapides et d'action guidée. */
    constructor(chatInjector, bottomRow, exportBtn, tokenBudget = null) {
      this.chat = chatInjector;
      this.bottomRow = bottomRow;
      this.exportBtn = exportBtn;
      this.budget = tokenBudget;
      this.groupEl = document.createElement("div");
      this.groupEl.className = "gmc-composer-quick-group";
    }

    /** Détermine l'action prioritaire suggérée dans la barre de conversation (hors tests). */
    resolveGuidedAction({ watcherState, canCommitMsg }) {
      if (!watcherState?.running) return null;
      const rawEv = String(watcherState.lastEvent || "").trim();
      if (watcherState.hasSyntaxError || /^\[SYNTAXE\]/i.test(rawEv)) {
        return { id: "fix_syntax", label: "🚨 Corriger syntaxe", title: "Envoyer l'erreur de syntaxe à l'IA" };
      }
      if (/^\[(?:ATTENTE|BLOQU[EÉ])\]/i.test(rawEv)) return null;
      if (canCommitMsg) {
        return { id: "commit_msg", label: "💬 Générer commit", title: "Demander le message de commit à l'IA" };
      }
      return null;
    }

    /** Monte le groupe dans le DOM sans erreur si utilisé en mode autonome. */
    mount() {}
  }
  window.GmcComposerQuickButtonsManager = ComposerQuickButtonsFallback;
}

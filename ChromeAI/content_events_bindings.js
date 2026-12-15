// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Liaison des écouteurs DOM, raccourcis clavier et actions barre flottante.
 */
class ContentEventsBindingsHelper {
  /** Attache les bascules Auto-fix et Cycle ON/OFF et raccourcis clavier. */
  static bindAutoToggles(ctrl) {
    const { els, updateIndicators, blockManager, chatInjector } = ctrl.ctx;
    els.autoSyntaxBtn?.addEventListener("click", () => {
      if (!ctrl.auto) return;
      ctrl.auto.autoFixEnabled = !ctrl.auto.autoFixEnabled;
      ctrl.auto.resetSyntaxAttempts("");
      chrome.storage?.local?.set?.({ gmcAutoFix: ctrl.auto.autoFixEnabled });
      const hasErr = ctrl.auto.autoFixEnabled
        && ctrl.ctx.getWatcherState()?.hasSyntaxError;
      if (hasErr) ctrl.handleStateUpdate(ctrl.ctx.getWatcherState());
      updateIndicators?.();
    });
    els.autoTestBtn?.addEventListener("click", () => {
      if (!ctrl.auto) return;
      ctrl.auto.autoCycleEnabled = !ctrl.auto.autoCycleEnabled;
      if (ctrl.auto.cycle) {
        ctrl.auto.cycle.lastRedBlockSig = "";
        ctrl.auto.cycle.lastPromptSig = "";
      }
      chrome.storage?.local?.set?.({ gmcAutoCycle: ctrl.auto.autoCycleEnabled });
      ctrl.syncToggleButtons();
      if (ctrl.auto.autoCycleEnabled) ctrl.processScannedBlocks();
    });
    document.addEventListener("keydown", (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === "p") {
        e.preventDefault();
        blockManager.copyAndPurgeAll();
      } else if (k === "s") {
        e.preventDefault();
        blockManager.resetAutoSuiteQuota();
        chatInjector.insertPrompt("Continue", true);
      } else if (k === "t" && !els.testsBtn?.disabled) {
        e.preventDefault();
        els.testsBtn?.click();
      }
    });
  }

  /** Attache les écouteurs rapides du compositeur (Oui, Continue, Consignes). */
  static bindComposerQuickButtons(ctrl) {
    const { els, blockManager, chatInjector, promptTemplates } = ctrl.ctx;
    els.yesBtn?.addEventListener("click", () => {
      blockManager.resetAutoSuiteQuota();
      chatInjector.insertPrompt("Oui", true);
    });
    els.nextBtn?.addEventListener("click", () => {
      blockManager.resetAutoSuiteQuota();
      chatInjector.insertPrompt("Continue", true);
    });
    els.consignesBtn?.addEventListener("click", (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();
      promptTemplates?.toggleMenu?.(els.consignesBtn, chatInjector);
    });
    document.addEventListener?.("click", (e) => {
      const outside = promptTemplates?.menuEl
        && !promptTemplates.menuEl.contains(e.target)
        && e.target !== els.consignesBtn;
      if (outside) promptTemplates.closeMenu();
    });
    els.excuseBtn?.addEventListener("click", () => {
      chatInjector.insertPrompt(ctrl.ctx.composerUi.pickExcuse(), false);
    });
  }

  /** Attache les écouteurs projet, statut, panels et build. */
  static bindProjectAndPanelButtons(ctrl) {
    const { els, blockManager, testActions, eventHistoryPanel } = ctrl.ctx;
    els.projectSelect?.addEventListener("change", () => {
      ctrl.switchActiveProject(els.projectSelect.value);
    });
    els.budgetPill?.addEventListener("click", () => ctrl.verifyTokenEstimateWithAi());
    els.newChatBtn?.addEventListener("click", () => ctrl.openFreshChat());
    els.guidedBtn?.addEventListener("click", () => ctrl.executeGuidedAction());
    els.statusPill?.addEventListener("click", () => ctrl.startWatcherFromPill());
    els.commitMsgBtn?.addEventListener("click", () => ctrl.triggerCommitMessageRequest());
    els.eventPill?.addEventListener("click", (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();
      eventHistoryPanel?.toggle(() => ctrl.ctx.getWatcherState());
    });
    els.gitBtn?.addEventListener("click", (e) => ctrl.openGitStatusPanel(e));
    els.todoBtn?.addEventListener("click", (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();
      ctrl.toggleTodoPanel();
    });
    els.buildBtn?.addEventListener("click", () => ctrl.buildRunner?.trigger());
    els.buildLogBtn?.addEventListener("click", () => {
      ctrl.buildRunner?.ensurePanel()?.toggle();
    });
    els.exportBtn?.addEventListener("click", () => ctrl.openExportMenu());
    els.testLogBtn?.addEventListener("click", () => testActions.panel.toggle());
    els.purgeBtn?.addEventListener("click", () => blockManager.purgeAll());
  }

  /** Installe tous les écouteurs d'événements du contrôleur. */
  static bindAll(ctrl) {
    ContentEventsBindingsHelper.bindAutoToggles(ctrl);
    ContentEventsBindingsHelper.bindComposerQuickButtons(ctrl);
    ContentEventsBindingsHelper.bindProjectAndPanelButtons(ctrl);
  }
}
window.GmcContentEventsBindingsHelper = ContentEventsBindingsHelper;

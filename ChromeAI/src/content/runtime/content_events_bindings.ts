// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { FloatingBarControls } from "../ui/floating_bar_ui";

/** Contrat minimal attendu de ContentEventsController par ContentEventsBindingsHelper. */
export interface EventsBindingsControllerTarget {
  auto?: {
    autoFixEnabled: boolean;
    autoCycleEnabled: boolean;
    cycle?: { lastRedBlockSig: string; lastPromptSig: string } | null;
    resetSyntaxAttempts(evSig: string): void;
  } | null;
  buildRunner?: {
    trigger(): void;
    ensurePanel(): { toggle(): void };
  } | null;
  ctx: {
    els: Partial<FloatingBarControls>;
    updateIndicators?: () => void;
    getWatcherState?: () => { hasSyntaxError?: boolean } | null;
    blockManager: {
      copyAndPurgeAll(): unknown;
      purgeAll(): void;
      resetAutoSuiteQuota(): void;
    };
    chatInjector: {
      insertPrompt(prompt: string, autoSubmit?: boolean): boolean;
    };
    promptTemplates?: {
      menuEl: HTMLElement | null;
      toggleMenu(anchorEl: Element | null, chatInjector: unknown): void;
      closeMenu(): void;
    } | null;
    composerUi: { pickExcuse(): string };
    testActions: { panel: { toggle(): void } };
    eventHistoryPanel?: {
      toggle(getWatcherState: () => unknown): void;
    } | null;
  };
  handleStateUpdate(nextState: Record<string, unknown>): void;
  syncToggleButtons(): void;
  processScannedBlocks(): void;
  switchActiveProject(nextProject: string): void;
  verifyTokenEstimateWithAi(): void;
  openFreshChat(): void;
  executeGuidedAction(): void;
  startWatcherFromPill(): void;
  triggerCommitMessageRequest(): void;
  openGitStatusPanel(ev?: Event): void;
  toggleTodoPanel(): void;
  openExportMenu(): void;
}

/**
 * Liaison des écouteurs DOM, raccourcis clavier et actions barre flottante.
 */
export class ContentEventsBindingsHelper {
  /** Attache les bascules Auto-fix et Cycle ON/OFF et raccourcis clavier. */
  static bindAutoToggles(ctrl: EventsBindingsControllerTarget): void {
    const { els, updateIndicators, blockManager, chatInjector } = ctrl.ctx;
    els.autoSyntaxBtn?.addEventListener("click", () => {
      if (!ctrl.auto) return;
      ctrl.auto.autoFixEnabled = !ctrl.auto.autoFixEnabled;
      ctrl.auto.resetSyntaxAttempts("");
      chrome.storage?.local?.set?.({ gmcAutoFix: ctrl.auto.autoFixEnabled });
      const st = ctrl.ctx.getWatcherState?.();
      const hasErr = Boolean(ctrl.auto.autoFixEnabled && st?.hasSyntaxError);
      if (hasErr && st) ctrl.handleStateUpdate(st as Record<string, unknown>);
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
    document.addEventListener("keydown", (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === "p") {
        e.preventDefault();
        void blockManager.copyAndPurgeAll();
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
  static bindComposerQuickButtons(ctrl: EventsBindingsControllerTarget): void {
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
      promptTemplates?.toggleMenu?.(els.consignesBtn || null, chatInjector);
    });
    document.addEventListener?.("click", (e) => {
      const outside = Boolean(
        promptTemplates?.menuEl
        && !promptTemplates.menuEl.contains(e.target as Node)
        && e.target !== els.consignesBtn
      );
      if (outside) promptTemplates?.closeMenu();
    });
    els.excuseBtn?.addEventListener("click", () => {
      chatInjector.insertPrompt(ctrl.ctx.composerUi.pickExcuse(), false);
    });
  }

  /** Attache les écouteurs projet, statut, panels et build. */
  static bindProjectAndPanelButtons(ctrl: EventsBindingsControllerTarget): void {
    const { els, blockManager, testActions, eventHistoryPanel } = ctrl.ctx;
    els.projectSelect?.addEventListener("change", () => {
      ctrl.switchActiveProject(els.projectSelect?.value || "");
    });
    els.budgetPill?.addEventListener("click", () => ctrl.verifyTokenEstimateWithAi());
    els.newChatBtn?.addEventListener("click", () => ctrl.openFreshChat());
    els.guidedBtn?.addEventListener("click", () => ctrl.executeGuidedAction());
    els.statusPill?.addEventListener("click", () => ctrl.startWatcherFromPill());
    els.commitMsgBtn?.addEventListener("click", () => ctrl.triggerCommitMessageRequest());
    els.eventPill?.addEventListener("click", (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();
      eventHistoryPanel?.toggle(() => ctrl.ctx.getWatcherState?.());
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
  static bindAll(ctrl: EventsBindingsControllerTarget): void {
    ContentEventsBindingsHelper.bindAutoToggles(ctrl);
    ContentEventsBindingsHelper.bindComposerQuickButtons(ctrl);
    ContentEventsBindingsHelper.bindProjectAndPanelButtons(ctrl);
  }
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { ContentAutomationHelper } from "../automation/content_automation";
import { BuildPackageRunner } from "../tests/build_package_runner";
import type { EventsBindingsControllerTarget } from "./content_events_bindings";
import { ContentEventsBindingsHelper } from "./content_events_bindings";
import { WatcherStartDialogHelper } from "./watcher_start_dialog";

/** Contexte complet transmis à ContentEventsController. */
export type ContentEventsContext = Omit<
  EventsBindingsControllerTarget["ctx"],
  "getWatcherState" | "updateIndicators"
> & {
  gitManager: {
    open(entries: Array<{ status: string; path: string }>, projectName?: string): void;
    buildCommitMessageOnlyPrompt(ctxFilename?: string): string;
    requestCommitMessageWithContext?: (
      sendBgMessage: unknown,
      onPrepared: ((prompt: string, ctxBody: string) => void) | null,
      explicitProject: string | null,
      triggerBtn: HTMLButtonElement | null
    ) => void;
    uiHelper?: { buildFreshChatUrl?: (href: string) => string };
  };
  exportMenu: {
    menuEl: HTMLElement | null;
    close(): void;
    toggle(
      onSelect: (mode: string, subpaths: string[], extras?: string[]) => void,
      folders: string[],
      projectName: string,
      extras: unknown[]
    ): void;
  } | null;
  todoPanel?: {
    panelEl: HTMLElement | null;
    close(): void;
    open(filename: string, content: string, projectName: string, files: unknown): void;
  } | null;
  testActions: EventsBindingsControllerTarget["ctx"]["testActions"] & {
    lastFailedTests?: string[];
    onAutoTestResult?: ((passed: boolean) => boolean) | null;
    resetTestsButton?: () => void;
  };
  tokenBudget?: {
    recordPayload?: (text: string) => void;
    buildVerificationPrompt?: () => string;
  } | null;
  fileRequestDetector?: {
    scanLastTurn?: (running: boolean) => void;
  } | null;
  sendBgMessage: (msg: Record<string, unknown>, cb: (res?: Record<string, unknown>) => void) => void;
  setBtnState: (btn: HTMLButtonElement | null, state: string | null, label: string) => void;
  triggerProjectExport: (mode: string, subpaths: string[], extras?: string[]) => void;
  updateIndicators: () => void;
  getWatcherState: () => Record<string, unknown> | null;
  setWatcherState: (st: Record<string, unknown>) => void;
  persistTabProject?: (proj: string) => void;
  isStarting: () => boolean;
  setStarting: (v: boolean) => void;
  canRequestCommitMsg?: () => boolean;
  clearCommitMsgFlag?: () => void;
  getGuidedActionId?: () => string;
};

/**
 * Écouteurs DOM, raccourcis clavier, actions projet, Git, TODO et build.
 * Note : envoi de « Continue » (jamais « Suite » seul).
 */
export class ContentEventsController implements EventsBindingsControllerTarget {
  readonly ctx: ContentEventsContext;
  readonly auto: ContentAutomationHelper;
  readonly buildRunner: BuildPackageRunner;
  wasWatcherRunning = false;
  isOpeningTodo = false;

  constructor(ctx: ContentEventsContext) {
    this.ctx = ctx;
    this.auto = new ContentAutomationHelper(ctx as never);
    if (this.ctx?.testActions && this.auto?.cycle) {
      this.ctx.testActions.onAutoTestResult = (passed) => (
        this.auto.cycle.onAutoTestRunResult(passed)
      );
    }
    this.buildRunner = new BuildPackageRunner(
      ctx as never,
      () => this.getSelectedProject()
    );
  }

  /** Retourne le nom du sous-projet actif dans l'interface web. */
  getSelectedProject(): string {
    const selVal = this.ctx.els?.projectSelect?.value;
    if (typeof selVal === "string") return selVal.trim();
    const activeProj = this.ctx.getWatcherState?.()?.activeProject || "";
    return String(activeProj).trim();
  }

  /** Indique si l'auto-fix prend déjà en charge l'erreur courante. */
  isAutoFixHandlingCurrentError(): boolean {
    return this.auto.isHandlingCurrentError();
  }

  /** Synchronise le texte, aria-pressed et les classes CSS des bascules. */
  syncToggleButtons(): void {
    this.auto.syncToggleButtons();
  }

  /** Évalue les blocs scannés lorsque le cycle automatique est actif. */
  processScannedBlocks(): void {
    this.auto.processScannedBlocks(this.ctx.blockManager as never);
  }

  /** Exécute la demande de message de commit avec diff + documentation. */
  triggerCommitMessageRequest(): void {
    const {
      els,
      blockManager,
      chatInjector,
      gitManager,
      tokenBudget,
      sendBgMessage,
    } = this.ctx;
    const commitBtn = els?.commitMsgBtn || null;
    /** Réinitialise le quota, comptabilise les tokens et efface le flag. */
    const onPrepared = (prompt: string, ctxBody: string) => {
      blockManager?.resetAutoSuiteQuota?.();
      const fullTxt = prompt + (ctxBody ? "\n" + ctxBody : "");
      tokenBudget?.recordPayload?.(fullTxt);
      setTimeout(() => this.ctx.clearCommitMsgFlag?.(), commitBtn ? 2050 : 0);
    };
    if (typeof gitManager?.requestCommitMessageWithContext === "function") {
      gitManager.requestCommitMessageWithContext(
        sendBgMessage,
        onPrepared,
        this.getSelectedProject(),
        commitBtn
      );
      return;
    }
    const msgPrompt = gitManager.buildCommitMessageOnlyPrompt();
    if (!msgPrompt) return;
    onPrepared(msgPrompt, "");
    chatInjector.insertPrompt(msgPrompt, true);
  }

  /** Exécute l'action contextuelle prioritaire affichée près du champ. */
  executeGuidedAction(): void {
    const actionId = typeof this.ctx.getGuidedActionId === "function"
      ? this.ctx.getGuidedActionId()
      : "";
    if (actionId === "fix_syntax") {
      const lastEv = String(this.ctx.getWatcherState()?.lastEvent || "");
      this.auto.resetSyntaxAttempts(lastEv);
      this.auto.sendSyntaxErrorToAi();
    } else if (actionId === "commit_msg") {
      this.triggerCommitMessageRequest();
    }
  }
  /** Demande à l'IA si l'estimation courante de tokens est correcte. */
  verifyTokenEstimateWithAi(): void {
    const {
      tokenBudget,
      chatInjector,
      blockManager,
      updateIndicators,
    } = this.ctx;
    const defaultPrompt = "Peux-tu me confirmer si l'estimation actuelle "
      + "de tokens utilisés dans notre discussion est correcte ?";
    const prompt = typeof tokenBudget?.buildVerificationPrompt === "function"
      ? tokenBudget.buildVerificationPrompt()
      : defaultPrompt;
    blockManager?.resetAutoSuiteQuota?.();
    tokenBudget?.recordPayload?.(prompt);
    chatInjector?.insertPrompt?.(prompt, true);
    updateIndicators?.();
  }

  /** Met à jour l'état du watcher sans écraser le choix Fix OFF. */
  handleStateUpdate(nextState: Record<string, unknown>): void {
    const isNowRunning = Boolean(nextState?.running);
    const shouldEnableFix = isNowRunning
      && !this.wasWatcherRunning
      && this.auto.autoFixEnabled !== false;
    if (shouldEnableFix) this.auto.enableAutoFixOnStart();
    this.wasWatcherRunning = isNowRunning;
    this.ctx.setWatcherState(nextState);
    this.ctx.updateIndicators?.();
    this.auto.evaluateState(nextState);
  }

  /** Ouvre une nouvelle conversation vierge après confirmation. */
  openFreshChat(): void {
    const confirmMsg = "Ouvrir un nouveau chat ?\n"
      + "La discussion actuelle sera perdue.";
    if (typeof window.confirm === "function" && !window.confirm(confirmMsg)) {
      return;
    }
    if (this.ctx.els.newChatBtn) {
      this.ctx.els.newChatBtn.disabled = true;
      this.ctx.els.newChatBtn.textContent = "⏳ Nouveau chat...";
    }
    chrome.storage?.local?.remove?.("pendingFreshExportAt");
    const buildUrl = this.ctx.gitManager?.uiHelper?.buildFreshChatUrl;
    window.location.href = buildUrl
      ? buildUrl(window.location.href)
      : "/search?udm=50";
  }

  /** Bascule le projet actif isolément et immédiatement pour cet onglet. */
  switchActiveProject(nextProject: string): void {
    const cleanProj = String(nextProject || "").trim();
    this.ctx.persistTabProject?.(cleanProj);
    this.ctx.todoPanel?.close?.();
    if (this.ctx.testActions) {
      this.ctx.testActions.lastFailedTests = [];
      this.ctx.testActions.resetTestsButton?.();
    }
    const prevState = this.ctx.getWatcherState?.() || {};
    this.handleStateUpdate({ ...prevState, activeProject: cleanProj });
    this.ctx.fileRequestDetector?.scanLastTurn?.(Boolean(prevState.running));
    this.ctx.sendBgMessage?.(
      { type: "REFRESH_STATUS", project: cleanProj },
      (st) => {
        if (st) {
          this.handleStateUpdate({ ...st, activeProject: cleanProj });
          this.ctx.fileRequestDetector?.scanLastTurn?.(Boolean(st.running));
        }
      }
    );
  }

  /** Ouvre ou ferme la popin TODO.md à onglets pour le projet sélectionné. */
  toggleTodoPanel(): void {
    const { els, todoPanel, sendBgMessage } = this.ctx;
    if (!todoPanel || todoPanel.panelEl) {
      todoPanel?.close?.();
      return;
    }
    if (this.isOpeningTodo) return;
    this.isOpeningTodo = true;
    const btn = els?.todoBtn || null;
    const origLabel = btn?.textContent || "📝 TODO";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "⏳ TODO...";
    }
    const proj = this.getSelectedProject();
    sendBgMessage({ type: "GET_TODO_FILE", project: proj }, (res) => {
      this.isOpeningTodo = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = origLabel;
      }
      if (res?.ok) {
        const fn = String(res.filename || "TODO.md");
        todoPanel.open(fn, String(res.content || ""), proj, res.files || null);
      }
    });
  }

  /** Ouvre la popin Git status du projet sélectionné. */
  openGitStatusPanel(_ev?: Event): void {
    const { gitManager, sendBgMessage } = this.ctx;
    const proj = this.getSelectedProject();
    sendBgMessage({ type: "GIT_STATUS", project: proj }, (res) => {
      const entries = res?.entries as Array<{ status: string; path: string }> | undefined;
      if (res?.ok && entries?.length) {
        gitManager.open(entries, proj);
      }
    });
  }

  /** Ouvre ou ferme le menu d'export du projet sélectionné. */
  openExportMenu(): void {
    const { exportMenu, sendBgMessage, triggerProjectExport } = this.ctx;
    const proj = this.getSelectedProject();
    if (!exportMenu) {
      triggerProjectExport("full", []);
      return;
    }
    if (exportMenu.menuEl) {
      exportMenu.close();
      return;
    }
    sendBgMessage({ type: "EXPORT_FOLDERS", project: proj }, (res) => {
      const folders = (res?.folders as string[]) || [];
      const extras = (res?.extras as unknown[]) || [];
      exportMenu.toggle(
        (m, sub, ext) => triggerProjectExport(m, sub, ext),
        folders,
        proj,
        extras
      );
    });
  }

  /** Délègue la popin d'erreur Native Messaging à WatcherStartDialogHelper. */
  static showStartErrorDialog(reply: Parameters<typeof WatcherStartDialogHelper.showStartErrorDialog>[0]): void {
    WatcherStartDialogHelper.showStartErrorDialog(reply);
  }

  /** Démarre le watcher local sur clic de la pastille OFF. */
  startWatcherFromPill(): void {
    WatcherStartDialogHelper.startFromPill(this);
  }

  /** Attache tous les écouteurs de clics de la barre flottante. */
  bindAll(): void {
    this.auto.loadPrefs();
    ContentEventsBindingsHelper.bindAll(this);
  }
}

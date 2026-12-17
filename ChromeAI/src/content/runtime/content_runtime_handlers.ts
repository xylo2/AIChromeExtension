// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { FloatingBarControls } from "../ui/floating_bar_ui";
import { FloatingBarUiHelper } from "../ui/floating_bar_ui";

/** Configuration complète partagée entre index.ts, bootstrap et handlers. */
export interface ContentRuntimeConfig {
  els: FloatingBarControls;
  floatingBar: HTMLDivElement;
  projectRow: HTMLDivElement;
  testsRow: HTMLDivElement;
  domRow: HTMLDivElement;
  blockManager: {
    scan(preExisting?: boolean): void;
    resetAutoSuiteQuota(): void;
    copyAndPurgeAll(isAutoCycle?: boolean): unknown;
    purgeAll(): void;
    trackedBlocks?: unknown[];
  };
  chatInjector: unknown;
  gitManager: { scanCommitBlocks(): void; close(): void };
  exportMenu: unknown;
  todoPanel: { close?: () => void } | null;
  testActions: {
    panel: { isRunning?: boolean; toggle(): void; fullReport?: string };
    invalidateOnNewFiles(): void;
    renderCoverageIndicator(): void;
    runSingleFileTest(fp: string): void;
  };
  composerUi: {
    groupEl: HTMLElement;
    mount(pill?: HTMLElement | null, lvl?: string | null): void;
    resolveGuidedAction(opts: {
      watcherState?: Record<string, unknown> | null;
      canCommitMsg?: boolean;
    }): { id: string } | null;
  };
  eventHistoryPanel: {
    close?: () => void;
    refresh?: (st: unknown) => void;
    toggle(getWatcherState: () => unknown): void;
  } | null;
  tokenBudget: { formatBadgeState(): { level: string } } | null;
  promptTemplates: {
    templates: Map<string, unknown> | unknown[];
    syncFromServer(proj?: unknown): void;
    closeMenu?(): void;
  } | null;
  svgPreview?: { scanStandaloneBlocks?(): void } | null;
  chunkSender?: {
    checkPendingFreshExport(): void;
    checkAutoNextChunk(): void;
    peekNextChunk(): unknown;
    triggerProjectExport(m: string, s: string[], e?: string[]): void;
    dispose(): void;
  } | null;
  fileRequestDetector?: {
    resetCache(): void;
    scanLastTurn(running: boolean): void;
    clearBar?(suppress?: boolean): void;
  } | null;
  eventsCtrl?: {
    handleStateUpdate(st: Record<string, unknown>): void;
    processScannedBlocks(): void;
    buildRunner?: { panel?: { fullReport?: string } };
    syncToggleButtons?: () => void;
  } | null;
  sendBgMessage: (msg: Record<string, unknown>, cb: (res?: Record<string, unknown>) => void) => void;
  setBtnState: (btn: HTMLButtonElement | null, state: string | null, label: string | null) => void;
  isAlive: () => boolean;
  readTabProject?: () => string | null;
  syncWorkspaceProjects: (force?: boolean) => void;
  resetWorkspaceProjects?: () => void;
  getWatcherState: () => Record<string, unknown>;
  setWatcherState: (st: Record<string, unknown>) => void;
  getHasInitialScanDone: () => boolean;
  setHasInitialScanDone: (v: boolean) => void;
  getLastDetectorProject: () => string;
  setLastDetectorProject: (p: string) => void;
  setEventsCtrl: (ctrl: ContentRuntimeConfig["eventsCtrl"]) => void;
  setRefreshState: (fn: () => void) => void;
  getRefreshState: () => () => void;
  isStarting: () => boolean;
  setStarting: (v: boolean) => void;
  canRequestCommitMsg: () => boolean;
  setCommitMsgFlag?: (v: boolean) => void;
  getGuidedActionId: () => string;
  setGuidedActionId: (id: string) => void;
  setUpdateIndicators?: (fn: () => void) => void;
  updateIndicators?: () => void;
  scanAll?: (preExisting?: boolean) => void;
  applyStateScopedToTab?: (incoming: Record<string, unknown>) => void;
  _lastPinnedSyncKey?: string;
}

/**
 * Gestionnaires d'état, barre minimale de repli et scan DOM pour content.ts.
 */
export class ContentRuntimeHandlersHelper {
  /** Crée une barre minimale de repli si besoin. */
  static createMinimalBar(): {
    floatingBar: HTMLDivElement;
    projectRow: HTMLDivElement;
    testsRow: HTMLDivElement;
    domRow: HTMLDivElement;
    els: FloatingBarControls;
  } {
    const mk = (tag: string, cls: string) => Object.assign(
      document.createElement(tag),
      { className: cls, style: { display: "none" } }
    );
    const els: Record<string, HTMLElement> = {
      projectSelect: mk("select", "gmc-project-select"),
    };
    const defs: Array<[string, string]> = [
      ["statusPill", "gmc-global-status-pill"],
      ["budgetPill", "gmc-budget-pill"],
      ["autoSyntaxBtn", "gmc-auto-syntax-btn"],
      ["autoTestBtn", "gmc-auto-test-btn"],
      ["newChatBtn", "gmc-new-chat-btn"],
      ["todoBtn", "gmc-todo-btn"],
      ["exportBtn", "gmc-export-btn"],
      ["buildBtn", "gmc-build-btn"],
      ["buildLogBtn", "gmc-build-log-btn"],
      ["gitBtn", "gmc-git-btn"],
      ["commitMsgBtn", "gmc-commit-msg-btn"],
      ["testsBtn", "gmc-tests-btn"],
      ["rerunFailedBtn", "gmc-rerun-failed-btn"],
      ["testLogBtn", "gmc-test-log-btn"],
      ["coverageBtn", "gmc-coverage-btn"],
      ["eventPill", "gmc-global-event-pill"],
      ["purgeBtn", "gmc-purge-all-btn"],
      ["guidedBtn", "gmc-guided-btn"],
      ["nextChunkBtn", "gmc-next-chunk-btn"],
      ["yesBtn", "gmc-yes-btn"],
      ["nextBtn", "gmc-next-btn"],
      ["consignesBtn", "gmc-composer-consignes"],
      ["excuseBtn", "gmc-composer-excuse"],
    ];
    for (const [k, cls] of defs) els[k] = mk("button", cls);
    return {
      floatingBar: mk("div", "gmc-floating-bar") as HTMLDivElement,
      projectRow: mk("div", "gmc-floating-row") as HTMLDivElement,
      testsRow: mk("div", "gmc-floating-row") as HTMLDivElement,
      domRow: mk("div", "gmc-floating-row") as HTMLDivElement,
      els: els as unknown as FloatingBarControls,
    };
  }

  /** Synchronise la visibilité principale de la barre flottante. */
  static syncBarState(cfg: ContentRuntimeConfig, st: Record<string, unknown>, _running: boolean): void {
    FloatingBarUiHelper.syncBarVisibility({
      floatingBar: cfg.floatingBar,
      els: cfg.els,
      watcherState: st,
      setBtnState: cfg.setBtnState,
      canRequestCommitMsg: cfg.canRequestCommitMsg(),
      todoPanel: cfg.todoPanel,
      testActions: cfg.testActions,
      eventsCtrl: cfg.eventsCtrl,
      eventHistoryPanel: cfg.eventHistoryPanel,
    });
  }

  /** Met à jour les modules dépendants de l'état actif ou hors ligne. */
  static syncDependentWidgets(
    cfg: ContentRuntimeConfig,
    st: Record<string, unknown>,
    running: boolean,
    curProj: string,
    budgetLvl: () => string
  ): void {
    cfg.syncWorkspaceProjects(false);
    if (running) {
      const tplSize = cfg.promptTemplates?.templates instanceof Map
        ? cfg.promptTemplates.templates.size
        : Array.isArray(cfg.promptTemplates?.templates) ? cfg.promptTemplates.templates.length : 0;
      if (tplSize === 0) cfg.promptTemplates?.syncFromServer(curProj);
      cfg.composerUi.mount(cfg.els.budgetPill, budgetLvl());
      cfg.chunkSender?.checkPendingFreshExport();
      cfg.chunkSender?.checkAutoNextChunk();
    } else {
      cfg.promptTemplates?.closeMenu?.();
      cfg.fileRequestDetector?.resetCache?.();
      cfg.composerUi.groupEl.remove?.();
      cfg.els.budgetPill?.remove?.();
    }
    const next = running ? cfg.chunkSender?.peekNextChunk() : null;
    cfg.els.nextChunkBtn.style.display = next ? "inline-flex" : "none";
    const guided = running
      ? cfg.composerUi.resolveGuidedAction({ watcherState: st, canCommitMsg: cfg.canRequestCommitMsg() })
      : null;
    cfg.setGuidedActionId(guided ? guided.id : "");
    cfg.els.guidedBtn.style.display = guided ? "inline-flex" : "none";
  }
  /** Déclenche le scan initial et la synchronisation projets au démarrage. */
  static scanIfNeeded(cfg: ContentRuntimeConfig, wasOff: boolean): void {
    const cur = cfg.getWatcherState();
    if (cur?.running && (wasOff || !cfg.getHasInitialScanDone())) {
      cfg.setHasInitialScanDone(true);
      cfg.syncWorkspaceProjects(true);
      cfg.promptTemplates?.syncFromServer?.(cur.activeProject);
      cfg.scanAll?.(true);
      setTimeout(() => cfg.scanAll?.(true), 800);
    }
  }

  /** Installe updateIndicators, scanAll et applyStateScopedToTab. */
  static attachRuntimeHandlers(cfg: ContentRuntimeConfig): void {
    const budgetLvl = () => (cfg.tokenBudget ? cfg.tokenBudget.formatBadgeState().level : "pass");
    const updateIndicators = () => {
      const st = cfg.getWatcherState();
      const running = Boolean(st?.running);
      const curProj = String(st?.activeProject || "").trim();
      if (curProj !== cfg.getLastDetectorProject()) {
        cfg.setLastDetectorProject(curProj);
        cfg.fileRequestDetector?.resetCache?.();
      }
      if (running) {
        cfg.setStarting(false);
        cfg.testActions.invalidateOnNewFiles();
      }
      ContentRuntimeHandlersHelper.syncBarState(cfg, st, running);
      ContentRuntimeHandlersHelper.syncDependentWidgets(cfg, st, running, curProj, budgetLvl);
    };
    cfg.updateIndicators = updateIndicators;
    cfg.setUpdateIndicators?.(updateIndicators);
    cfg.scanAll = (preExisting = false) => {
      if (!cfg.isAlive() || !cfg.getWatcherState()?.running) {
        updateIndicators();
        return;
      }
      cfg.composerUi.mount(cfg.els.budgetPill, budgetLvl());
      cfg.gitManager.scanCommitBlocks();
      cfg.blockManager.scan(preExisting);
      cfg.svgPreview?.scanStandaloneBlocks?.();
      cfg.fileRequestDetector?.scanLastTurn(true);
      if (!preExisting) cfg.eventsCtrl?.processScannedBlocks?.();
      updateIndicators();
    };
    cfg.applyStateScopedToTab = (incoming: Record<string, unknown>) => {
      if (!incoming) return;
      const prev = cfg.getWatcherState();
      const wasOff = !prev?.running;
      if (!incoming.running) cfg._lastPinnedSyncKey = "";
      const domSel = cfg.getHasInitialScanDone() ? String(cfg.els?.projectSelect?.value || "").trim() : "";
      const pinned = cfg.readTabProject ? cfg.readTabProject() : (domSel || null);
      const incProj = String(incoming.activeProject || "").trim();
      if (pinned !== null && incProj !== pinned) {
        cfg.setWatcherState({ ...prev, ...incoming, activeProject: pinned, hasGit: Boolean(prev.hasGit), hasTodo: Boolean(prev.hasTodo), hasRunTestsClip: Boolean(prev.hasRunTestsClip), hasBuildPackage: Boolean(prev.hasBuildPackage), hasExporter: Boolean(prev.hasExporter) });
        ContentRuntimeHandlersHelper.scanIfNeeded(cfg, wasOff);
        const key = `${pinned}|${incoming.running ? 1 : 0}`;
        if (incoming.running && cfg._lastPinnedSyncKey !== key) { cfg._lastPinnedSyncKey = key; cfg.getRefreshState?.()?.(); }
        return;
      }
      cfg._lastPinnedSyncKey = "";
      cfg.setWatcherState(incoming);
      ContentRuntimeHandlersHelper.scanIfNeeded(cfg, wasOff);
    };
  }
}

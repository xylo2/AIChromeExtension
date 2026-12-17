// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Point d'entrée unique du Content Script (pages IA).
 * Note : envoi de « Continue » (jamais « Suite » seul).
 */
import "./adapters/index";
import "./automation/content_automation";
import "./automation/cycle_action_runner";
import "./automation/cycle_automation";
import "./automation/cycle_directives";
import "./automation/cycle_quota_helper";
import "./blocks/block_ack_helper";
import "./blocks/block_ack_ui";
import "./blocks/block_controls_render";
import "./blocks/block_controls_ui";
import "./blocks/block_header_helper";
import "./blocks/block_purge_helper";
import "./blocks/block_verifier";
import "./blocks/suite_banner";
import "./blocks/suite_prompt_detector";
import "./blocks/turn_compactor";
import "./blocks/turn_group_renderer";
import "./blocks/turn_grouper";
import "./budget/token_budget_storage";
import "./composer/file_attacher_shield";
import "./composer/prompt_queue_ui";
import "./export/export_prompt_helper";
import "./git/git_commit_runner";
import "./git/git_commit_ui";
import "./git/git_push_ui_helper";
import "./git/git_scan_ui_helper";
import "./parser/file_request_bar_ui";
import "./parser/file_request_parser";
import "./parser/spill_heuristics";
import "./svg/svg_sanitizer";
import "./tests/build_package_runner";
import "./tests/test_actions_helper";
import "./tests/test_args_menu";
import "./tests/test_panel";
import "./tests/test_runner_launcher";
import "./ui/panel_drag_helper";
import "./ui/panel_resize_math";

import { CodeBlockManager } from "./blocks/block_manager";
import { TokenBudgetManager } from "./budget/token_budget";
import { ChatInjector } from "./composer/chat_injector";
import { ComposerQuickButtonsManager } from "./composer/composer_ui";
import { ExportChunkSenderManager } from "./export/export_chunk_sender";
import { ExportMenuManager } from "./export/export_menu";
import { GitPanelManager } from "./git/git_panel";
import { EventHistoryPanelManager } from "./panels/event_history_panel";
import { TodoPanelManager } from "./panels/todo_panel";
import { FileRequestDetectorManager } from "./parser/file_request_detector";
import { SpillDetector } from "./parser/spill_detector";
import { PromptTemplatesManager } from "./prompts/prompt_templates";
import { ContentBootstrapHelper } from "./runtime/content_bootstrap";
import type { ContentRuntimeConfig } from "./runtime/content_runtime_handlers";
import { WatcherStartDialogHelper } from "./runtime/watcher_start_dialog";
import { SvgPreviewManager } from "./svg/svg_preview";
import { TestActionsController } from "./tests/test_actions";
import { FloatingBarUiHelper } from "./ui/floating_bar_ui";

(() => {
  const win = window as unknown as {
    __gmcInitialized?: boolean;
    __gmcRuntimeId?: string | null;
  };
  const host = window.location.hostname;
  const supported = ContentBootstrapHelper.isSupportedHost(host);
  const isAlive = () => ContentBootstrapHelper.isRuntimeAlive();
  const curId = isAlive() ? String(chrome.runtime.id) : "";
  const alreadyLive = Boolean(
    win.__gmcInitialized === true
    && (!curId || win.__gmcRuntimeId === curId)
  );
  if (alreadyLive || !supported) return;
  ContentBootstrapHelper.resetPreviousRuntime(curId);

  const spillDetector = new SpillDetector();
  const chatInjector = new ChatInjector();
  const tokenBudget = new TokenBudgetManager();
  const exportMenu = new ExportMenuManager(tokenBudget);
  let canRequestCommitMsg = false;
  let isStartingWatcher = false;
  let guidedActionId = "";
  let eventsCtrl: ContentRuntimeConfig["eventsCtrl"] = null;
  let workspaceProjectsCache: string[] = [];
  let isFetchingProjects = false;
  let lastDetectorProject = "";
  let hasInitialScanDone = false;
  let watcherState: Record<string, unknown> = {
    running: false,
    targetDir: null,
    activeProject: WatcherStartDialogHelper.readTabProject() || "",
    hasRunTestsClip: false,
    hasExporter: false,
    hasBuildPackage: false,
    hasGit: false,
    hasTodo: false,
    hasSyntaxError: false,
    hasPathError: false,
    lastEvent: null,
    recentEvents: [],
  };
  let updateIndicators = () => {};
  let refreshState = () => {};
  const sendBgMessage = (
    payload: Record<string, unknown>,
    onDone: (res?: Record<string, unknown>) => void = () => {}
  ) => ContentBootstrapHelper.sendRuntimeMessage(payload, onDone);
  const setBtnState = (
    btn: HTMLButtonElement | null,
    stateClass: string | null,
    labelText: string | null = null
  ) => ContentBootstrapHelper.setBtnState(btn, stateClass, labelText);

  const promptTemplates = new PromptTemplatesManager(sendBgMessage as never);
  const gitManager = new GitPanelManager(
    spillDetector,
    chatInjector as never,
    (isVerify) => {
      canRequestCommitMsg = Boolean(isVerify);
      updateIndicators();
    },
    promptTemplates
  );
  const svgPreview = new SvgPreviewManager(spillDetector);
  const fileRequestDetector = new FileRequestDetectorManager(
    chatInjector as never,
    sendBgMessage as never,
    tokenBudget,
    () => String(watcherState.activeProject || ""),
    (nextProj) => (eventsCtrl as { switchActiveProject?: (p: string) => void } | null)?.switchActiveProject?.(nextProj)
  );
  const barLayout = FloatingBarUiHelper.buildBarElements();
  const { floatingBar, projectRow, testsRow, domRow, els } = barLayout;
  const composerUi = new ComposerQuickButtonsManager(
    chatInjector,
    projectRow,
    els.exportBtn,
    tokenBudget
  );
  FloatingBarUiHelper.attachQuickButtons(composerUi, els);
  const setSelectValue = (list: string[], activeProj: string) => {
    ContentBootstrapHelper.setSelectValue(els.projectSelect, list, activeProj);
  };
  setSelectValue([], String(watcherState.activeProject || ""));

  const syncWorkspaceProjects = (force = false) => {
    setSelectValue(workspaceProjectsCache, String(watcherState.activeProject || ""));
    if (!isAlive() || !watcherState?.running || isFetchingProjects) return;
    if (!force && workspaceProjectsCache.length > 0) return;
    isFetchingProjects = true;
    sendBgMessage({ type: "LIST_WORKSPACE_PROJECTS" }, (res) => {
      isFetchingProjects = false;
      if (res?.ok && Array.isArray(res.projects)) {
        workspaceProjectsCache = res.projects as string[];
      }
      setSelectValue(workspaceProjectsCache, String(watcherState.activeProject || ""));
    });
  };

  const chunkSender = new ExportChunkSenderManager({
    chatInjector: chatInjector as never,
    exportMenu,
    tokenBudget,
    sendBgMessage: sendBgMessage as never,
    setBtnState,
    exportBtn: els.exportBtn,
    getWatcherState: () => watcherState as never,
    isRuntimeAlive: isAlive,
    onUpdate: () => updateIndicators(),
  });
  els.nextChunkBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    chunkSender.sendNextChunk();
  });

  const testBtns = {
    testsBtn: els.testsBtn,
    rerunFailedBtn: els.rerunFailedBtn,
    coverageBtn: els.coverageBtn,
  };
  const testActions = new TestActionsController(
    chatInjector as never,
    sendBgMessage as never,
    setBtnState,
    testBtns,
    () => watcherState as never,
    () => updateIndicators(),
    tokenBudget,
    () => (eventsCtrl as { openGitStatusPanel?: () => void } | null)?.openGitStatusPanel?.()
  );
  const blockManager = new CodeBlockManager(
    spillDetector,
    chatInjector as never,
    () => {
      updateIndicators();
      setTimeout(() => {
        if (isAlive() && watcherState?.running) {
          const lvl = tokenBudget.formatBadgeState().level;
          composerUi.mount(els.budgetPill, lvl);
        }
      }, 80);
    },
    svgPreview,
    tokenBudget,
    () => (eventsCtrl as { auto?: { notifyManualBlockCopy?: () => void } } | null)?.auto?.notifyManualBlockCopy?.(),
    () => Boolean((eventsCtrl as { auto?: { autoCycleEnabled?: boolean } } | null)?.auto?.autoCycleEnabled)
  );
  const eventHistoryPanel = new EventHistoryPanelManager(
    chatInjector as never,
    sendBgMessage as never,
    tokenBudget,
    () => blockManager.resetAutoSuiteQuota(),
    (fp) => testActions.runSingleFileTest(fp)
  );
  blockManager.onRunFileTest = (fp) => testActions.runSingleFileTest(fp);
  const todoPanel = new TodoPanelManager(
    chatInjector as never,
    tokenBudget,
    () => blockManager.resetAutoSuiteQuota(),
    sendBgMessage as never
  );

  const runtimeState: ContentRuntimeConfig = {
    els,
    blockManager,
    chatInjector,
    gitManager,
    exportMenu,
    todoPanel,
    testActions,
    composerUi,
    eventHistoryPanel,
    tokenBudget,
    promptTemplates,
    sendBgMessage,
    setBtnState,
    chunkSender,
    floatingBar,
    projectRow,
    testsRow,
    domRow,
    fileRequestDetector,
    svgPreview,
    isAlive,
    readTabProject: WatcherStartDialogHelper.readTabProject,
    writeTabProject: WatcherStartDialogHelper.writeTabProject,
    syncWorkspaceProjects,
    getWatcherState: () => watcherState,
    setWatcherState: (st) => { watcherState = st; },
    getHasInitialScanDone: () => hasInitialScanDone,
    setHasInitialScanDone: (v) => { hasInitialScanDone = v; },
    getLastDetectorProject: () => lastDetectorProject,
    setLastDetectorProject: (p) => { lastDetectorProject = p; },
    resetWorkspaceProjects: () => { workspaceProjectsCache = []; },
    setEventsCtrl: (ctrl) => { eventsCtrl = ctrl; },
    setRefreshState: (fn) => { refreshState = fn; },
    getRefreshState: () => refreshState,
    isStarting: () => isStartingWatcher,
    setStarting: (v) => { isStartingWatcher = v; },
    canRequestCommitMsg: () => canRequestCommitMsg,
    setCommitMsgFlag: (v) => { canRequestCommitMsg = Boolean(v); },
    getGuidedActionId: () => guidedActionId,
    setGuidedActionId: (id) => { guidedActionId = id; },
    setUpdateIndicators: (fn) => { updateIndicators = fn; },
  };
  ContentBootstrapHelper.startContentRuntime(runtimeState);
})();

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Point d'entrée léger de ChromeAI (barre flottante).
 * Note : envoi de « Continue » (jamais « Suite » seul).
 */
(() => {
  const boot = window.GmcContentBootstrapHelper;
  const host = window.location.hostname;
  const supported = boot
    ? boot.isSupportedHost(host)
    : host.includes("google.");
  /** Indique si le contexte runtime Chrome est encore actif. */
  const isAlive = () => (boot ? boot.isRuntimeAlive() : false);
  const curId = isAlive() ? String(chrome.runtime.id) : "";
  const alreadyLive = Boolean(
    window.__gmcInitialized === true
    && (!curId || window.__gmcRuntimeId === curId)
  );
  if (alreadyLive || !supported) return;
  if (boot) {
    boot.resetPreviousRuntime(curId);
  } else {
    window.__gmcInitialized = true;
    window.__gmcRuntimeId = curId || null;
  }

  const startDlg = window.GmcWatcherStartDialogHelper;
  /** Lit le sous-projet épinglé pour cet onglet. */
  const readTabProject = () => (startDlg
    ? startDlg.readTabProject()
    : (typeof sessionStorage !== "undefined"
      ? sessionStorage.getItem("gmcTabActiveProject")
      : null));
  /** Enregistre le sous-projet actif de cet onglet. */
  const writeTabProject = (proj) => (startDlg
    ? startDlg.writeTabProject(proj)
    : (typeof sessionStorage !== "undefined"
      && sessionStorage.setItem(
        "gmcTabActiveProject",
        String(proj || "").trim()
      )));

  const spillDetector = new window.GmcSpillDetector();
  const chatInjector = new window.GmcChatInjector();
  const tokenBudget = window.GmcTokenBudgetManager
    ? new window.GmcTokenBudgetManager()
    : null;
  const exportMenu = window.GmcExportMenuManager
    ? new window.GmcExportMenuManager(tokenBudget)
    : null;
  let canRequestCommitMsg = false;
  let isStartingWatcher = false;
  let guidedActionId = "";
  let eventsCtrl = null;
  let workspaceProjectsCache = [];
  let isFetchingProjects = false;
  let lastDetectorProject = "";
  let hasInitialScanDone = false;
  let watcherState = {
    running: false, targetDir: null,
    activeProject: readTabProject() || "",
    hasRunTestsClip: false, hasExporter: false,
    hasBuildPackage: false, hasGit: false, hasTodo: false,
    hasSyntaxError: false, hasPathError: false,
    lastEvent: null, recentEvents: []
  };
  /** Met à jour les indicateurs visuels de la barre flottante. */
  let updateIndicators = () => {};
  /** Rafraîchit l'état du watcher depuis le service worker. */
  let refreshState = () => {};
  /** Envoie un message runtime au service worker. */
  const sendBgMessage = (payload, onDone = () => {}) => {
    if (boot) boot.sendRuntimeMessage(payload, onDone);
    else onDone({ ok: false });
  };
  /** Applique la classe d'état et le libellé d'un bouton. */
  const setBtnState = (btn, stateClass, labelText = null) => {
    boot?.setBtnState(btn, stateClass, labelText);
  };
  const promptTemplates = window.GmcPromptTemplatesManager
    ? new window.GmcPromptTemplatesManager(sendBgMessage)
    : null;
  const gitManager = new window.GmcGitPanelManager(
    spillDetector, chatInjector,
    (isVerify) => {
      canRequestCommitMsg = Boolean(isVerify);
      updateIndicators();
    },
    promptTemplates
  );
  const svgPreview = new window.GmcSvgPreviewManager(spillDetector);
  const fileRequestDetector = window.GmcFileRequestDetectorManager
    ? new window.GmcFileRequestDetectorManager(
      chatInjector, sendBgMessage, tokenBudget,
      () => watcherState.activeProject,
      (nextProj) => eventsCtrl?.switchActiveProject?.(nextProj)
    )
    : null;
  const handlersHelper = window.GmcContentRuntimeHandlersHelper;
  const uiHelper = window.GmcFloatingBarUiHelper || null;
  const barLayout = uiHelper
    ? uiHelper.buildBarElements()
    : (startDlg
      ? startDlg.createFallbackBar()
      : handlersHelper.createMinimalBar());
  const { floatingBar, projectRow, testsRow, domRow, els } = barLayout;
  const composerUi = new window.GmcComposerQuickButtonsManager(
    chatInjector,
    projectRow,
    els.exportBtn,
    tokenBudget
  );
  if (uiHelper) uiHelper.attachQuickButtons(composerUi, els);
  /** Met à jour la sélection de projet dans le menu déroulant. */
  const setSelectValue = (list, activeProj) => {
    boot?.setSelectValue(uiHelper, els.projectSelect, list, activeProj);
  };
  setSelectValue([], watcherState.activeProject);
  /** Synchronise la liste des projets du workspace depuis le watcher. */
  const syncWorkspaceProjects = (force = false) => {
    setSelectValue(workspaceProjectsCache, watcherState.activeProject);
    if (!isAlive() || !watcherState?.running || isFetchingProjects) return;
    if (!force && workspaceProjectsCache.length > 0) return;
    isFetchingProjects = true;
    sendBgMessage({ type: "LIST_WORKSPACE_PROJECTS" }, (res) => {
      isFetchingProjects = false;
      if (res?.ok && Array.isArray(res.projects)) {
        workspaceProjectsCache = res.projects;
      }
      setSelectValue(workspaceProjectsCache, watcherState.activeProject);
    });
  };
  const chunkSender = window.GmcExportChunkSenderManager
    ? new window.GmcExportChunkSenderManager({
      chatInjector,
      exportMenu,
      tokenBudget,
      sendBgMessage,
      setBtnState,
      exportBtn: els.exportBtn,
      getWatcherState: () => watcherState,
      isRuntimeAlive: isAlive,
      onUpdate: () => updateIndicators()
    })
    : null;
  els.nextChunkBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    chunkSender?.sendNextChunk();
  });
  const testBtns = {
    testsBtn: els.testsBtn,
    rerunFailedBtn: els.rerunFailedBtn,
    coverageBtn: els.coverageBtn
  };
  const testActions = new window.GmcTestActionsController(
    chatInjector,
    sendBgMessage,
    setBtnState,
    testBtns,
    () => watcherState,
    () => updateIndicators(),
    tokenBudget,
    () => eventsCtrl?.openGitStatusPanel?.()
  );
  const blockManager = new window.GmcCodeBlockManager(
    spillDetector,
    chatInjector,
    () => {
      updateIndicators();
      setTimeout(() => {
        if (isAlive() && watcherState?.running) {
          const lvl = tokenBudget
            ? tokenBudget.formatBadgeState().level
            : "pass";
          composerUi.mount(els.budgetPill, lvl);
        }
      }, 80);
    },
    svgPreview,
    tokenBudget,
    () => eventsCtrl?.auto?.notifyManualBlockCopy?.(),
    () => Boolean(eventsCtrl?.auto?.autoCycleEnabled)
  );
  const eventHistoryPanel = window.GmcEventHistoryPanelManager
    ? new window.GmcEventHistoryPanelManager(
      chatInjector,
      sendBgMessage,
      tokenBudget,
      () => blockManager.resetAutoSuiteQuota(),
      (fp) => testActions.runSingleFileTest(fp)
    )
    : null;
  if (blockManager) {
    blockManager.onRunFileTest = (fp) => testActions.runSingleFileTest(fp);
  }
  const todoPanel = window.GmcTodoPanelManager
    ? new window.GmcTodoPanelManager(
      chatInjector,
      tokenBudget,
      () => blockManager.resetAutoSuiteQuota(),
      sendBgMessage
    )
    : null;
  const runtimeState = {
    els, blockManager, chatInjector, gitManager, exportMenu, todoPanel,
    testActions, composerUi, eventHistoryPanel, tokenBudget, promptTemplates,
    sendBgMessage, setBtnState, chunkSender, floatingBar, projectRow,
    testsRow, domRow, fileRequestDetector, uiHelper, startDlg, isAlive,
    readTabProject, writeTabProject, syncWorkspaceProjects,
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
    setUpdateIndicators: (fn) => { updateIndicators = fn; }
  };
  boot?.startContentRuntime(runtimeState);
})();

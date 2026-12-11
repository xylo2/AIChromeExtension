// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Point d'entrée léger de l'extension ChromeAI (orchestration barre flottante).
 * Note : envoi de « Continue » (jamais « Suite » seul -> erreurs serveur IA).
 */
(() => {
  const __gmcHost = window.location.hostname;
  const __gmcRootDs = ["deepseek", "com"].join(".");
  const __gmcSupportedHost = __gmcHost.includes("google.")
    || __gmcHost === __gmcRootDs
    || __gmcHost.endsWith("." + __gmcRootDs);

  const __gmcRuntimeAlive = () => {
    try {
      return Boolean(typeof chrome !== "undefined" && chrome.runtime?.id);
    } catch (_e) {
      return false;
    }
  };

  const __gmcCurRuntimeId = __gmcRuntimeAlive() ? String(chrome.runtime.id) : "";
  const __gmcAlreadyLive = Boolean(
    window.__gmcInitialized === true
    && (!__gmcCurRuntimeId || window.__gmcRuntimeId === __gmcCurRuntimeId)
  );

  if (!__gmcAlreadyLive && __gmcSupportedHost) {
    if (typeof window.__gmcStopPreviousInstance === "function") {
      try { window.__gmcStopPreviousInstance(); } catch (_e) {}
    }
    window.__gmcInitialized = true;
    window.__gmcRuntimeId = __gmcCurRuntimeId || null;
    if (window.__gmcObserver) {
      try { window.__gmcObserver.disconnect(); } catch (_e) {}
    }
    if (window.__gmcStatusTimer) clearInterval(window.__gmcStatusTimer);
    if (window.__gmcStreamTimer) clearInterval(window.__gmcStreamTimer);
    if (window.__gmcBuildStreamTimer) clearInterval(window.__gmcBuildStreamTimer);

    const staleSel = [
      ".gmc-composer-quick-group", ".gmc-budget-pill", ".gmc-quick-yes-btn", ".gmc-quick-next-btn",
      ".gmc-quick-excuse-btn", ".gmc-quick-commit-btn", ".gmc-quick-guided-btn",
      ".gmc-global-copypurge-btn", ".gmc-consignes-menu", ".gmc-file-req-bar"
    ].join(", ");
    document.querySelectorAll(staleSel).forEach((el) => el.remove());

    const startDlg = window.GmcWatcherStartDialogHelper;
    const readTabProject = () => (startDlg ? startDlg.readTabProject() : (typeof sessionStorage !== "undefined" ? sessionStorage.getItem("gmcTabActiveProject") : null));
    const writeTabProject = (proj) => (startDlg ? startDlg.writeTabProject(proj) : (typeof sessionStorage !== "undefined" && sessionStorage.setItem("gmcTabActiveProject", String(proj || "").trim())));
    const spillDetector = new window.GmcSpillDetector();
    const chatInjector = new window.GmcChatInjector();
    const tokenBudget = window.GmcTokenBudgetManager ? new window.GmcTokenBudgetManager() : null;
    const exportMenu = window.GmcExportMenuManager ? new window.GmcExportMenuManager(tokenBudget) : null;

    let canRequestCommitMsg = false;
    let scanTimer = null;
    let settleScanTimer = null;
    let isStartingWatcher = false;
    let guidedActionId = "";
    let eventsCtrl = null;
    let workspaceProjectsCache = [];
    let isFetchingProjects = false;
    let lastDetectorProject = "";
    const initialTabProj = readTabProject();
    let watcherState = {
      running: false, targetDir: null, activeProject: initialTabProj || "",
      hasRunTestsClip: false, hasExporter: false, hasBuildPackage: false,
      hasGit: false, hasTodo: false, hasSyntaxError: false, hasPathError: false,
      lastEvent: null, recentEvents: []
    };
    let updateIndicators = () => {};
    const sendBgMessage = (payload, onDone = () => {}) => {
      if (!__gmcRuntimeAlive()) { onDone({ ok: false, error: "Contexte extension invalidé." }); return; }
      try {
        chrome.runtime.sendMessage(payload, (res) => {
          if (!__gmcRuntimeAlive() || chrome.runtime?.lastError) {
            onDone({ ok: false, error: chrome.runtime?.lastError?.message || "Invalidé." });
            return;
          }
          onDone(res || { ok: false });
        });
      } catch (err) { onDone({ ok: false, error: err?.message || "Erreur extension." }); }
    };

    const setBtnState = (btn, stateClass, labelText = null) => {
      if (!btn) return;
      btn.classList?.remove("state-running", "state-pass", "state-fail");
      if (stateClass) btn.classList?.add("state-" + stateClass);
      if (labelText !== null) btn.textContent = labelText;
    };

    const promptTemplates = window.GmcPromptTemplatesManager ? new window.GmcPromptTemplatesManager(sendBgMessage) : null;
    const gitManager = new window.GmcGitPanelManager(
      spillDetector, chatInjector,
      (isVerify) => { canRequestCommitMsg = Boolean(isVerify); updateIndicators(); },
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
    const uiHelper = window.GmcFloatingBarUiHelper || null;
    const createFallbackBar = () => {
      const fb = document.createElement("div");
      fb.className = "gmc-floating-bar";
      document.body.appendChild(fb);
      const els = { projectSelect: Object.assign(document.createElement("select"), { className: "gmc-project-select" }) };
      const map = [
        ["statusPill", "gmc-global-status-pill"], ["budgetPill", "gmc-budget-pill"], ["autoSyntaxBtn", "gmc-auto-syntax-btn"],
        ["autoTestBtn", "gmc-auto-test-btn"], ["newChatBtn", "gmc-new-chat-btn"], ["todoBtn", "gmc-todo-btn"],
        ["exportBtn", "gmc-export-btn"], ["buildBtn", "gmc-build-btn"], ["buildLogBtn", "gmc-build-log-btn"],
        ["gitBtn", "gmc-git-btn"], ["commitMsgBtn", "gmc-commit-msg-btn"], ["testsBtn", "gmc-tests-btn"],
        ["rerunFailedBtn", "gmc-rerun-failed-btn"], ["testLogBtn", "gmc-test-log-btn"], ["coverageBtn", "gmc-coverage-btn"],
        ["eventPill", "gmc-global-event-pill"], ["purgeBtn", "gmc-purge-all-btn"], ["guidedBtn", "gmc-guided-btn"],
        ["nextChunkBtn", "gmc-next-chunk-btn"], ["yesBtn", "gmc-yes-btn"], ["nextBtn", "gmc-next-btn"],
        ["consignesBtn", "gmc-composer-consignes"], ["excuseBtn", "gmc-composer-excuse"]
      ];
      for (const [k, cls] of map) {
        els[k] = Object.assign(document.createElement("button"), { className: cls, style: { display: "none" } });
      }
      return { floatingBar: fb, projectRow: document.createElement("div"), testsRow: document.createElement("div"), domRow: document.createElement("div"), els };
    };
    const barLayout = uiHelper ? uiHelper.buildBarElements() : createFallbackBar();
    const { floatingBar, projectRow, testsRow, domRow, els } = barLayout;
    const composerUi = new window.GmcComposerQuickButtonsManager(chatInjector, projectRow, els.exportBtn, tokenBudget);
    if (uiHelper) uiHelper.attachQuickButtons(composerUi, els);
    const setSelectValue = (list, activeProj) => {
      if (uiHelper) { uiHelper.renderProjectOptions(els.projectSelect, list, activeProj); return; }
      while (els.projectSelect.firstChild) els.projectSelect.removeChild(els.projectSelect.firstChild);
      ["", ...(list || [])].forEach((v) => els.projectSelect.appendChild(Object.assign(document.createElement("option"), { value: v, textContent: v || "." })));
      els.projectSelect.value = String(activeProj || "").trim();
    };
    setSelectValue([], watcherState.activeProject);
    const syncWorkspaceProjects = (force = false) => {
      setSelectValue(workspaceProjectsCache, watcherState.activeProject);
      if (!__gmcRuntimeAlive() || !watcherState?.running || isFetchingProjects) return;
      if (!force && workspaceProjectsCache.length > 0) return;
      isFetchingProjects = true;
      sendBgMessage({ type: "LIST_WORKSPACE_PROJECTS" }, (res) => {
        isFetchingProjects = false;
        if (res?.ok && Array.isArray(res.projects)) workspaceProjectsCache = res.projects;
        setSelectValue(workspaceProjectsCache, watcherState.activeProject);
      });
    };
    const chunkSender = window.GmcExportChunkSenderManager ? new window.GmcExportChunkSenderManager({ chatInjector, exportMenu, tokenBudget, sendBgMessage, setBtnState, exportBtn: els.exportBtn, getWatcherState: () => watcherState, isRuntimeAlive: __gmcRuntimeAlive, onUpdate: () => updateIndicators() }) : null;
    els.nextChunkBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); chunkSender?.sendNextChunk(); });
    const testActions = new window.GmcTestActionsController(chatInjector, sendBgMessage, setBtnState, { testsBtn: els.testsBtn, rerunFailedBtn: els.rerunFailedBtn, coverageBtn: els.coverageBtn }, () => watcherState, () => updateIndicators(), tokenBudget, () => eventsCtrl?.openGitStatusPanel?.());
    const blockManager = new window.GmcCodeBlockManager(spillDetector, chatInjector, () => {
      updateIndicators();
      setTimeout(() => { if (__gmcRuntimeAlive() && watcherState?.running) composerUi.mount(els.budgetPill, tokenBudget ? tokenBudget.formatBadgeState().level : "pass"); }, 80);
    }, svgPreview, tokenBudget, () => eventsCtrl?.auto?.notifyManualBlockCopy?.(), () => Boolean(eventsCtrl?.auto?.autoCycleEnabled));
    const eventHistoryPanel = window.GmcEventHistoryPanelManager ? new window.GmcEventHistoryPanelManager(chatInjector, sendBgMessage, tokenBudget, () => blockManager.resetAutoSuiteQuota(), (fp) => testActions.runSingleFileTest(fp)) : null;
    if (blockManager) blockManager.onRunFileTest = (fp) => testActions.runSingleFileTest(fp);
    const todoPanel = window.GmcTodoPanelManager ? new window.GmcTodoPanelManager(chatInjector, tokenBudget, () => blockManager.resetAutoSuiteQuota(), sendBgMessage) : null;
    updateIndicators = () => {
      const running = Boolean(watcherState?.running);
      const curProj = String(watcherState?.activeProject || "").trim();
      if (curProj !== lastDetectorProject) { lastDetectorProject = curProj; fileRequestDetector?.resetCache?.(); }
      if (running) { isStartingWatcher = false; testActions.invalidateOnNewFiles(); }
      if (uiHelper) uiHelper.syncBarVisibility({ floatingBar, projectRow, testsRow, domRow, els, watcherState, isStartingWatcher, tokenBudget, setBtnState, blockManager, canRequestCommitMsg, todoPanel, testActions, eventsCtrl, eventHistoryPanel });
      else { floatingBar.classList.toggle("gmc-offline-bar", !running); els.statusPill.textContent = running ? "🟢 Watcher actif" : "🔴 Watcher OFF"; els.todoBtn.style.display = running && watcherState.hasTodo ? "inline-flex" : "none"; }
      if (running) syncWorkspaceProjects(false); else { workspaceProjectsCache = []; promptTemplates?.closeMenu?.(); fileRequestDetector?.resetCache?.(); }
      const nextChunk = running ? chunkSender?.peekNextChunk() : null;
      els.nextChunkBtn.style.display = nextChunk ? "inline-flex" : "none";
      if (nextChunk) { els.nextChunkBtn.textContent = "📤 Lot " + nextChunk.part + "/" + nextChunk.totalParts; els.nextChunkBtn.title = "Envoyer le lot suivant (" + nextChunk.filename + ")"; }
      const guided = running ? composerUi.resolveGuidedAction({ watcherState, canCommitMsg: canRequestCommitMsg }) : null;
      guidedActionId = guided ? guided.id : "";
      els.guidedBtn.style.display = guided ? "inline-flex" : "none";
      if (guided) { els.guidedBtn.textContent = guided.label; els.guidedBtn.title = guided.title; }
      if (running) { composerUi.mount(els.budgetPill, tokenBudget ? tokenBudget.formatBadgeState().level : "pass"); chunkSender?.checkPendingFreshExport(); chunkSender?.checkAutoNextChunk(); }
      else { composerUi.groupEl.remove?.(); els.budgetPill?.remove?.(); }
    };
    const scanAll = (preExisting = false) => {
      if (!__gmcRuntimeAlive() || !watcherState?.running) { updateIndicators(); return; }
      composerUi.mount(els.budgetPill, tokenBudget ? tokenBudget.formatBadgeState().level : "pass"); gitManager.scanCommitBlocks(); blockManager.scan(preExisting); svgPreview.scanStandaloneBlocks();
      fileRequestDetector?.scanLastTurn(true);
      if (!preExisting) eventsCtrl?.processScannedBlocks?.();
      updateIndicators();
    };
    let refreshState = () => {};
    const applyStateScopedToTab = (incoming) => {
      if (!incoming) return;
      const wasOff = !watcherState?.running;
      const pinnedProj = readTabProject();
      if (pinnedProj !== null && String(incoming.activeProject || "").trim() !== pinnedProj) { watcherState = { ...watcherState, ...incoming, activeProject: pinnedProj }; refreshState(); return; }
      if (pinnedProj === null && typeof incoming.activeProject === "string") writeTabProject(incoming.activeProject);
      watcherState = incoming;
      if (wasOff && incoming?.running) { syncWorkspaceProjects(true); promptTemplates?.syncFromServer?.(incoming.activeProject); scanAll(true); setTimeout(() => scanAll(true), 800); }
    };
    eventsCtrl = new window.GmcContentEventsController({
      els, blockManager, chatInjector, gitManager, exportMenu, todoPanel, testActions, composerUi, eventHistoryPanel, tokenBudget, promptTemplates,
      sendBgMessage, setBtnState, triggerProjectExport: (m, sub, ext) => chunkSender?.triggerProjectExport(m, sub, ext), updateIndicators,
      getWatcherState: () => watcherState, setWatcherState: applyStateScopedToTab, persistTabProject: writeTabProject,
      isStarting: () => isStartingWatcher, setStarting: (v) => { isStartingWatcher = v; },
      canRequestCommitMsg: () => canRequestCommitMsg, clearCommitMsgFlag: () => { canRequestCommitMsg = false; updateIndicators(); }, getGuidedActionId: () => guidedActionId
    });
    eventsCtrl.bindAll();
    const unbindClearSend = startDlg?.bindClearFileReqOnSend ? startDlg.bindClearFileReqOnSend(chatInjector, fileRequestDetector) : () => {};
    let ownStatusTimer = null;
    const stopOrphanedInstance = () => {
      if (window.__gmcStopPreviousInstance === stopOrphanedInstance) window.__gmcStopPreviousInstance = null;
      clearInterval(ownStatusTimer); chunkSender?.dispose(); clearTimeout(scanTimer); clearTimeout(settleScanTimer); fileRequestDetector?.resetCache?.();
      unbindClearSend();
      try { ownObserver.disconnect(); } catch (_e) {}
      window.__gmcRuntimeId = null;
      if (uiHelper) uiHelper.cleanupExtensionDom(blockManager); else window.__gmcInitialized = false;
    };
    window.__gmcStopPreviousInstance = stopOrphanedInstance;
    floatingBar.setAttribute("data-gmc-live", "true");
    refreshState = () => {
      if (!__gmcRuntimeAlive()) { floatingBar.removeAttribute("data-gmc-live"); stopOrphanedInstance(); return; }
      try {
        const pinnedProj = readTabProject();
        const statusMsg = pinnedProj !== null ? { type: "REFRESH_STATUS", project: pinnedProj } : { type: "REFRESH_STATUS" };
        chrome.storage?.local?.get("watchClipboardState", (res) => { if (__gmcRuntimeAlive() && !chrome.runtime?.lastError && res?.watchClipboardState && readTabProject() === null) eventsCtrl.handleStateUpdate(res.watchClipboardState); });
        chrome.runtime.sendMessage(statusMsg, (st) => { if (__gmcRuntimeAlive() && !chrome.runtime?.lastError && st) eventsCtrl.handleStateUpdate(st); });
      } catch (_err) { floatingBar.removeAttribute("data-gmc-live"); stopOrphanedInstance(); }
    };
    if (uiHelper) ownStatusTimer = uiHelper.bindPageLifecycle({ isAlive: __gmcRuntimeAlive, eventsCtrl, chatInjector, getWatcherState: () => watcherState, refreshState, scanAll, floatingBar, stopOrphanedInstance, tokenBudget, updateIndicators, composerUi, chunkSender, els });
    else {
      document.addEventListener?.("visibilitychange", () => { if (__gmcRuntimeAlive() && !document.hidden) { refreshState(); if (watcherState?.running) scanAll(true); } });
      chrome.runtime?.onMessage?.addListener((msg) => { if (__gmcRuntimeAlive() && msg?.type === "WATCHER_STATE_CHANGED" && msg.state) eventsCtrl.handleStateUpdate(msg.state); });
    }
    const ownObserver = new MutationObserver((records) => {
      if (!__gmcRuntimeAlive()) { stopOrphanedInstance(); return; }
      const isExt = uiHelper ? uiHelper.isExternalMutation(records) : true;
      if (!watcherState?.running || !isExt) return;
      clearTimeout(scanTimer); scanTimer = setTimeout(() => scanAll(false), 300);
      clearTimeout(settleScanTimer); settleScanTimer = setTimeout(() => scanAll(true), 1200);
    });
    window.__gmcObserver = ownObserver;
    ownObserver.observe(document.body, { childList: true, subtree: true });
    tokenBudget?.syncFromStorage(() => updateIndicators());
    updateIndicators();
    refreshState();
  }
})();

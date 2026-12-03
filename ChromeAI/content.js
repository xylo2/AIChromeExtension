// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Point d'entrée léger de l'extension ChromeAI (orchestration barre flottante).
 * Note : envoi de « Continue » (jamais « Suite » seul -> erreurs serveur IA).
 */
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

if (!window.__gmcInitialized && __gmcSupportedHost) {
  window.__gmcInitialized = true;
  if (window.__gmcObserver) {
    try { window.__gmcObserver.disconnect(); } catch (_e) {}
  }
  if (window.__gmcStatusTimer) clearInterval(window.__gmcStatusTimer);
  if (window.__gmcStreamTimer) clearInterval(window.__gmcStreamTimer);
  if (window.__gmcBuildStreamTimer) clearInterval(window.__gmcBuildStreamTimer);

  const staleSel = [
    ".gmc-composer-quick-group", ".gmc-quick-yes-btn", ".gmc-quick-next-btn",
    ".gmc-quick-excuse-btn", ".gmc-quick-commit-btn", ".gmc-quick-guided-btn",
    ".gmc-global-copypurge-btn"
  ].join(", ");
  document.querySelectorAll(staleSel).forEach((el) => el.remove());

  const spillDetector = new window.GmcSpillDetector();
  const chatInjector = new window.GmcChatInjector();
  const tokenBudget = window.GmcTokenBudgetManager ? new window.GmcTokenBudgetManager() : null;
  const exportMenu = window.GmcExportMenuManager ? new window.GmcExportMenuManager(tokenBudget) : null;

  let canRequestCommitMsg = false;
  let scanTimer = null;
  let isStartingWatcher = false;
  let guidedActionId = "";
  let eventsCtrl = null;
  let workspaceProjectsCache = [];
  let isFetchingProjects = false;
  let lastBudgetKey = tokenBudget ? tokenBudget.getConversationKey() : "";
  let watcherState = {
    running: false, targetDir: null, activeProject: "",
    hasRunTestsClip: false, hasExporter: false, hasBuildPackage: false,
    hasGit: false, hasTodo: false, hasSyntaxError: false,
    lastEvent: null, recentEvents: []
  };
  let updateIndicators = () => {};
  const sendBgMessage = (payload, onDone = () => {}) => {
    if (!__gmcRuntimeAlive()) {
      onDone({ ok: false, error: "Contexte extension invalidé." });
      return;
    }
    try {
      chrome.runtime.sendMessage(payload, (res) => {
        if (!__gmcRuntimeAlive() || chrome.runtime?.lastError) {
          onDone({ ok: false, error: chrome.runtime?.lastError?.message || "Invalidé." });
          return;
        }
        onDone(res || { ok: false });
      });
    } catch (err) {
      onDone({ ok: false, error: err?.message || "Erreur extension." });
    }
  };

  const setBtnState = (btn, stateClass, labelText = null) => {
    if (!btn) return;
    btn.classList?.remove("state-running", "state-pass", "state-fail");
    if (stateClass) btn.classList?.add("state-" + stateClass);
    if (labelText !== null) btn.textContent = labelText;
  };

  const gitManager = new window.GmcGitPanelManager(spillDetector, chatInjector, (isVerify) => {
    canRequestCommitMsg = Boolean(isVerify);
    updateIndicators();
  });
  const svgPreview = new window.GmcSvgPreviewManager(spillDetector);
  const uiHelper = window.GmcFloatingBarUiHelper || null;

  const buildFallbackBar = () => {
    const floatingBar = document.createElement("div");
    floatingBar.className = "gmc-floating-bar";
    document.body.appendChild(floatingBar);
    const projectSelect = document.createElement("select");
    projectSelect.className = "gmc-project-select";
    const mk = (cls) => {
      const b = document.createElement("button");
      b.className = cls;
      b.style.display = "none";
      return b;
    };
    return {
      floatingBar, projectRow: document.createElement("div"), domRow: document.createElement("div"),
      els: {
        statusPill: mk("gmc-global-status-pill offline"), projectSelect,
        budgetPill: mk("gmc-budget-pill"), autoSyntaxBtn: mk("gmc-auto-syntax-btn"),
        autoTestBtn: mk("gmc-auto-test-btn"), newChatBtn: mk("gmc-new-chat-btn"),
        todoBtn: mk("gmc-todo-btn"), exportBtn: mk("gmc-export-btn"),
        buildBtn: mk("gmc-build-btn"), buildLogBtn: mk("gmc-build-log-btn"),
        gitBtn: mk("gmc-git-btn"), commitMsgBtn: mk("gmc-commit-msg-btn"),
        testsBtn: mk("gmc-tests-btn"), rerunFailedBtn: mk("gmc-rerun-failed-btn"),
        testLogBtn: mk("gmc-test-log-btn"), coverageBtn: mk("gmc-coverage-btn"),
        eventPill: mk("gmc-global-event-pill"), purgeBtn: mk("gmc-purge-all-btn")
      }
    };
  };
  const barLayout = uiHelper ? uiHelper.buildBarElements() : buildFallbackBar();
  const { floatingBar, projectRow, domRow, els } = barLayout;
  const composerUi = new window.GmcComposerQuickButtonsManager(chatInjector, projectRow, els.exportBtn);
  if (uiHelper) {
    uiHelper.attachQuickButtons(composerUi, els);
  } else {
    ["guidedBtn", "nextChunkBtn", "yesBtn", "nextBtn", "excuseBtn"].forEach((k) => {
      els[k] = document.createElement("button");
    });
  }

  const renderProjectOptions = (projects, activeProj) => {
    if (uiHelper) {
      uiHelper.renderProjectOptions(els.projectSelect, projects, activeProj);
      return;
    }
    const clean = String(activeProj || "").trim();
    const list = Array.isArray(projects) ? projects : [];
    while (els.projectSelect.firstChild) els.projectSelect.removeChild(els.projectSelect.firstChild);
    ["", ...list].forEach((val) => {
      const o = document.createElement("option");
      o.value = val;
      o.textContent = val || ".";
      els.projectSelect.appendChild(o);
    });
    els.projectSelect.value = clean;
  };
  renderProjectOptions([], "");

  const syncWorkspaceProjects = (force = false) => {
    renderProjectOptions(workspaceProjectsCache, watcherState.activeProject);
    if (!__gmcRuntimeAlive() || !watcherState?.running || isFetchingProjects) return;
    if (!force && workspaceProjectsCache.length > 0) return;
    isFetchingProjects = true;
    sendBgMessage({ type: "LIST_WORKSPACE_PROJECTS" }, (res) => {
      isFetchingProjects = false;
      if (res?.ok && Array.isArray(res.projects)) workspaceProjectsCache = res.projects;
      renderProjectOptions(workspaceProjectsCache, watcherState.activeProject);
    });
  };

  const chunkSender = window.GmcExportChunkSenderManager
    ? new window.GmcExportChunkSenderManager({
        chatInjector, exportMenu, tokenBudget, sendBgMessage, setBtnState,
        exportBtn: els.exportBtn, getWatcherState: () => watcherState,
        isRuntimeAlive: __gmcRuntimeAlive, onUpdate: () => updateIndicators()
      })
    : null;
  els.nextChunkBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    chunkSender?.sendNextChunk();
  });

  const testActions = new window.GmcTestActionsController(
    chatInjector, sendBgMessage, setBtnState,
    { testsBtn: els.testsBtn, rerunFailedBtn: els.rerunFailedBtn, coverageBtn: els.coverageBtn },
    () => watcherState, () => updateIndicators(), tokenBudget
  );
  const blockManager = new window.GmcCodeBlockManager(spillDetector, chatInjector, () => {
    updateIndicators();
    setTimeout(() => { if (__gmcRuntimeAlive() && watcherState?.running) composerUi.mount(); }, 80);
  }, svgPreview);
  const eventHistoryPanel = window.GmcEventHistoryPanelManager
    ? new window.GmcEventHistoryPanelManager(chatInjector, sendBgMessage, tokenBudget, () => blockManager.resetAutoSuiteQuota())
    : null;
  const todoPanel = window.GmcTodoPanelManager
    ? new window.GmcTodoPanelManager(chatInjector, tokenBudget, () => blockManager.resetAutoSuiteQuota())
    : null;
  const toggleRowVisibility = (rowEl, btnList) => {
    rowEl.style.display = btnList.some((b) => b && b.style.display !== "none") ? "flex" : "none";
  };
  updateIndicators = () => {
    const running = Boolean(watcherState?.running);
    if (running) { isStartingWatcher = false; testActions.invalidateOnNewFiles(); }
    floatingBar.classList.toggle("gmc-offline-bar", !running);
    els.statusPill.className = "gmc-global-status-pill " + (running ? "online" : "offline");
    const folder = watcherState.targetDir ? watcherState.targetDir.split(/[\\/]/).filter(Boolean).pop() : "";
    if (running) {
      els.statusPill.textContent = "🟢 Watcher" + (folder ? " (" + folder + ")" : " ON");
      els.statusPill.setAttribute?.("aria-label", "Watch Clipboard actif" + (folder ? " sur " + folder : ""));
    } else if (!isStartingWatcher) {
      els.statusPill.textContent = "🔴 Watcher OFF";
      els.statusPill.setAttribute?.("aria-label", "Watch Clipboard hors ligne (cliquer pour démarrer)");
    }
    if (els.projectSelect?.style) els.projectSelect.style.display = running ? "inline-block" : "none";
    if (running) syncWorkspaceProjects(false);
    else workspaceProjectsCache = [];
    if (els.budgetPill) {
      els.budgetPill.style.display = running ? "inline-flex" : "none";
      if (running && tokenBudget) {
        const b = tokenBudget.formatBadgeState();
        setBtnState(els.budgetPill, b.level, b.label);
        els.budgetPill.title = b.title + "\n(Cliquer pour remettre à zéro)";
      }
    }
    const unpurgedCount = running ? blockManager.getUnpurgedCount() : 0;
    els.purgeBtn.style.display = running && unpurgedCount > 0 ? "inline-flex" : "none";
    els.autoSyntaxBtn.style.display = running ? "inline-flex" : "none";
    els.autoTestBtn.style.display = running && watcherState.hasRunTestsClip ? "inline-flex" : "none";
    els.commitMsgBtn.style.display = running && watcherState.hasGit && canRequestCommitMsg ? "inline-flex" : "none";
    els.gitBtn.style.display = running && watcherState.hasGit ? "inline-flex" : "none";
    els.buildBtn.style.display = running && watcherState.hasBuildPackage ? "inline-flex" : "none";
    els.newChatBtn.style.display = running ? "inline-flex" : "none";
    els.todoBtn.style.display = running && watcherState.hasTodo ? "inline-flex" : "none";
    if (!running || !watcherState.hasTodo) todoPanel?.close();
    els.exportBtn.style.display = running && watcherState.hasExporter ? "inline-flex" : "none";
    els.testsBtn.style.display = running && watcherState.hasRunTestsClip ? "inline-flex" : "none";
    els.testsBtn.disabled = Boolean(testActions.panel.isRunning);
    const hasTestOut = testActions.panel.fullReport || testActions.panel.isRunning;
    els.testLogBtn.style.display = running && watcherState.hasRunTestsClip && hasTestOut ? "inline-flex" : "none";
    const hasBuildOut = eventsCtrl?.buildPanel?.fullReport || eventsCtrl?.buildPanel?.isRunning;
    els.buildLogBtn.style.display = running && watcherState.hasBuildPackage && hasBuildOut ? "inline-flex" : "none";
    testActions.renderCoverageIndicator();
    els.eventPill.style.display = running && watcherState.lastEvent ? "inline-flex" : "none";
    if (running && watcherState.lastEvent) {
      const evStr = String(watcherState.lastEvent);
      const isNonFunc = Boolean(watcherState.hasSyntaxError || /^\[(?:SYNTAXE|ATTENTE|BLOQU[EÉ]|TAILLE)\]/i.test(evStr));
      els.eventPill.classList.toggle("state-fail", isNonFunc);
      els.eventPill.textContent = isNonFunc ? "⚠️ " + evStr : evStr;
      els.eventPill.title = "Cliquer pour afficher les 10 derniers statuts de fichiers";
      eventHistoryPanel?.refresh(watcherState);
    } else eventHistoryPanel?.close();
    toggleRowVisibility(projectRow, [els.newChatBtn, els.todoBtn, els.exportBtn, els.buildBtn, els.buildLogBtn, els.gitBtn, els.commitMsgBtn, els.testsBtn, els.rerunFailedBtn, els.testLogBtn, els.coverageBtn]);
    toggleRowVisibility(domRow, [els.eventPill, els.purgeBtn]);
    const nextChunk = running ? chunkSender?.peekNextChunk() : null;
    els.nextChunkBtn.style.display = nextChunk ? "inline-flex" : "none";
    if (nextChunk) {
      els.nextChunkBtn.textContent = "📤 Lot " + nextChunk.part + "/" + nextChunk.totalParts;
      els.nextChunkBtn.title = "Envoyer le lot suivant (" + nextChunk.filename + ")";
    }
    const guided = running
      ? composerUi.resolveGuidedAction({ watcherState, canCommitMsg: canRequestCommitMsg })
      : null;
    guidedActionId = guided ? guided.id : "";
    els.guidedBtn.style.display = guided ? "inline-flex" : "none";
    if (guided) { els.guidedBtn.textContent = guided.label; els.guidedBtn.title = guided.title; }
    if (running) { composerUi.mount(); chunkSender?.checkPendingFreshExport(); chunkSender?.checkAutoNextChunk(); }
    else if (composerUi.groupEl.parentElement) composerUi.groupEl.remove();
  };
  const scanAll = (preExisting = false) => {
    if (!__gmcRuntimeAlive() || !watcherState?.running) {
      updateIndicators();
      return;
    }
    composerUi.mount();
    gitManager.scanCommitBlocks();
    blockManager.scan(preExisting);
    svgPreview.scanStandaloneBlocks();
    updateIndicators();
  };

  eventsCtrl = new window.GmcContentEventsController({
    els, blockManager, chatInjector, gitManager, exportMenu, todoPanel,
    testActions, composerUi, eventHistoryPanel, tokenBudget,
    sendBgMessage, setBtnState,
    triggerProjectExport: (m, sub) => chunkSender?.triggerProjectExport(m, sub),
    updateIndicators,
    getWatcherState: () => watcherState,
    setWatcherState: (s) => {
      const wasOff = !watcherState?.running;
      watcherState = s;
      if (wasOff && s?.running) {
        syncWorkspaceProjects(true);
        scanAll(true);
        setTimeout(() => scanAll(true), 800);
      }
    },
    isStarting: () => isStartingWatcher,
    setStarting: (v) => { isStartingWatcher = v; },
    canRequestCommitMsg: () => canRequestCommitMsg,
    clearCommitMsgFlag: () => { canRequestCommitMsg = false; updateIndicators(); },
    getGuidedActionId: () => guidedActionId
  });
  eventsCtrl.bindAll();

  const stopOrphanedInstance = () => {
    clearInterval(ownStatusTimer);
    chunkSender?.dispose();
    clearTimeout(scanTimer);
    try { ownObserver.disconnect(); } catch (_e) {}
    if (uiHelper) uiHelper.cleanupExtensionDom(blockManager);
    else window.__gmcInitialized = false;
  };
  floatingBar.setAttribute("data-gmc-live", "true");

  const refreshState = () => {
    if (!__gmcRuntimeAlive()) { floatingBar.removeAttribute("data-gmc-live"); stopOrphanedInstance(); return; }
    try {
      chrome.storage?.local?.get("watchClipboardState", (res) => {
        if (__gmcRuntimeAlive() && !chrome.runtime?.lastError && res?.watchClipboardState) eventsCtrl.handleStateUpdate(res.watchClipboardState);
      });
      chrome.runtime.sendMessage({ type: "REFRESH_STATUS" }, (st) => {
        if (__gmcRuntimeAlive() && !chrome.runtime?.lastError && st) eventsCtrl.handleStateUpdate(st);
      });
    } catch (_err) { floatingBar.removeAttribute("data-gmc-live"); stopOrphanedInstance(); }
  };

  if (__gmcRuntimeAlive()) {
    try {
      chrome.storage?.onChanged?.addListener((changes, area) => {
        if (__gmcRuntimeAlive() && area === "local" && changes.watchClipboardState?.newValue) eventsCtrl.handleStateUpdate(changes.watchClipboardState.newValue);
      });
      chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (!__gmcRuntimeAlive()) return;
        if (msg?.type === "WATCHER_STATE_CHANGED" && msg.state) eventsCtrl.handleStateUpdate(msg.state);
        if (msg?.type === "INSERT_TEST_RESULT" && msg.output) sendResponse({ inserted: chatInjector.insertTestResults(msg.output, false) });
      });
    } catch (_err) {}
  }

  document.addEventListener("visibilitychange", () => { if (__gmcRuntimeAlive() && !document.hidden) { refreshState(); if (watcherState?.running) scanAll(true); } });
  window.addEventListener("focus", () => { if (__gmcRuntimeAlive()) { refreshState(); if (watcherState?.running) scanAll(true); } });

  const isExternalMutation = (records) => records.some((r) => {
    const t = r.target;
    const ownSel = ".gmc-floating-bar, .gmc-composer-quick-group, .gmc-placeholder, .gmc-git-panel, .gmc-svg-preview-tooltip, .gmc-autosuite-banner";
    if (t && t.nodeType === 1 && (String(t.className || "").includes("gmc-") || t.closest?.(ownSel))) return false;
    const nodes = [...(r.addedNodes || []), ...(r.removedNodes || [])];
    return nodes.length === 0 || nodes.some((n) => n.nodeType !== 1 || !String(n.className || "").includes("gmc-"));
  });

  const ownObserver = new MutationObserver((records) => {
    if (!__gmcRuntimeAlive()) { stopOrphanedInstance(); return; }
    if (!watcherState?.running || !isExternalMutation(records)) return;
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => scanAll(false), 300);
  });
  window.__gmcObserver = ownObserver;
  ownObserver.observe(document.body, { childList: true, subtree: true });

  tokenBudget?.syncFromStorage(() => updateIndicators());
  updateIndicators();
  refreshState();

  const ownStatusTimer = setInterval(() => {
    if (!__gmcRuntimeAlive()) { floatingBar.removeAttribute("data-gmc-live"); stopOrphanedInstance(); return; }
    const currentKey = tokenBudget ? tokenBudget.getConversationKey() : "";
    if (currentKey !== lastBudgetKey) { lastBudgetKey = currentKey; tokenBudget?.syncFromStorage(() => updateIndicators()); scanAll(true); chunkSender?.checkPendingFreshExport(); }
    if (watcherState?.running) { composerUi.mount(); chunkSender?.checkAutoNextChunk(); }
    refreshState();
  }, 2000);
  window.__gmcStatusTimer = ownStatusTimer;
}

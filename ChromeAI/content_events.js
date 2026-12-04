// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Écouteurs DOM, raccourcis clavier, actions projet, Git, TODO et build_package.py.
 * Note : envoi de « Continue » (jamais « Suite » seul -> erreurs serveur IA).
 */
class ContentEventsController {
  /** Initialise le contrôleur d'événements et son assistant d'automatisation. */
  constructor(ctx) {
    this.ctx = ctx;
    this.auto = window.GmcContentAutomationHelper
      ? new window.GmcContentAutomationHelper(ctx)
      : null;
    if (this.ctx?.testActions && this.auto?.cycle) {
      this.ctx.testActions.onAutoTestResult = (passed) => this.auto.cycle.onAutoTestRunResult(passed);
    }
    this.wasWatcherRunning = false;
    this.buildPanel = null;
    this.buildAutoCloseTimer = null;
  }

  /** Retourne le nom du sous-dossier projet actif dans l'interface web. */
  getSelectedProject() {
    const selVal = this.ctx.els?.projectSelect?.value;
    if (typeof selVal === "string") return selVal.trim();
    return String(this.ctx.getWatcherState?.()?.activeProject || "").trim();
  }

  /** Indique si l'auto-fix prend déjà en charge l'erreur courante. */
  isAutoFixHandlingCurrentError() {
    return Boolean(this.auto?.isHandlingCurrentError());
  }

  /** Synchronise le texte, aria-pressed et les classes CSS des bascules Auto. */
  syncToggleButtons() {
    this.auto?.syncToggleButtons();
  }

  /** Évalue les blocs scannés lorsque le cycle automatique complet est actif. */
  processScannedBlocks() {
    this.auto?.processScannedBlocks(this.ctx.blockManager);
  }
  /** Crée ou retourne le panneau de sortie dédié au script build_package.py. */
  ensureBuildPanel() {
    if (!this.buildPanel && window.GmcTestOutputPanelManager) {
      this.buildPanel = new window.GmcTestOutputPanelManager(
        this.ctx.chatInjector,
        () => this.ctx.sendBgMessage({ type: "STOP_BUILD_PACKAGE" }, () => {}),
        () => this.ctx.setBtnState(this.ctx.els.buildBtn, null, "🔨 Générer le package")
      );
    }
    return this.buildPanel;
  }

  /** Finalise l'affichage de build_package.py (succès, arrêt ou erreur). */
  finalizeBuildPackage(res) {
    const { els, setBtnState, chatInjector, tokenBudget, updateIndicators } = this.ctx;
    const panel = this.ensureBuildPanel();
    els.buildBtn.disabled = false;
    if (this.buildAutoCloseTimer) { clearTimeout(this.buildAutoCloseTimer); this.buildAutoCloseTimer = null; }
    if (res?.stopped) { setBtnState(els.buildBtn, "fail", "⏹️ Build arrêté"); panel?.finish(false, panel.fullReport || "Génération du package arrêtée.", true); updateIndicators?.(); return; }
    const finalReport = String(res?.output ?? panel?.fullReport ?? "").trim();
    if (res?.ok) {
      panel?.finish(true, finalReport || "Package généré avec succès.", false);
      els.buildBtn.title = finalReport || "Package généré avec succès";
      setBtnState(els.buildBtn, "pass", "✅ Package généré");
      this.buildAutoCloseTimer = setTimeout(() => { this.buildAutoCloseTimer = null; setBtnState(els.buildBtn, null, "🔨 Générer le package"); els.buildBtn.title = "Générer le package (tools/build_package.py)"; }, 3500);
      updateIndicators?.();
      return;
    }
    const errTxt = String(res?.error || finalReport || "Erreur lors de build_package.py.");
    panel?.finish(false, errTxt, false);
    els.buildBtn.title = errTxt;
    setBtnState(els.buildBtn, "fail", "❌ Build KO");
    const ticks = String.fromCharCode(96).repeat(3);
    const trimmed = errTxt.length <= 3200 ? errTxt : errTxt.slice(0, 3200).trim() + "\n[... tronqué ...]";
    const prompt = `Échec lors de l'exécution de \x60tools/build_package.py\x60 :\n${ticks}text\n${trimmed}\n${ticks}\nPeux-tu analyser et corriger ce problème ?\n`;
    if (chatInjector?.insertPrompt?.(prompt, true)) tokenBudget?.recordPayload(prompt);
    updateIndicators?.();
  }

  /** Démarre la génération du package en streaming et suit sa progression. */
  triggerBuildPackage() {
    const { els, sendBgMessage, setBtnState, updateIndicators } = this.ctx;
    const panel = this.ensureBuildPanel();
    if (!els.buildBtn || els.buildBtn.disabled || panel?.isRunning) { if (panel?.isRunning && !panel.panelEl) panel.toggle(); return; }
    els.buildBtn.disabled = true;
    setBtnState(els.buildBtn, "running", "⏳ Génération...");
    panel?.open("⏳ Exécution de build_package.py en cours...", "", true, "Build package", this.getSelectedProject());
    updateIndicators?.();
    sendBgMessage({ type: "START_BUILD_PACKAGE" }, (startRes) => {
      const errTxt = String(startRes?.error || "");
      if (errTxt === "not_found") { panel?.appendChunk("Mode streaming indisponible. Exécution synchrone...\n"); sendBgMessage({ type: "BUILD_PACKAGE" }, (r) => this.finalizeBuildPackage(r)); return; }
      if (!startRes?.ok && !/déjà en cours/i.test(errTxt)) { this.finalizeBuildPackage(startRes); return; }
      let offset = 0;
      if (window.__gmcBuildStreamTimer) clearInterval(window.__gmcBuildStreamTimer);
      window.__gmcBuildStreamTimer = setInterval(() => {
        sendBgMessage({ type: "POLL_BUILD_STREAM", offset }, (snap) => {
          if (!snap?.ok) return;
          if (snap.chunk) panel?.appendChunk(snap.chunk);
          offset = Number(snap.offset || offset);
          if (!snap.running) { clearInterval(window.__gmcBuildStreamTimer); window.__gmcBuildStreamTimer = null; this.finalizeBuildPackage(snap); }
        });
      }, 300);
    });
  }

  /** Exécute l'action contextuelle prioritaire affichée près du compositeur (hors tests). */
  executeGuidedAction() {
    const actionId = typeof this.ctx.getGuidedActionId === "function" ? this.ctx.getGuidedActionId() : "";
    const { blockManager, chatInjector, gitManager, tokenBudget } = this.ctx;
    if (actionId === "fix_syntax") {
      this.auto?.resetSyntaxAttempts(this.ctx.getWatcherState()?.lastEvent || "");
      this.auto?.sendSyntaxErrorToAi();
      return;
    }
    if (actionId === "commit_msg") {
      const msgPrompt = gitManager.buildCommitMessageOnlyPrompt();
      blockManager.resetAutoSuiteQuota();
      tokenBudget?.recordPayload(msgPrompt);
      chatInjector.insertPrompt(msgPrompt, true);
      this.ctx.clearCommitMsgFlag();
    }
  }

  /** Met à jour l'état du watcher et délègue les automatisations. */
  handleStateUpdate(nextState) {
    const isNowRunning = Boolean(nextState?.running);
    if (isNowRunning && !this.wasWatcherRunning) this.auto?.enableAutoFixOnStart();
    this.wasWatcherRunning = isNowRunning;
    this.ctx.setWatcherState(nextState);
    this.ctx.updateIndicators();
    this.auto?.evaluateState(nextState);
  }

  /** Ouvre une nouvelle conversation vierge après confirmation. */
  openFreshChat() {
    if (typeof window.confirm === "function" && !window.confirm("Ouvrir un nouveau chat ?\nLa discussion actuelle sera perdue.")) return;
    const { els, gitManager } = this.ctx;
    if (els.newChatBtn) { els.newChatBtn.disabled = true; els.newChatBtn.textContent = "⏳ Nouveau chat..."; }
    chrome.storage?.local?.remove?.("pendingFreshExportAt");
    window.location.href = gitManager?.uiHelper?.buildFreshChatUrl ? gitManager.uiHelper.buildFreshChatUrl(window.location.href) : "/search?udm=50";
  }

  /** Bascule le projet actif et réinitialise l'état des tests et du commit. */
  switchActiveProject(nextProject) {
    const { testActions, gitManager, exportMenu, todoPanel, sendBgMessage, clearCommitMsgFlag, updateIndicators } = this.ctx;
    if (testActions) {
      testActions.lastFailedTests = []; testActions.lastTestsPassed = false;
      testActions.lastPassedEventSnapshot = null; testActions.lastUncoveredReport = "";
      testActions.lastCoveragePercent = null; testActions.lastFailureReport = "";
      testActions.panel?.close?.(); testActions.argsMenu?.close?.();
      testActions.resetTestsButton?.();
    }
    gitManager?.close?.(); exportMenu?.close?.(); todoPanel?.close?.();
    clearCommitMsgFlag?.();
    sendBgMessage({ type: "SET_ACTIVE_PROJECT", project: String(nextProject || "").trim() }, (st) => {
      if (st) this.handleStateUpdate(st); else updateIndicators?.();
    });
  }

  /** Ouvre ou ferme la popin TODO.md pour le projet sélectionné. */
  toggleTodoPanel() {
    const { els, todoPanel, sendBgMessage, setBtnState } = this.ctx;
    if (!todoPanel) return;
    if (todoPanel.panelEl) { todoPanel.close(); return; }
    const proj = this.getSelectedProject();
    if (els.todoBtn) els.todoBtn.disabled = true;
    sendBgMessage({ type: "GET_TODO_FILE", project: proj }, (res) => {
      if (els.todoBtn) els.todoBtn.disabled = false;
      if (!res?.ok) {
        if (els.todoBtn) { setBtnState(els.todoBtn, "fail", "❌ TODO introuvable"); setTimeout(() => setBtnState(els.todoBtn, null, "📝 TODO"), 2000); }
        return;
      }
      todoPanel.open(res.filename || "TODO.md", res.content || "", proj);
    });
  }

  /** Ouvre la popin Git status du projet sélectionné. */
  openGitStatusPanel(ev) {
    ev?.preventDefault?.(); ev?.stopPropagation?.(); ev?.stopImmediatePropagation?.();
    const { els, gitManager, sendBgMessage, setBtnState } = this.ctx;
    els.gitBtn?.blur?.();
    gitManager.armHostMicGuard?.(900);
    if (gitManager.panelEl) { gitManager.close(); return; }
    const proj = this.getSelectedProject();
    setBtnState(els.gitBtn, "running", "⏳ Git...");
    sendBgMessage({ type: "GIT_STATUS", project: proj }, (res) => {
      if (!res?.ok) return setBtnState(els.gitBtn, "fail", "❌ Erreur Git");
      const entries = res.entries || [];
      if (entries.length === 0) { setBtnState(els.gitBtn, "pass", "✅ Aucun changement"); setTimeout(() => setBtnState(els.gitBtn, null, "🔀 Modifications Git"), 2200); return; }
      setBtnState(els.gitBtn, null, "🔀 Modifications Git");
      gitManager.open(entries, proj);
    });
  }

  /** Ouvre ou ferme le menu d'export du projet sélectionné. */
  openExportMenu() {
    const { exportMenu, sendBgMessage, triggerProjectExport } = this.ctx;
    if (!exportMenu) { triggerProjectExport("full", []); return; }
    if (exportMenu.menuEl) { exportMenu.close(); return; }
    const proj = this.getSelectedProject();
    sendBgMessage({ type: "EXPORT_FOLDERS" }, (res) => exportMenu.toggle((m, sub, ext) => triggerProjectExport(m, sub, ext), res?.folders || [], proj, res?.extras || []));
  }

  /** Attache tous les écouteurs de clics de la barre flottante et Alt+P/S/T. */
  bindAll() {
    const { els, blockManager, chatInjector, gitManager, testActions, eventHistoryPanel, sendBgMessage, tokenBudget, updateIndicators } = this.ctx;
    this.auto?.loadPrefs();
    els.projectSelect?.addEventListener("change", () => this.switchActiveProject(els.projectSelect.value));
    els.budgetPill?.addEventListener("click", () => { tokenBudget?.reset(); updateIndicators?.(); });
    els.newChatBtn?.addEventListener("click", () => this.openFreshChat());
    els.guidedBtn?.addEventListener("click", () => this.executeGuidedAction());
    els.autoSyntaxBtn?.addEventListener("click", () => { if (!this.auto) return; this.auto.autoFixEnabled = !this.auto.autoFixEnabled; this.auto.resetSyntaxAttempts(""); chrome.storage?.local?.set?.({ gmcAutoFix: this.auto.autoFixEnabled }); if (this.auto.autoFixEnabled && this.ctx.getWatcherState()?.hasSyntaxError) this.handleStateUpdate(this.ctx.getWatcherState()); updateIndicators?.(); });
els.autoTestBtn?.addEventListener("click", () => { if (!this.auto) return; this.auto.autoCycleEnabled = !this.auto.autoCycleEnabled; if (this.auto.cycle) { this.auto.cycle.lastRedBlockSig = ""; this.auto.cycle.lastPromptSig = ""; } chrome.storage?.local?.set?.({ gmcAutoCycle: this.auto.autoCycleEnabled }); this.syncToggleButtons(); if (this.auto.autoCycleEnabled) this.processScannedBlocks(); });
els.statusPill?.addEventListener("click", () => { if (this.ctx.getWatcherState()?.running || this.ctx.isStarting()) return; this.auto?.enableAutoFixOnStart(); this.ctx.setStarting(true); els.statusPill.textContent = "⏳ Démarrage..."; chrome.storage?.local?.get?.(["savedExtraArgs"], (res) => { sendBgMessage({ type: "START_WATCHER", targetDir: ".", extraArgs: (res.savedExtraArgs || "").trim() }, (reply) => { this.ctx.setStarting(false); if (reply?.state) this.handleStateUpdate(reply.state); else this.ctx.updateIndicators(); }); }); });
els.commitMsgBtn?.addEventListener("click", () => { const p = gitManager.buildCommitMessageOnlyPrompt(); blockManager.resetAutoSuiteQuota(); tokenBudget?.recordPayload(p); chatInjector.insertPrompt(p, true); this.ctx.clearCommitMsgFlag(); });
els.eventPill?.addEventListener("click", (e) => { e?.preventDefault?.(); e?.stopPropagation?.(); eventHistoryPanel?.toggle(() => this.ctx.getWatcherState()); });
els.yesBtn?.addEventListener("click", () => { blockManager.resetAutoSuiteQuota(); chatInjector.insertPrompt("Oui", true); });
els.nextBtn?.addEventListener("click", () => { blockManager.resetAutoSuiteQuota(); chatInjector.insertPrompt("Continue", true); });
els.excuseBtn?.addEventListener("click", () => chatInjector.insertPrompt(this.ctx.composerUi.pickExcuse(), false));
els.gitBtn?.addEventListener("click", (e) => this.openGitStatusPanel(e));
els.todoBtn?.addEventListener("click", (e) => { e?.preventDefault?.(); e?.stopPropagation?.(); this.toggleTodoPanel(); });
els.buildBtn?.addEventListener("click", () => this.triggerBuildPackage());
els.buildLogBtn?.addEventListener("click", () => this.ensureBuildPanel()?.toggle());
els.exportBtn?.addEventListener("click", () => this.openExportMenu());
els.testLogBtn?.addEventListener("click", () => testActions.panel.toggle());
els.purgeBtn?.addEventListener("click", () => blockManager.purgeAll());
document.addEventListener("keydown", (e) => { if (!e.altKey || e.ctrlKey || e.metaKey) return; const k = e.key.toLowerCase(); if (k === "p") { e.preventDefault(); blockManager.copyAndPurgeAll(); } else if (k === "s") { e.preventDefault(); blockManager.resetAutoSuiteQuota(); chatInjector.insertPrompt("Continue", true); } else if (k === "t" && !els.testsBtn?.disabled) { e.preventDefault(); els.testsBtn?.click(); } });
}
}
window.GmcContentEventsController = ContentEventsController;

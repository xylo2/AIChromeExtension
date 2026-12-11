// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Écouteurs DOM, raccourcis clavier, actions projet, Git, TODO et build_package.py.
 * Note : envoi de « Continue » (jamais « Suite » seul -> erreurs serveur IA).
 */
class ContentEventsController {
  /** Initialise le contrôleur d'événements et ses assistants. */
  constructor(ctx) {
    this.ctx = ctx;
    this.auto = window.GmcContentAutomationHelper ? new window.GmcContentAutomationHelper(ctx) : null;
    if (this.ctx?.testActions && this.auto?.cycle) {
      this.ctx.testActions.onAutoTestResult = (passed) => this.auto.cycle.onAutoTestRunResult(passed);
    }
    this.buildRunner = window.GmcBuildPackageRunner ? new window.GmcBuildPackageRunner(ctx, () => this.getSelectedProject()) : null;
    this.wasWatcherRunning = false;
  }

  /** Retourne le nom du sous-dossier projet actif dans l'interface web. */
  getSelectedProject() {
    const selVal = this.ctx.els?.projectSelect?.value;
    return typeof selVal === "string" ? selVal.trim() : String(this.ctx.getWatcherState?.()?.activeProject || "").trim();
  }

  /** Indique si l'auto-fix prend déjà en charge l'erreur courante. */
  isAutoFixHandlingCurrentError() { return Boolean(this.auto?.isHandlingCurrentError()); }

  /** Synchronise le texte, aria-pressed et les classes CSS des bascules Auto. */
  syncToggleButtons() { this.auto?.syncToggleButtons(); }

  /** Évalue les blocs scannés lorsque le cycle automatique complet est actif. */
  processScannedBlocks() { this.auto?.processScannedBlocks(this.ctx.blockManager); }

  /** Exécute la demande de message de commit avec pièce jointe diff + documentation. */
  triggerCommitMessageRequest() {
    const { blockManager, chatInjector, gitManager, tokenBudget, sendBgMessage } = this.ctx;
    const onPrepared = (prompt, ctxBody) => {
      blockManager?.resetAutoSuiteQuota?.();
      tokenBudget?.recordPayload?.(prompt + (ctxBody ? "\n" + ctxBody : ""));
      this.ctx.clearCommitMsgFlag?.();
    };
    if (typeof gitManager?.requestCommitMessageWithContext === "function") {
      gitManager.requestCommitMessageWithContext(sendBgMessage, onPrepared, this.getSelectedProject());
      return;
    }
    const msgPrompt = gitManager.buildCommitMessageOnlyPrompt();
    if (!msgPrompt) return;
    onPrepared(msgPrompt, "");
    chatInjector.insertPrompt(msgPrompt, true);
  }
  /** Exécute l'action contextuelle prioritaire affichée près du compositeur (hors tests). */
  executeGuidedAction() {
    const actionId = typeof this.ctx.getGuidedActionId === "function" ? this.ctx.getGuidedActionId() : "";
    if (actionId === "fix_syntax") {
      this.auto?.resetSyntaxAttempts(this.ctx.getWatcherState()?.lastEvent || "");
      this.auto?.sendSyntaxErrorToAi();
    } else if (actionId === "commit_msg") {
      this.triggerCommitMessageRequest();
    }
  }

  /** Demande à l'IA si l'estimation courante du nombre de tokens utilisés est correcte. */
  verifyTokenEstimateWithAi() {
    const { tokenBudget, chatInjector, blockManager, updateIndicators } = this.ctx;
    const prompt = typeof tokenBudget?.buildVerificationPrompt === "function"
      ? tokenBudget.buildVerificationPrompt()
      : "Peux-tu me confirmer si l'estimation actuelle de tokens utilisés dans notre discussion est correcte ?";
    blockManager?.resetAutoSuiteQuota?.();
    tokenBudget?.recordPayload?.(prompt);
    chatInjector?.insertPrompt?.(prompt, true);
    updateIndicators?.();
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
    if (this.ctx.els.newChatBtn) { this.ctx.els.newChatBtn.disabled = true; this.ctx.els.newChatBtn.textContent = "⏳ Nouveau chat..."; }
    chrome.storage?.local?.remove?.("pendingFreshExportAt");
    window.location.href = this.ctx.gitManager?.uiHelper?.buildFreshChatUrl ? this.ctx.gitManager.uiHelper.buildFreshChatUrl(window.location.href) : "/search?udm=50";
  }

  /** Bascule le projet actif isolément pour cet onglet sans écraser les autres onglets. */
  switchActiveProject(nextProject) {
    const { testActions, gitManager, exportMenu, todoPanel, promptTemplates, sendBgMessage, clearCommitMsgFlag, updateIndicators } = this.ctx;
    const cleanProj = String(nextProject || "").trim();
    this.ctx.persistTabProject?.(cleanProj);
    if (testActions) {
      Object.assign(testActions, { lastFailedTests: [], lastTestsPassed: false, lastPassedEventSnapshot: null, lastUncoveredReport: "", lastCoveragePercent: null, lastFailureReport: "" });
      testActions.panel?.close?.(); testActions.argsMenu?.close?.(); testActions.resetTestsButton?.();
    }
    gitManager?.close?.(); exportMenu?.close?.(); todoPanel?.close?.(); promptTemplates?.closeMenu?.(); clearCommitMsgFlag?.();
    promptTemplates?.syncFromServer?.(cleanProj);
    sendBgMessage({ type: "REFRESH_STATUS", project: cleanProj }, (st) => {
      if (st) this.handleStateUpdate({ ...st, activeProject: cleanProj });
      else { this.ctx.setWatcherState?.({ ...(this.ctx.getWatcherState?.() || {}), activeProject: cleanProj }); updateIndicators?.(); }
    });
  }
  /** Ouvre ou ferme la popin TODO.md à onglets pour le projet sélectionné. */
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
      todoPanel.open(res.filename || "TODO.md", res.content || "", proj, res.files || null);
    });
  }

  /** Ouvre la popin Git status du projet sélectionné. */
  openGitStatusPanel(ev) {
    ev?.preventDefault?.(); ev?.stopPropagation?.(); ev?.stopImmediatePropagation?.();
    const { els, gitManager, sendBgMessage, setBtnState } = this.ctx;
    els.gitBtn?.blur?.(); gitManager.armHostMicGuard?.(900);
    if (gitManager.panelEl) { gitManager.close(); return; }
    const proj = this.getSelectedProject();
    setBtnState(els.gitBtn, "running", "⏳ Git...");
    sendBgMessage({ type: "GIT_STATUS", project: proj }, (res) => {
      if (!res?.ok) {
        const errDetail = String(res?.error || "Erreur Git inconnue");
        if (els.gitBtn) els.gitBtn.title = errDetail;
        return setBtnState(els.gitBtn, "fail", `❌ ${errDetail.slice(0, 32)}`);
      }
      const entries = res.entries || [];
      if (entries.length === 0) {
        setBtnState(els.gitBtn, "pass", "✅ Aucun changement");
        setTimeout(() => setBtnState(els.gitBtn, null, "🔀 Modifications Git"), 2200);
        return;
      }
      setBtnState(els.gitBtn, null, "🔀 Modifications Git");
      gitManager.open(entries, proj);
    });
  }

  /** Ouvre ou ferme le menu d'export du projet sélectionné. */
  openExportMenu() {
    const { exportMenu, sendBgMessage, triggerProjectExport } = this.ctx;
    const proj = this.getSelectedProject();
    if (!exportMenu) { triggerProjectExport("full", []); return; }
    if (exportMenu.menuEl) { exportMenu.close(); return; }
    sendBgMessage({ type: "EXPORT_FOLDERS", project: proj }, (res) => exportMenu.toggle((m, sub, ext) => triggerProjectExport(m, sub, ext), res?.folders || [], proj, res?.extras || []));
  }
  /** Affiche une alerte avec la commande d'enregistrement Native Messaging en cas d'échec. */
  static showStartErrorDialog(reply) {
    if (typeof document === "undefined" || !document.body?.appendChild) return;
    document.querySelector?.(".gmc-start-error-panel")?.remove?.();
    const extId = (typeof chrome !== "undefined" && chrome.runtime?.id) ? chrome.runtime.id : "<ID_EXTENSION>";
    const fallbackCmd = `python "C:\\git\\tools\\watch_clipboard\\install_native_host.py" ${extId}`;
    const rawCmd = String(reply?.installCommand || (reply?.missingHost ? fallbackCmd : "")).trim();
    const installCmd = rawCmd.replace(/([\\/])tools\1tools\1watch_clipboard/gi, "$1tools$1watch_clipboard");
    const detail = String(reply?.error || reply?.response?.error || (reply?.ok ? "Le démon a démarré mais le serveur HTTP 127.0.0.1:18765 ne répond pas." : "Échec du démarrage natif de watch_clipboard.")).trim();
    const mk = (tag, cls, txt = "") => { const e = document.createElement(tag); e.className = cls; if (txt) e.textContent = txt; return e; };
    const panel = mk("div", "gmc-git-panel gmc-start-error-panel");
    const header = mk("div", "gmc-git-panel-header", reply?.missingHost ? "⚠️ Autorisation Native Messaging requise" : "❌ Échec démarrage Watch Clipboard");
    const body = mk("div", "gmc-git-panel-list"); body.appendChild(mk("div", "gmc-git-item-row", detail));
    const actions = mk("div", "gmc-git-panel-actions");
    if (installCmd) {
      body.append(mk("div", "gmc-git-item-row", "Exécute cette commande dans PowerShell (en tant qu'Administrateur) pour enregistrer l'ID de l'extension :"), mk("pre", "gmc-test-output-pre", installCmd));
      const copyBtn = mk("button", "gmc-git-btn-validate", "📋 Copier la commande"); copyBtn.type = "button";
      copyBtn.addEventListener("click", async (e) => { e?.stopPropagation?.(); try { await navigator.clipboard.writeText(installCmd); } catch (_err) {} copyBtn.textContent = "✅ Copié !"; });
      actions.appendChild(copyBtn);
    }
    const closeBtn = mk("button", "gmc-git-btn-close", "Fermer"); closeBtn.type = "button";
    closeBtn.addEventListener("click", (e) => { e?.stopPropagation?.(); panel.remove(); });
    actions.appendChild(closeBtn); panel.append(header, body, actions); document.body.appendChild(panel);
    window.GmcPanelDragHelper?.attach?.(panel, header, "start_error_panel");
  }

  /** Démarre le watcher local sur clic de la pastille OFF et affiche l'aide en cas d'échec. */
  startWatcherFromPill() {
    const { els, sendBgMessage } = this.ctx;
    if (this.ctx.getWatcherState()?.running || this.ctx.isStarting()) return;
    this.auto?.enableAutoFixOnStart(); this.ctx.setStarting(true); els.statusPill.textContent = "⏳ Démarrage...";
    chrome.storage?.local?.get?.(["savedExtraArgs", "browserCloseTimeoutSec"], (res) => {
      sendBgMessage({ type: "START_WATCHER", targetDir: ".", extraArgs: (res?.savedExtraArgs || "").trim(), browserCloseTimeoutSec: res?.browserCloseTimeoutSec }, (reply) => {
        this.ctx.setStarting(false);
        if (reply?.state) this.handleStateUpdate(reply.state); else this.ctx.updateIndicators();
        if (!reply?.ok || (reply?.state && !reply.state.running)) ContentEventsController.showStartErrorDialog(reply || {});
      });
    });
  }
  /** Attache les bascules Auto-fix et Cycle ON/OFF et les raccourcis clavier. */
  bindAutoToggles() {
    const { els, updateIndicators, blockManager, chatInjector } = this.ctx;
    els.autoSyntaxBtn?.addEventListener("click", () => {
      if (!this.auto) return;
      this.auto.autoFixEnabled = !this.auto.autoFixEnabled; this.auto.resetSyntaxAttempts("");
      chrome.storage?.local?.set?.({ gmcAutoFix: this.auto.autoFixEnabled });
      if (this.auto.autoFixEnabled && this.ctx.getWatcherState()?.hasSyntaxError) this.handleStateUpdate(this.ctx.getWatcherState());
      updateIndicators?.();
    });
    els.autoTestBtn?.addEventListener("click", () => {
      if (!this.auto) return;
      this.auto.autoCycleEnabled = !this.auto.autoCycleEnabled;
      if (this.auto.cycle) { this.auto.cycle.lastRedBlockSig = ""; this.auto.cycle.lastPromptSig = ""; }
      chrome.storage?.local?.set?.({ gmcAutoCycle: this.auto.autoCycleEnabled });
      this.syncToggleButtons(); if (this.auto.autoCycleEnabled) this.processScannedBlocks();
    });
    document.addEventListener("keydown", (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === "p") { e.preventDefault(); blockManager.copyAndPurgeAll(); }
      else if (k === "s") { e.preventDefault(); blockManager.resetAutoSuiteQuota(); chatInjector.insertPrompt("Continue", true); }
      else if (k === "t" && !els.testsBtn?.disabled) { e.preventDefault(); els.testsBtn?.click(); }
    });
  }

  /** Attache tous les écouteurs de clics de la barre flottante. */
  bindAll() {
    const { els, blockManager, chatInjector, testActions, eventHistoryPanel, promptTemplates } = this.ctx;
    this.auto?.loadPrefs(); this.bindAutoToggles();
    els.projectSelect?.addEventListener("change", () => this.switchActiveProject(els.projectSelect.value));
    els.budgetPill?.addEventListener("click", () => this.verifyTokenEstimateWithAi());
    els.newChatBtn?.addEventListener("click", () => this.openFreshChat());
    els.guidedBtn?.addEventListener("click", () => this.executeGuidedAction());
    els.statusPill?.addEventListener("click", () => this.startWatcherFromPill());
    els.commitMsgBtn?.addEventListener("click", () => this.triggerCommitMessageRequest());
    els.eventPill?.addEventListener("click", (e) => { e?.preventDefault?.(); e?.stopPropagation?.(); eventHistoryPanel?.toggle(() => this.ctx.getWatcherState()); });
    els.yesBtn?.addEventListener("click", () => { blockManager.resetAutoSuiteQuota(); chatInjector.insertPrompt("Oui", true); });
    els.nextBtn?.addEventListener("click", () => { blockManager.resetAutoSuiteQuota(); chatInjector.insertPrompt("Continue", true); });
    els.consignesBtn?.addEventListener("click", (e) => { e?.preventDefault?.(); e?.stopPropagation?.(); promptTemplates?.toggleMenu?.(els.consignesBtn, chatInjector); });
    document.addEventListener?.("click", (e) => { if (promptTemplates?.menuEl && !promptTemplates.menuEl.contains(e.target) && e.target !== els.consignesBtn) promptTemplates.closeMenu(); });
    els.excuseBtn?.addEventListener("click", () => chatInjector.insertPrompt(this.ctx.composerUi.pickExcuse(), false));
    els.gitBtn?.addEventListener("click", (e) => this.openGitStatusPanel(e));
    els.todoBtn?.addEventListener("click", (e) => { e?.preventDefault?.(); e?.stopPropagation?.(); this.toggleTodoPanel(); });
    els.buildBtn?.addEventListener("click", () => this.buildRunner?.trigger());
    els.buildLogBtn?.addEventListener("click", () => this.buildRunner?.ensurePanel()?.toggle());
    els.exportBtn?.addEventListener("click", () => this.openExportMenu());
    els.testLogBtn?.addEventListener("click", () => testActions.panel.toggle());
    els.purgeBtn?.addEventListener("click", () => blockManager.purgeAll());
  }
}
window.GmcContentEventsController = ContentEventsController;

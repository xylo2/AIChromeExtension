// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Écouteurs DOM, raccourcis clavier, auto-fix syntaxique, auto-tests et build.
 */
class ContentEventsController {
  /** Initialise l'état des automatisations et compteurs de tentatives. */
  constructor(ctx) {
    this.ctx = ctx;
    this.autoFixEnabled = true;
    this.autoTestEnabled = false;
    this.lastAutoSyntaxSig = "";
    this.autoSyntaxAttemptsByFile = new Map();
    this.MAX_AUTO_SYNTAX_PER_FILE = 2;
    this.lastAutoTestEventSig = "";
    this.wasWatcherRunning = false;
    this.autoFixNoticeTimer = null;
    this.autoFixNoticeLabel = "";
  }

  /** Réactive et réinitialise le compteur auto-fix au démarrage. */
  enableAutoFixOnServiceStart() {
    this.autoFixEnabled = true;
    this.autoSyntaxAttemptsByFile.clear();
    this.lastAutoSyntaxSig = "";
    this.clearAutoFixNotice();
    chrome.storage?.local?.set?.({ gmcAutoFix: true });
    this.syncToggleButtons();
  }

  /** Charge les préférences d'automatisation depuis le stockage local. */
  loadPrefs() {
    this.autoFixEnabled = true;
    this.syncToggleButtons();
    chrome.storage?.local?.set?.({ gmcAutoFix: true });
    chrome.storage?.local?.get?.(["gmcAutoTest"], (res) => {
      if (typeof res?.gmcAutoTest === "boolean") {
        this.autoTestEnabled = res.gmcAutoTest;
      }
      this.syncToggleButtons();
    });
  }
  /** Annule le minuteur de notification visuelle d'envoi auto-fix. */
  clearAutoFixNotice() {
    if (this.autoFixNoticeTimer) {
      clearTimeout(this.autoFixNoticeTimer);
      this.autoFixNoticeTimer = null;
    }
    this.autoFixNoticeLabel = "";
  }

  /** Affiche temporairement sur Auto-fix le fichier et le numéro d'essai. */
  notifyAutoFixTriggered(fileKey, attemptNum) {
    const shortName = String(fileKey || "fichier").split(/[\\/]/).pop();
    const maxTries = this.MAX_AUTO_SYNTAX_PER_FILE;
    this.clearAutoFixNotice();
    this.autoFixNoticeLabel = `⚡ Auto-fix envoyé (${shortName} ${attemptNum}/${maxTries})`;
    this.syncToggleButtons();
    this.autoFixNoticeTimer = setTimeout(() => {
      this.autoFixNoticeTimer = null;
      this.autoFixNoticeLabel = "";
      this.syncToggleButtons();
    }, 6500);
  }

  /** Retourne le nom du sous-dossier projet actif dans l'interface web. */
  getSelectedProject() {
    const selVal = this.ctx.els?.projectSelect?.value;
    if (typeof selVal === "string") return selVal.trim();
    return String(this.ctx.getWatcherState?.()?.activeProject || "").trim();
  }

  /** Indique si l'auto-fix prend déjà en charge l'erreur courante. */
  isAutoFixHandlingCurrentError() {
    const st = this.ctx.getWatcherState?.();
    if (!this.autoFixEnabled || !st?.hasSyntaxError) return false;
    const fk = this.extractSyntaxEventFile(st.lastEvent || "") || "__default__";
    const tries = this.autoSyntaxAttemptsByFile.get(fk) || 0;
    return tries < this.MAX_AUTO_SYNTAX_PER_FILE || Boolean(this.autoFixNoticeLabel);
  }
  /** Synchronise le texte et les classes CSS des boutons Auto-fix/tests. */
  syncToggleButtons() {
    const { els } = this.ctx;
    if (els.autoSyntaxBtn) {
      const hasNotice = Boolean(this.autoFixNoticeLabel);
      els.autoSyntaxBtn.classList.toggle("state-running", hasNotice);
      els.autoSyntaxBtn.classList.toggle("state-pass", this.autoFixEnabled && !hasNotice);
      const fallback = this.autoFixEnabled ? "⚡ Auto-fix: ON" : "⚡ Auto-fix: OFF";
      els.autoSyntaxBtn.textContent = this.autoFixNoticeLabel || fallback;
    }
    if (els.autoTestBtn) {
      els.autoTestBtn.textContent = this.autoTestEnabled ? "🧪 Auto-tests: ON" : "🧪 Auto-tests: OFF";
      els.autoTestBtn.classList.toggle("state-pass", this.autoTestEnabled);
    }
  }

  /** Extrait le nom de fichier depuis un événement de type [SYNTAXE]. */
  extractSyntaxEventFile(evSig) {
    const m = String(evSig || "").match(/^\[SYNTAXE\]\s+([^\s(]+)/);
    return m ? m.at(1) : "";
  }

  /** Remet à zéro le compteur d'essais auto-fix pour un fichier donné. */
  resetSyntaxAttemptsForEvent(evSig) {
    const fk = this.extractSyntaxEventFile(evSig);
    if (fk) this.autoSyntaxAttemptsByFile.delete(fk);
    else this.autoSyntaxAttemptsByFile.clear();
    this.lastAutoSyntaxSig = "";
    this.clearAutoFixNotice();
    this.syncToggleButtons();
  }

  /** Récupère l'erreur de syntaxe auprès du watcher et l'insère au chat. */
  sendSyntaxErrorToAi(fallbackText = "", onSent = null) {
    const { blockManager, sendBgMessage, chatInjector, tokenBudget, updateIndicators } = this.ctx;
    blockManager.resetAutoSuiteQuota();
    sendBgMessage({ type: "GET_SYNTAX_ERROR" }, (res) => {
      const err = res?.syntax_error;
      const ticks = String.fromCharCode(96).repeat(3);
      const prompt = (res?.ok && err?.file)
        ? `Erreur de syntaxe détectée dans \x60${err.file}\x60 (${err.message}) :\n${ticks}text\n${err.snippet || ""}\n${ticks}\nPeux-tu corriger ce fichier ?`
        : fallbackText;
      if (!prompt) return;
      tokenBudget?.recordPayload(prompt);
      const sent = chatInjector.insertPrompt(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
      if (sent && typeof onSent === "function") onSent(err?.file || "");
      updateIndicators?.();
    });
  }
  /** Exécute l'action contextuelle prioritaire affichée près du compositeur. */
  executeGuidedAction() {
    const actionId = typeof this.ctx.getGuidedActionId === "function"
      ? this.ctx.getGuidedActionId() : "";
    const { els, blockManager, chatInjector, gitManager, tokenBudget, testActions } = this.ctx;
    if (actionId === "fix_syntax") {
      this.resetSyntaxAttemptsForEvent(this.ctx.getWatcherState()?.lastEvent || "");
      this.sendSyntaxErrorToAi();
      return;
    }
    if (actionId === "copy_suite") {
      blockManager.copyAndPurgeAll();
      return;
    }
    if (actionId === "commit_msg") {
      const msgPrompt = gitManager.buildCommitMessageOnlyPrompt();
      blockManager.resetAutoSuiteQuota();
      tokenBudget?.recordPayload(msgPrompt);
      chatInjector.insertPrompt(msgPrompt, true);
      this.ctx.clearCommitMsgFlag();
      return;
    }
    if (actionId === "rerun_failed") {
      testActions?.startTestExecution?.(true, true);
      return;
    }
    if (actionId === "run_tests") {
      if (typeof testActions?.startTestExecution === "function") {
        testActions.startTestExecution(false, false);
      } else {
        els.testsBtn?.click();
      }
    }
  }

  /** Crée ou retourne le panneau de sortie dédié au script build_package.py. */
  ensureBuildPanel() {
    if (!this.buildPanel && window.GmcTestOutputPanelManager) {
      this.buildPanel = new window.GmcTestOutputPanelManager(
        this.ctx.chatInjector,
        () => this.ctx.sendBgMessage({ type: "STOP_BUILD_PACKAGE" }, () => {}),
        () => this.ctx.setBtnState(this.ctx.els.buildBtn, null, "🔨 Build")
      );
    }
    return this.buildPanel;
  }
  /** Finalise l'affichage de build_package.py (succès, arrêt ou erreur). */
  finalizeBuildPackage(res) {
    const { els, setBtnState, chatInjector, tokenBudget, updateIndicators } = this.ctx;
    const panel = this.ensureBuildPanel();
    els.buildBtn.disabled = false;
    if (this.buildAutoCloseTimer) {
      clearTimeout(this.buildAutoCloseTimer);
      this.buildAutoCloseTimer = null;
    }
    if (res?.stopped) {
      setBtnState(els.buildBtn, "fail", "⏹️ Build arrêté");
      panel?.finish(false, panel.fullReport || "Génération du package arrêtée.", true);
      updateIndicators?.();
      return;
    }
    const finalReport = String(res?.output ?? panel?.fullReport ?? "").trim();
    if (res?.ok) {
      panel?.finish(true, finalReport || "Package généré avec succès.", false);
      els.buildBtn.title = finalReport || "Package généré avec succès";
      setBtnState(els.buildBtn, "pass", "✅ Build OK");
      this.buildAutoCloseTimer = setTimeout(() => {
        this.buildAutoCloseTimer = null;
        setBtnState(els.buildBtn, null, "🔨 Build");
        els.buildBtn.title = "Générer le package (tools/build_package.py)";
      }, 3500);
      updateIndicators?.();
      return;
    }
    const errTxt = String(res?.error || finalReport || "Erreur lors de build_package.py.");
    panel?.finish(false, errTxt, false);
    els.buildBtn.title = errTxt;
    setBtnState(els.buildBtn, "fail", "❌ Build KO");
    const ticks = String.fromCharCode(96).repeat(3);
    const prompt = `Échec lors de l'exécution de \x60tools/build_package.py\x60 :\n${ticks}text\n${trimmedErrHead(errTxt)}\n${ticks}\nPeux-tu analyser et corriger ce problème ?\n`;
    if (chatInjector?.insertPrompt?.(prompt, true)) tokenBudget?.recordPayload(prompt);
    updateIndicators?.();
  }
  /** Démarre la génération du package en streaming et suit sa progression. */
  triggerBuildPackage() {
    const { els, sendBgMessage, setBtnState, updateIndicators } = this.ctx;
    const panel = this.ensureBuildPanel();
    if (!els.buildBtn || els.buildBtn.disabled || panel?.isRunning) {
      if (panel?.isRunning && !panel.panelEl) panel.toggle();
      return;
    }
    els.buildBtn.disabled = true;
    setBtnState(els.buildBtn, "running", "⏳ Build...");
    panel?.open("⏳ Exécution de build_package.py en cours...", "", true, "Build package", this.getSelectedProject());
    updateIndicators?.();
    sendBgMessage({ type: "START_BUILD_PACKAGE" }, (startRes) => {
      const errTxt = String(startRes?.error || "");
      if (errTxt === "not_found") {
        panel?.appendChunk("Mode streaming indisponible. Exécution synchrone...\n");
        sendBgMessage({ type: "BUILD_PACKAGE" }, (r) => this.finalizeBuildPackage(r));
        return;
      }
      if (!startRes?.ok && !/déjà en cours/i.test(errTxt)) {
        this.finalizeBuildPackage(startRes);
        return;
      }
      let offset = 0;
      if (window.__gmcBuildStreamTimer) clearInterval(window.__gmcBuildStreamTimer);
      window.__gmcBuildStreamTimer = setInterval(() => {
        sendBgMessage({ type: "POLL_BUILD_STREAM", offset }, (snap) => {
          if (!snap?.ok) return;
          if (snap.chunk) panel?.appendChunk(snap.chunk);
          offset = Number(snap.offset || offset);
          if (!snap.running) {
            clearInterval(window.__gmcBuildStreamTimer);
            window.__gmcBuildStreamTimer = null;
            this.finalizeBuildPackage(snap);
          }
        });
      }, 300);
    });
  }
  /** Déclenche le flux Git en 1 clic (diff ou message de commit). */
  triggerQuickCommitFlow() {
    const { els, blockManager, chatInjector, gitManager, sendBgMessage, setBtnState, tokenBudget, updateIndicators } = this.ctx;
    gitManager.armHostMicGuard?.(900);
    blockManager.resetAutoSuiteQuota();
    if (typeof this.ctx.canRequestCommitMsg === "function" && this.ctx.canRequestCommitMsg()) {
      const msgOnly = gitManager.buildCommitMessageOnlyPrompt();
      tokenBudget?.recordPayload(msgOnly);
      chatInjector.insertPrompt(msgOnly, true);
      this.ctx.clearCommitMsgFlag();
      return;
    }
    const proj = this.getSelectedProject();
    const btn = els.composerCommitBtn || els.gitBtn;
    const origText = btn ? btn.textContent : "💬 Commit";
    if (btn) { btn.disabled = true; btn.textContent = "⏳ Diff..."; }
    sendBgMessage({ type: "GIT_STATUS", project: proj }, (res) => {
      const entries = res?.entries || [];
      if (!res?.ok || entries.length === 0) {
        if (btn) {
          btn.disabled = false;
          btn.textContent = res?.ok ? "✅ Rien à committer" : "❌ Erreur Git";
          setTimeout(() => { btn.textContent = origText; }, 2000);
        }
        return;
      }
      const files = entries.map((e) => e.path).filter(Boolean);
      gitManager.lastValidatedFiles = [...files];
      chrome.storage?.local?.set?.({ savedGitSelectedFiles: files });
      sendBgMessage({ type: "GIT_DIFF_SELECTED", files, project: proj }, (diffRes) => {
        if (btn) { btn.disabled = false; btn.textContent = origText; }
        if (!diffRes?.ok) { setBtnState(els.gitBtn, "fail", "❌ Erreur diff"); return; }
        const diffName = diffRes.filename || "git_changes.diff.txt";
        const diffContent = String(diffRes.content || diffRes.diff || "");
        const commitPrompt = gitManager.buildCommitPrompt(files, diffName);
        const estTok = Number(diffRes.estimated_tokens || 0) + (tokenBudget?.estimateTokens(commitPrompt) || 0);
        tokenBudget?.recordPayload(diffContent + "\n" + commitPrompt, estTok);
        if (diffContent) chatInjector.dropFile(diffName, diffContent, false);
        chatInjector.insertPrompt(commitPrompt, { minDelayMs: 1600, maxWaitMs: 7000, waitForFile: diffContent ? diffName : "" });
        this.ctx.clearCommitMsgFlag();
        updateIndicators?.();
      });
    });
  }
  /** Met à jour l'état du watcher et déclenche auto-fix ou auto-tests. */
  handleStateUpdate(nextState) {
    const isNowRunning = Boolean(nextState?.running);
    if (isNowRunning && !this.wasWatcherRunning) this.enableAutoFixOnServiceStart();
    this.wasWatcherRunning = isNowRunning;
    this.ctx.setWatcherState(nextState);
    this.ctx.updateIndicators();
    const evSig = String(nextState?.lastEvent || "");
    const okMatch = evSig.match(/^\[(?:OK|COMPLET)\]\s+([^\s(]+)/);
    if (okMatch) this.autoSyntaxAttemptsByFile.delete(okMatch.at(1));
    if (this.autoFixEnabled && nextState?.hasSyntaxError && evSig) {
      if (evSig !== this.lastAutoSyntaxSig) {
        this.lastAutoSyntaxSig = evSig;
        const fk = this.extractSyntaxEventFile(evSig) || "__default__";
        const tries = this.autoSyntaxAttemptsByFile.get(fk) || 0;
        if (tries >= this.MAX_AUTO_SYNTAX_PER_FILE) {
          this.clearAutoFixNotice();
          if (this.ctx.els.autoSyntaxBtn) this.ctx.els.autoSyntaxBtn.textContent = "⏸️ Auto-fix max (" + fk + ")";
          this.ctx.updateIndicators();
          return;
        }
        const nextTry = tries + 1;
        this.autoSyntaxAttemptsByFile.set(fk, nextTry);
        this.sendSyntaxErrorToAi(evSig, (rf) => this.notifyAutoFixTriggered(rf || fk, nextTry));
      }
      return;
    }
    if (!nextState?.hasSyntaxError) this.lastAutoSyntaxSig = "";
    if (this.autoTestEnabled && nextState?.running && nextState?.hasRunTestsClip && !nextState?.hasSyntaxError && /^\[(?:OK|COMPLET)\]/.test(evSig)) {
      if (evSig !== this.lastAutoTestEventSig && !this.ctx.testActions?.panel?.isRunning) {
        this.lastAutoTestEventSig = evSig;
        if (typeof this.ctx.testActions?.startTestExecution === "function") this.ctx.testActions.startTestExecution(false, false);
        else this.ctx.els.testsBtn?.click();
      }
    }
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
      if (typeof testActions.resetTestsButton === "function") testActions.resetTestsButton();
    }
    gitManager?.close?.(); exportMenu?.close?.(); todoPanel?.close?.();
    if (typeof clearCommitMsgFlag === "function") clearCommitMsgFlag();
    sendBgMessage({ type: "SET_ACTIVE_PROJECT", project: String(nextProject || "").trim() }, (st) => {
      if (st) this.handleStateUpdate(st); else if (typeof updateIndicators === "function") updateIndicators();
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
      if (entries.length === 0) {
        setBtnState(els.gitBtn, "pass", "✅ Aucun changement");
        setTimeout(() => setBtnState(els.gitBtn, null, "🔀 Git status"), 2200);
        return;
      }
      setBtnState(els.gitBtn, null, "🔀 Git status");
      gitManager.open(entries, proj);
    });
  }

  /** Ouvre ou ferme le menu d'export du projet sélectionné. */
  openExportMenu() {
    const { exportMenu, sendBgMessage, triggerProjectExport } = this.ctx;
    if (!exportMenu) { triggerProjectExport("full", []); return; }
    if (exportMenu.menuEl) { exportMenu.close(); return; }
    const proj = this.getSelectedProject();
    sendBgMessage({ type: "EXPORT_FOLDERS" }, (res) => exportMenu.toggle((m, sub) => triggerProjectExport(m, sub), res?.folders || [], proj));
  }
  /** Attache tous les écouteurs de clics de la barre flottante et Alt+P/S/T. */
  bindAll() {
    const { els, blockManager, chatInjector, gitManager, testActions, eventHistoryPanel, sendBgMessage, tokenBudget, updateIndicators } = this.ctx;
    this.loadPrefs();
    els.projectSelect?.addEventListener("change", () => this.switchActiveProject(els.projectSelect.value));
    els.budgetPill?.addEventListener("click", () => { tokenBudget?.reset(); updateIndicators?.(); });
    els.newChatBtn?.addEventListener("click", () => this.openFreshChat());
    els.guidedBtn?.addEventListener("click", () => this.executeGuidedAction());
    els.autoSyntaxBtn?.addEventListener("click", () => { this.autoFixEnabled = !this.autoFixEnabled; this.autoSyntaxAttemptsByFile.clear(); this.lastAutoSyntaxSig = ""; this.clearAutoFixNotice(); chrome.storage?.local?.set?.({ gmcAutoFix: this.autoFixEnabled }); this.syncToggleButtons(); if (this.autoFixEnabled && this.ctx.getWatcherState()?.hasSyntaxError) this.handleStateUpdate(this.ctx.getWatcherState()); updateIndicators?.(); });
    els.autoTestBtn?.addEventListener("click", () => { this.autoTestEnabled = !this.autoTestEnabled; chrome.storage?.local?.set?.({ gmcAutoTest: this.autoTestEnabled }); this.syncToggleButtons(); });
    els.statusPill?.addEventListener("click", () => { if (this.ctx.getWatcherState()?.running || this.ctx.isStarting()) return; this.enableAutoFixOnServiceStart(); this.ctx.setStarting(true); els.statusPill.textContent = "⏳ Démarrage..."; chrome.storage?.local?.get?.(["savedExtraArgs"], (res) => { sendBgMessage({ type: "START_WATCHER", targetDir: ".", extraArgs: (res.savedExtraArgs || "").trim() }, (reply) => { this.ctx.setStarting(false); if (reply?.state) this.handleStateUpdate(reply.state); else this.ctx.updateIndicators(); }); }); });
    els.copyPurgeAllBtn?.addEventListener("click", () => blockManager.copyAndPurgeAll());
    els.commitMsgBtn?.addEventListener("click", () => { const p = gitManager.buildCommitMessageOnlyPrompt(); blockManager.resetAutoSuiteQuota(); tokenBudget?.recordPayload(p); chatInjector.insertPrompt(p, true); this.ctx.clearCommitMsgFlag(); });
    els.composerCommitBtn?.addEventListener("click", (e) => { e?.preventDefault?.(); e?.stopPropagation?.(); e?.stopImmediatePropagation?.(); els.composerCommitBtn?.blur?.(); this.triggerQuickCommitFlow(); });
    els.eventPill?.addEventListener("click", (e) => { e?.preventDefault?.(); e?.stopPropagation?.(); if (eventHistoryPanel) eventHistoryPanel.toggle(() => this.ctx.getWatcherState()); });
    els.yesBtn?.addEventListener("click", () => { blockManager.resetAutoSuiteQuota(); chatInjector.insertPrompt("Oui", true); });
    // Note : le mot « Suite » seul en entrée provoque des plantages / erreurs internes côté serveur IA.
    els.nextBtn?.addEventListener("click", () => { blockManager.resetAutoSuiteQuota(); chatInjector.insertPrompt("Continue", true); });
    els.excuseBtn?.addEventListener("click", () => chatInjector.insertPrompt(this.ctx.composerUi.pickExcuse(), false));
    els.gitBtn?.addEventListener("click", (e) => this.openGitStatusPanel(e));
    els.todoBtn?.addEventListener("click", (e) => { e?.preventDefault?.(); e?.stopPropagation?.(); this.toggleTodoPanel(); });
    els.buildBtn?.addEventListener("click", () => this.triggerBuildPackage());
    els.buildLogBtn?.addEventListener("click", () => this.ensureBuildPanel()?.toggle());
    els.exportBtn?.addEventListener("click", () => this.openExportMenu());
    els.testLogBtn?.addEventListener("click", () => testActions.panel.toggle());
    els.purgeBtn?.addEventListener("click", () => blockManager.purgeAll());
    document.addEventListener("keydown", (e) => { if (!e.altKey || e.ctrlKey || e.metaKey) return; const k = e.key.toLowerCase(); if (k === "p") { e.preventDefault(); blockManager.copyAndPurgeAll(); } else if (k === "s") { e.preventDefault(); blockManager.resetAutoSuiteQuota(); /* « Suite » seul fait planter le serveur IA */ chatInjector.insertPrompt("Continue", true); } else if (k === "t" && !els.testsBtn?.disabled) { e.preventDefault(); els.testsBtn?.click(); } });
  }
}

/** Tronque une erreur brute à 3200 caractères et ajoute un marqueur explicite. */
function trimmedErrHead(errTxt) {
  const raw = String(errTxt || "");
  return raw.length <= 3200 ? raw : raw.slice(0, 3200).trim() + "\n[... tronqué ...]";
}
window.GmcContentEventsController = ContentEventsController;

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Écouteurs DOM, raccourcis clavier, actions projet, Git, TODO et build.
 * Note : envoi de « Continue » (jamais « Suite » seul).
 */
class ContentEventsController {
  /** Initialise le contrôleur d'événements et ses assistants. */
  constructor(ctx) {
    this.ctx = ctx;
    this.auto = window.GmcContentAutomationHelper
      ? new window.GmcContentAutomationHelper(ctx)
      : null;
    if (this.ctx?.testActions && this.auto?.cycle) {
      this.ctx.testActions.onAutoTestResult = (passed) => (
        this.auto.cycle.onAutoTestRunResult(passed)
      );
    }
    this.buildRunner = window.GmcBuildPackageRunner
      ? new window.GmcBuildPackageRunner(ctx, () => this.getSelectedProject())
      : null;
    this.wasWatcherRunning = false;
    this.isOpeningTodo = false;
  }

  /** Retourne le nom du sous-dossier projet actif dans l'interface web. */
  getSelectedProject() {
    const selVal = this.ctx.els?.projectSelect?.value;
    if (typeof selVal === "string") return selVal.trim();
    const activeProj = this.ctx.getWatcherState?.()?.activeProject || "";
    return String(activeProj).trim();
  }

  /** Indique si l'auto-fix prend déjà en charge l'erreur courante. */
  isAutoFixHandlingCurrentError() {
    return Boolean(this.auto?.isHandlingCurrentError());
  }

  /** Synchronise le texte, aria-pressed et les classes CSS des bascules. */
  syncToggleButtons() {
    this.auto?.syncToggleButtons();
  }

  /** Évalue les blocs scannés lorsque le cycle automatique est actif. */
  processScannedBlocks() {
    this.auto?.processScannedBlocks(this.ctx.blockManager);
  }
  /** Exécute la demande de message de commit avec diff + documentation. */
  triggerCommitMessageRequest() {
    const {
      els, blockManager, chatInjector, gitManager, tokenBudget, sendBgMessage
    } = this.ctx;
    const commitBtn = els?.commitMsgBtn || null;
    /** Réinitialise le quota, comptabilise les tokens et efface le flag. */
    const onPrepared = (prompt, ctxBody) => {
      blockManager?.resetAutoSuiteQuota?.();
      const fullTxt = prompt + (ctxBody ? "\n" + ctxBody : "");
      tokenBudget?.recordPayload?.(fullTxt);
      setTimeout(() => this.ctx.clearCommitMsgFlag?.(), commitBtn ? 2050 : 0);
    };
    if (typeof gitManager?.requestCommitMessageWithContext === "function") {
      gitManager.requestCommitMessageWithContext(
        sendBgMessage, onPrepared, this.getSelectedProject(), commitBtn
      );
      return;
    }
    const msgPrompt = gitManager.buildCommitMessageOnlyPrompt();
    if (!msgPrompt) return;
    onPrepared(msgPrompt, "");
    chatInjector.insertPrompt(msgPrompt, true);
  }

  /** Exécute l'action contextuelle prioritaire affichée près du champ. */
  executeGuidedAction() {
    const actionId = typeof this.ctx.getGuidedActionId === "function"
      ? this.ctx.getGuidedActionId()
      : "";
    if (actionId === "fix_syntax") {
      const lastEv = this.ctx.getWatcherState()?.lastEvent || "";
      this.auto?.resetSyntaxAttempts(lastEv);
      this.auto?.sendSyntaxErrorToAi();
    } else if (actionId === "commit_msg") {
      this.triggerCommitMessageRequest();
    }
  }

  /** Demande à l'IA si l'estimation courante de tokens est correcte. */
  verifyTokenEstimateWithAi() {
    const {
      tokenBudget, chatInjector, blockManager, updateIndicators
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
  handleStateUpdate(nextState) {
    const isNowRunning = Boolean(nextState?.running);
    const shouldEnableFix = isNowRunning
      && !this.wasWatcherRunning
      && this.auto?.autoFixEnabled !== false;
    if (shouldEnableFix) this.auto?.enableAutoFixOnStart();
    this.wasWatcherRunning = isNowRunning;
    this.ctx.setWatcherState(nextState);
    this.ctx.updateIndicators();
    this.auto?.evaluateState(nextState);
  }

  /** Ouvre une nouvelle conversation vierge après confirmation. */
  openFreshChat() {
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
  switchActiveProject(nextProject) {
    if (window.GmcWatcherStartDialogHelper?.switchActiveProject) {
      window.GmcWatcherStartDialogHelper.switchActiveProject(this, nextProject);
      return;
    }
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
  toggleTodoPanel() {
    if (window.GmcWatcherStartDialogHelper?.toggleTodoPanel) {
      window.GmcWatcherStartDialogHelper.toggleTodoPanel(this);
      return;
    }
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
        const fn = res.filename || "TODO.md";
        todoPanel.open(fn, res.content || "", proj, res.files || null);
      }
    });
  }

  /** Ouvre la popin Git status du projet sélectionné. */
  openGitStatusPanel(ev) {
    if (window.GmcWatcherStartDialogHelper?.openGitStatusPanel) {
      window.GmcWatcherStartDialogHelper.openGitStatusPanel(this, ev);
      return;
    }
    const { gitManager, sendBgMessage } = this.ctx;
    const proj = this.getSelectedProject();
    sendBgMessage({ type: "GIT_STATUS", project: proj }, (res) => {
      if (res?.ok && res.entries?.length) {
        gitManager.open(res.entries, proj);
      }
    });
  }

  /** Ouvre ou ferme le menu d'export du projet sélectionné. */
  openExportMenu() {
    if (window.GmcWatcherStartDialogHelper?.openExportMenu) {
      window.GmcWatcherStartDialogHelper.openExportMenu(this);
      return;
    }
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
      exportMenu.toggle(
        (m, sub, ext) => triggerProjectExport(m, sub, ext),
        res?.folders || [], proj, res?.extras || []
      );
    });
  }

  /** Délègue la popin d'erreur Native Messaging à WatcherStartDialogHelper. */
  static showStartErrorDialog(reply) {
    window.GmcWatcherStartDialogHelper?.showStartErrorDialog?.(reply);
  }

  /** Démarre le watcher local sur clic de la pastille OFF. */
  startWatcherFromPill() {
    window.GmcWatcherStartDialogHelper?.startFromPill?.(this);
  }

  /** Attache tous les écouteurs de clics de la barre flottante. */
  bindAll() {
    this.auto?.loadPrefs();
    if (window.GmcContentEventsBindingsHelper) {
      window.GmcContentEventsBindingsHelper.bindAll(this);
      return;
    }
    const { els, blockManager, chatInjector, testActions, eventHistoryPanel } = this.ctx;
    els.projectSelect?.addEventListener(
      "change", () => this.switchActiveProject(els.projectSelect.value)
    );
    els.budgetPill?.addEventListener("click", () => this.verifyTokenEstimateWithAi());
    els.newChatBtn?.addEventListener("click", () => this.openFreshChat());
    els.guidedBtn?.addEventListener("click", () => this.executeGuidedAction());
    els.statusPill?.addEventListener("click", () => this.startWatcherFromPill());
    els.commitMsgBtn?.addEventListener("click", () => this.triggerCommitMessageRequest());
    els.eventPill?.addEventListener("click", () => {
      eventHistoryPanel?.toggle(() => this.ctx.getWatcherState());
    });
    els.gitBtn?.addEventListener("click", (e) => this.openGitStatusPanel(e));
    els.todoBtn?.addEventListener("click", () => this.toggleTodoPanel());
    els.buildBtn?.addEventListener("click", () => this.buildRunner?.trigger());
    els.buildLogBtn?.addEventListener("click", () => this.buildRunner?.ensurePanel()?.toggle());
    els.exportBtn?.addEventListener("click", () => this.openExportMenu());
    els.testLogBtn?.addEventListener("click", () => testActions.panel.toggle());
    els.purgeBtn?.addEventListener("click", () => blockManager.purgeAll());
    els.nextBtn?.addEventListener("click", () => {
      blockManager.resetAutoSuiteQuota();
      chatInjector.insertPrompt("Continue", true);
    });
  }
}
window.GmcContentEventsController = ContentEventsController;

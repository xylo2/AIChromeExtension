// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Gestion du cycle d'exécution des tests unitaires, relance KO et couverture par projet.
 */
class TestActionsController {
  /** Initialise les contrôles de tests, le panneau de logs et les écouteurs. */
  constructor(
    chatInjector, sendBgMessage, setBtnState, buttons,
    getWatcherState, onRefreshUi, budgetManager = null, onOpenGitStatus = null
  ) {
    this.chat = chatInjector;
    this.sendBgMessage = sendBgMessage;
    this.setBtnState = setBtnState;
    this.testsBtn = buttons.testsBtn;
    this.rerunFailedBtn = buttons.rerunFailedBtn || null;
    this.coverageBtn = buttons.coverageBtn;
    this.getWatcherState = getWatcherState;
    this.onRefreshUi = onRefreshUi;
    this.budget = budgetManager;
    this.MAX_PROMPT_REPORT_CHARS = 6500;
    this.NON_CODE_EXT_RE = /\.(?:md|markdown|txt|rst)$/i;
    this.lastUncoveredReport = "";
    this.lastCoveragePercent = null;
    this.lastTestsPassed = false;
    this.isCoverageOnlyFailure = false;
    this.lastPassedEventSnapshot = null;
    this.lastSentFailureSig = "";
    this.lastFailureEventSnapshot = null;
    this.lastFailureReport = "";
    this.lastRunEventSnapshot = null;
    this.lastObservedFileEvent = null;
    this.lastFailedTests = new Array();
    this.isTargetedRun = false;
    this.runningProject = "";
    this.lastExtraArgs = new Array();
    this.argsMenu = window.GmcTestArgsMenuManager
      ? new window.GmcTestArgsMenuManager() : null;
    this.panel = new window.GmcTestOutputPanelManager(
      chatInjector,
      () => this.sendBgMessage({ type: "STOP_PROJECT_TESTS", project: this.runningProject || this.getCurrentProject() }, () => {}),
      () => this.resetTestsButton(),
      onOpenGitStatus
    );
    this.bindEvents();
  }

  /** Retourne le projet actif pour cet onglet. */
  getCurrentProject() {
    return String(this.getWatcherState?.()?.activeProject || "").trim();
  }

  /** Recense tous les fichiers encore en [ATTENTE] dans l'historique du watcher. */
  collectPendingIncompleteFiles(st) {
    return window.GmcTestActionsHelper
      ? window.GmcTestActionsHelper.collectPendingIncompleteFiles(st) : new Array();
  }

  /** Extrait les noms techniques des tests en échec depuis un rapport. */
  extractFailedTestNames(reportText) {
    return window.GmcTestActionsHelper
      ? window.GmcTestActionsHelper.extractFailedTestNames(reportText) : new Array();
  }

  /** Tronque un rapport volumineux avant insertion dans le prompt. */
  truncateReportForPrompt(reportText) {
    return window.GmcTestActionsHelper
      ? window.GmcTestActionsHelper.truncateReportForPrompt(
        reportText, this.MAX_PROMPT_REPORT_CHARS
      ) : String(reportText || "");
  }
  /** Indique si l'événement concerne un fichier de code. */
  isCodeFileEvent(eventStr) {
    return window.GmcTestActionsHelper
      ? window.GmcTestActionsHelper.isCodeFileEvent(
        eventStr, this.NON_CODE_EXT_RE
      ) : false;
  }

  /** Extrait le pourcentage numérique global depuis le rapport de couverture. */
  parseCoveragePercent(reportText) {
    return window.GmcTestActionsHelper
      ? window.GmcTestActionsHelper.parseCoveragePercent(reportText) : null;
  }

  /** Construit les surcharges transitoires d'options CLI pour une relance KO. */
  buildFailedOverrides(argSpecs, failedList) {
    return window.GmcTestActionsHelper
      ? window.GmcTestActionsHelper.buildFailedOverrides(argSpecs, failedList) : {};
  }

  /** Extrait les tests KO effectivement cochés dans extraArgs. */
  resolveChosenFailedTests(extraArgs, fallbackList) {
    return window.GmcTestActionsHelper
      ? window.GmcTestActionsHelper.resolveChosenFailedTests(
        extraArgs, fallbackList, this.argsMenu
      ) : new Array(...(fallbackList || new Array()));
  }

  /** Détecte un statut non fonctionnel ou fichier incomplet bloquant les tests. */
  getBlockingStatusReason() {
    const st = this.getWatcherState?.();
    if (!st) return "";
    const pending = this.collectPendingIncompleteFiles(st);
    if (pending.length > 0) {
      return `fichier(s) incomplet(s) en [ATTENTE] : ${pending.join(", ")}`;
    }
    const ev = String(st.lastEvent || "").trim();
    if (st.hasSyntaxError || /^\[SYNTAXE\]/i.test(ev)) {
      return ev || "Erreur de syntaxe détectée";
    }
    if (st.hasHeaderError || /^\[ENT[ÊE]TE CASS[ÉE]\]/i.test(ev)) {
      return ev || "En-tête FILE/FILE_PART cassé";
    }
    if (/^\[(?:ATTENTE|BLOQU[EÉ])\]/i.test(ev)) return ev;
    return "";
  }

  /** Réinitialise le libellé et l'état visuel du bouton principal des tests. */
  resetTestsButton() {
    this.setBtnState(this.testsBtn, null, "🧪 Lancer les tests");
    if (this.rerunFailedBtn) {
      const cnt = this.lastFailedTests.length;
      this.setBtnState(this.rerunFailedBtn, null, `🎯 Relancer les tests KO (${cnt})`);
    }
  }

  /** Calcule une empreinte normalisée d'un rapport d'échec pour éviter les doublons. */
  computeFailureSignature(reportText) {
    return String(reportText || "").replace(/\s+/g, " ").trim().slice(0, 400);
  }

  /** Indique si un échec de tests non encore résolu est mémorisé. */
  hasPendingFailure() {
    return Boolean(this.lastFailureReport && !this.lastTestsPassed);
  }

  /** Retourne la liste des tests KO mémorisés lors de la dernière exécution. */
  getFailedTests() {
    return new Array(...this.lastFailedTests);
  }

  /** Indique si la fenêtre d'options CLI est actuellement affichée. */
  isArgsMenuOpen() {
    const el = this.argsMenu?.menuEl;
    const inBody = typeof document?.body?.contains !== "function"
      || document.body.contains(el);
    return Boolean(el && el.isConnected !== false && inBody);
  }
  /** Réinitialise l'état du bouton principal sur nouveau code en préservant les KO. */
  invalidateOnNewFiles() {
    const curEv = this.getWatcherState()?.lastEvent ?? null;
    if (!curEv || curEv === this.lastObservedFileEvent) return;
    this.lastObservedFileEvent = curEv;
    if (!this.isCodeFileEvent(curEv)) return;
    const hasRun = Boolean(
      this.lastTestsPassed || this.lastFailureReport || this.panel.fullReport
    );
    if (!hasRun || this.panel.isRunning || curEv === this.lastRunEventSnapshot) return;
    this.lastTestsPassed = false;
    this.isCoverageOnlyFailure = false;
    this.lastPassedEventSnapshot = null;
    this.lastUncoveredReport = "";
    this.lastCoveragePercent = null;
    this.lastSentFailureSig = "";
    this.lastFailureEventSnapshot = null;
    this.lastFailureReport = "";
    this.panel.fullReport = "";
    this.panel.detailedReport = "";
    this.panel.artifacts = new Array();
    this.panel.passed = false;
    this.panel.hasFinished = false;
    this.panel.wasStopped = false;
    this.panel.close();
    this.resetTestsButton();
    this.renderCoverageIndicator();
  }

  /** Met à jour l'affichage des boutons de tests, couverture et relance KO. */
  renderCoverageIndicator() {
    const st = this.getWatcherState();
    const active = Boolean(st?.running && st.hasRunTestsClip);
    const blockingReason = this.getBlockingStatusReason();
    const isBlocked = Boolean(blockingReason);
    if (this.testsBtn) {
      this.testsBtn.disabled = Boolean(this.panel.isRunning || isBlocked);
      if (!this.panel.isRunning) {
        this.testsBtn.title = isBlocked
          ? `Exécution bloquée — ${blockingReason}` : "Exécuter la suite de tests";
      }
    }
    this.syncRerunAndCoverageButtons(active, isBlocked, blockingReason);
  }

  /** Synchronise les boutons Relancer KO et Couverture selon le dernier bilan. */
  syncRerunAndCoverageButtons(active, isBlocked, blockingReason) {
    if (this.rerunFailedBtn) {
      const hasFailed = active && this.lastFailedTests.length > 0;
      this.rerunFailedBtn.style.display = hasFailed ? "inline-flex" : "none";
      this.rerunFailedBtn.disabled = Boolean(this.panel.isRunning || isBlocked);
      if (hasFailed && !this.panel.isRunning) {
        const cnt = this.lastFailedTests.length;
        this.rerunFailedBtn.textContent = `🎯 Relancer les tests KO (${cnt})`;
        this.rerunFailedBtn.title = isBlocked
          ? `Exécution bloquée — ${blockingReason}` : "Relancer uniquement les tests KO";
      }
    }
    const showCov = active && (this.lastTestsPassed || this.isCoverageOnlyFailure)
      && Boolean(this.lastUncoveredReport);
    if (!showCov) { this.coverageBtn.style.display = "none"; return; }
    this.coverageBtn.style.display = "inline-flex";
    const pct = this.lastCoveragePercent ?? this.parseCoveragePercent(this.lastUncoveredReport);
    const isFull = !this.isCoverageOnlyFailure && pct !== null && pct >= 100;
    this.coverageBtn.classList.toggle("state-pass", isFull);
    this.coverageBtn.classList.toggle(
      "state-fail", this.isCoverageOnlyFailure || (pct !== null && pct < 70)
    );
    const pctTag = pct !== null ? ` (${pct.toFixed(1)}%)` : "";
    this.coverageBtn.textContent = this.isCoverageOnlyFailure
      ? `📊 Couverture insuffisante${pctTag}`
      : (isFull ? "✅ Couv. 100.0%" : `📊 Couverture de tests${pctTag}`);
  }

  /** Met à jour en direct le compteur d'avancement des tests. */
  updateLiveProgress(progress) {
    if (!progress || typeof progress !== "object") return;
    const done = Number(progress.completed || 0);
    const total = Number(progress.total || 0);
    const cur = String(progress.current || "").trim();
    if (done === 0 && total === 0 && !cur) return;
    const countLabel = total > 0 ? `${done}/${total}` : `${done}`;
    const btn = this.isTargetedRun ? (this.rerunFailedBtn || this.testsBtn) : this.testsBtn;
    const prefix = this.isTargetedRun ? "⏳ KO" : "⏳ Tests";
    this.setBtnState(btn, "running", `${prefix} (${countLabel})...`);
    if (this.panel.headerEl) {
      const suffix = cur ? ` — ${cur}` : "";
      this.panel.headerEl.textContent = this.panel.formatHeaderTitle(
        `⏳ Tests (${countLabel})${suffix}`
      );
    }
  }

  /** Déclenche l'exécution ciblée d'un seul fichier de test ou nom de test. */
  runSingleFileTest(fileTarget) {
    const clean = String(fileTarget || "").trim().split("/").pop();
    if (clean) this.startTestExecution(false, true, ["--no-clipboard"], [clean]);
  }

  /** Délègue l'ouverture des options CLI à TestRunnerLauncherHelper. */
  openTestArgsOrStart(isTrustedClick = true, onlyFailed = false, retryCount = 0) {
    window.GmcTestRunnerLauncherHelper?.openArgsOrStart(this, isTrustedClick, onlyFailed, retryCount);
  }

  /** Délègue le démarrage des tests à TestRunnerLauncherHelper. */
  startTestExecution(onlyFailed = false, isTrustedClick = true, extraArgs = null, explicitTargets = null) {
    window.GmcTestRunnerLauncherHelper?.startExecution(this, onlyFailed, isTrustedClick, extraArgs, explicitTargets);
  }

  /** Délègue la finalisation des tests à TestRunnerLauncherHelper. */
  async finalizeTestRun(res) {
    await window.GmcTestRunnerLauncherHelper?.finalize(this, res);
  }

  /** Interroge périodiquement le flux de sortie des tests en cours pour le projet actif. */
  startPollingStream(initialOffset = 0, project = "") {
    let offset = initialOffset;
    const targetProj = String(project || this.runningProject || "");
    if (window.__gmcStreamTimer) clearInterval(window.__gmcStreamTimer);
    window.__gmcStreamTimer = setInterval(() => {
      this.sendBgMessage({ type: "POLL_TEST_STREAM", offset, project: targetProj }, (snap) => {
        if (!snap?.ok) return;
        if (snap.chunk) this.panel.appendChunk(snap.chunk);
        if (snap.progress) this.updateLiveProgress(snap.progress);
        offset = Number(snap.offset || offset);
        if (!snap.running) {
          clearInterval(window.__gmcStreamTimer);
          window.__gmcStreamTimer = null;
          this.finalizeTestRun(snap);
        }
      });
    }, 300);
  }

  /** Attache les écouteurs sur les boutons Couverture, Lancer les tests et Relancer KO. */
  bindEvents() {
    const ticks = String.fromCharCode(96).repeat(3);
    this.coverageBtn.addEventListener("click", () => {
      if (!this.lastUncoveredReport) return;
      const compactCov = this.truncateReportForPrompt(this.lastUncoveredReport);
      this.chat.insertPrompt(
        "Voici le bilan de couverture et les lignes non encore couvertes par les tests unitaires :\n"
        + ticks + "text\n" + compactCov + "\n" + ticks
        + "\nPeux-tu ajouter ou compléter les tests unitaires pour améliorer la couverture ?\n",
        true
      );
      this.budget?.recordPayload(compactCov);
      this.lastUncoveredReport = "";
      this.lastCoveragePercent = null;
      this.lastTestsPassed = false;
      this.isCoverageOnlyFailure = false;
      this.lastPassedEventSnapshot = null;
      this.renderCoverageIndicator();
    });
    this.testsBtn.addEventListener("click", (ev) => this.openTestArgsOrStart(ev?.isTrusted !== false, false));
    this.rerunFailedBtn?.addEventListener("click", (ev) => this.openTestArgsOrStart(ev?.isTrusted !== false, true));
  }
}
window.GmcTestActionsController = TestActionsController;

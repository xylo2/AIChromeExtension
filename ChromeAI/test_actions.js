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
    if (clean) this.startTestExecution(false, true, new Array("--no-clipboard"), new Array(clean));
  }

  /** Interroge les options CLI du script (avec 1 repli) et ouvre la fenêtre d'options. */
  openTestArgsOrStart(isTrustedClick = true, onlyFailed = false, retryCount = 0) {
    if (this.getBlockingStatusReason()) { this.renderCoverageIndicator(); return; }
    if (this.testsBtn.disabled || this.panel.isRunning) {
      if (!this.panel.panelEl) this.panel.toggle();
      return;
    }
    const targetFailed = onlyFailed ? this.getFailedTests() : new Array();
    if (onlyFailed && targetFailed.length === 0) return;
    if (this.isArgsMenuOpen()) return;
    if (this.argsMenu) this.argsMenu.close();
    if (!this.argsMenu) { this.startTestExecution(onlyFailed, isTrustedClick, new Array()); return; }
    if (isTrustedClick) this.resetTestsButton();
    const activeProj = this.getCurrentProject();
    this.sendBgMessage({ type: "GET_TEST_RUNNER_ARGS", project: activeProj }, (res) => {
      if (this.isArgsMenuOpen()) return;
      if (!res?.ok) {
        if (retryCount < 1) {
          setTimeout(() => this.openTestArgsOrStart(isTrustedClick, onlyFailed, retryCount + 1), 250);
          return;
        }
        const failBtn = onlyFailed ? (this.rerunFailedBtn || this.testsBtn) : this.testsBtn;
        this.setBtnState(failBtn, "fail", "❌ Watcher hors ligne");
        this.sendBgMessage({ type: "REFRESH_STATUS", project: activeProj }, () => {});
        return;
      }
      const specs = Array.isArray(res.args) ? res.args : new Array();
      const sName = res?.script || "tests";
      const overrides = this.buildFailedOverrides(specs, targetFailed);
      const launch = (savedMap) => this.argsMenu.open(
        sName, specs, onlyFailed ? { ...savedMap, coverage_file: "" } : savedMap,
        (chosen) => this.startTestExecution(onlyFailed, isTrustedClick, chosen),
        activeProj, overrides
      );
      if (typeof chrome !== "undefined" && chrome.storage?.local?.get) {
        chrome.storage.local.get("gmcTestRunnerArgValues", (st) => launch(st?.gmcTestRunnerArgValues?.[sName] || {}));
      } else launch({});
    });
  }

  /** Démarre l'exécution de la suite de tests (complète ou ciblée KO) avec extraArgs. */
  startTestExecution(onlyFailed = false, isTrustedClick = true, extraArgs = null, explicitTargets = null) {
    if (this.getBlockingStatusReason()) { this.renderCoverageIndicator(); return; }
    if (this.testsBtn.disabled || this.panel.isRunning) {
      if (!this.panel.panelEl) this.panel.toggle();
      return;
    }
    const rawFailed = Array.isArray(explicitTargets)
      ? explicitTargets : (onlyFailed ? this.getFailedTests() : new Array());
    if (onlyFailed && rawFailed.length === 0) return;
    if (Array.isArray(extraArgs)) this.lastExtraArgs = new Array(...extraArgs);
    const baseExtra = Array.isArray(extraArgs) ? extraArgs : this.lastExtraArgs;
    const targetFailed = Array.isArray(explicitTargets)
      ? explicitTargets : (onlyFailed ? this.resolveChosenFailedTests(baseExtra, rawFailed) : new Array());
    const activeExtra = (onlyFailed || Array.isArray(explicitTargets)) && window.GmcTestActionsHelper
      ? window.GmcTestActionsHelper.stripCoverageArgs(baseExtra) : baseExtra;
    if (onlyFailed && targetFailed.length === 0) return;
    if (isTrustedClick) { this.lastSentFailureSig = ""; this.lastFailureEventSnapshot = null; }
    this.lastFailureReport = "";
    this.isCoverageOnlyFailure = false;
    this.isTargetedRun = targetFailed.length > 0;
    this.isAutoTriggeredRun = !isTrustedClick;
    const curEv = this.getWatcherState()?.lastEvent ?? null;
    this.lastRunEventSnapshot = curEv;
    this.lastObservedFileEvent = curEv;
    const activeProj = this.getCurrentProject();
    this.runningProject = activeProj;
    this.testsBtn.disabled = true;
    if (this.rerunFailedBtn) this.rerunFailedBtn.disabled = true;
    const runBtn = this.isTargetedRun ? (this.rerunFailedBtn || this.testsBtn) : this.testsBtn;
    this.setBtnState(runBtn, "running", this.isTargetedRun ? `⏳ KO (${targetFailed.length})...` : "⏳ Tests...");
    this.lastTestsPassed = false;
    this.lastPassedEventSnapshot = null;
    this.lastUncoveredReport = "";
    this.lastCoveragePercent = null;
    const pTitle = this.isTargetedRun
      ? `⏳ Relance ciblée (${targetFailed.length})...` : "⏳ Exécution des tests en cours...";
    const pSub = this.isTargetedRun ? `Relance ciblée — ${targetFailed.length} cible(s)` : "Suite complète";
    this.panel.open(pTitle, "", true, pSub, activeProj);
    this.onRefreshUi();
    this.sendBgMessage({ type: "START_PROJECT_TESTS", project: activeProj, failedTests: targetFailed, extraArgs: activeExtra }, (startRes) => {
      const errTxt = String(startRes?.error || "");
      if (errTxt === "not_found") {
        this.panel.appendChunk("Mode streaming indisponible. Exécution synchrone...\n");
        this.sendBgMessage({ type: "RUN_PROJECT_TESTS", project: activeProj, injectIntoActiveTab: false, failedTests: targetFailed, extraArgs: activeExtra }, (r) => this.finalizeTestRun(r));
        return;
      }
      if (!startRes?.ok && !/déjà en cours/i.test(errTxt)) { this.finalizeTestRun(startRes); return; }
      this.startPollingStream(0, activeProj);
    });
  }
  /** Traite le résultat final des tests et transmet les échecs au chat. */
  async finalizeTestRun(res) {
    const isBlocked = Boolean(this.getBlockingStatusReason());
    this.testsBtn.disabled = isBlocked;
    if (this.rerunFailedBtn) this.rerunFailedBtn.disabled = isBlocked;
    const wasAutoRun = this.isAutoTriggeredRun;
    this.isAutoTriggeredRun = false;
    const curEv = this.getWatcherState()?.lastEvent ?? null;
    this.lastRunEventSnapshot = curEv;
    this.lastObservedFileEvent = curEv;
    const artifacts = Array.isArray(res?.artifacts) ? res.artifacts : new Array();
    const rawDetail = String(res?.raw_output || "").trim();
    if (!res?.ok && !res?.stopped) {
      this.setBtnState(this.testsBtn, "fail", "❌ Erreur");
      this.panel.finish(false, res?.error || "Erreur d'exécution des tests.", false, artifacts, rawDetail);
      this.onRefreshUi();
      return;
    }
    if (res?.stopped) {
      this.isTargetedRun = false;
      this.resetTestsButton();
      this.panel.finish(false, this.panel.fullReport || "Exécution interrompue.", true, artifacts, rawDetail);
      this.onRefreshUi();
      return;
    }
    const finalReport = String(res.output ?? this.panel.fullReport ?? "").trim();
    this.panel.finish(Boolean(res.passed), finalReport, false, artifacts, rawDetail);
    const haltedByCycle = wasAutoRun && typeof this.onAutoTestResult === "function"
      ? Boolean(this.onAutoTestResult(Boolean(res.passed))) : false;
    if (res.passed) {
      const wasTargeted = this.isTargetedRun;
      this.isTargetedRun = false;
      this.lastFailedTests = new Array();
      this.isCoverageOnlyFailure = false;
      this.resetTestsButton();
      this.setBtnState(this.testsBtn, "pass", wasTargeted ? "✅ Tests KO OK" : "✅ Tests OK");
      this.lastTestsPassed = !wasTargeted;
      this.lastPassedEventSnapshot = !wasTargeted ? curEv : null;
      this.lastSentFailureSig = "";
      this.lastFailureEventSnapshot = null;
      this.lastFailureReport = "";
      this.lastUncoveredReport = wasTargeted ? "" : String(res.uncovered || "").trim();
      this.lastCoveragePercent = this.parseCoveragePercent(this.lastUncoveredReport);
      this.onRefreshUi();
      return;
    }
    this.isTargetedRun = false;
    this.lastFailureReport = finalReport;
    const parsedFailed = this.extractFailedTestNames(finalReport);
    this.lastFailedTests = parsedFailed;
    this.isCoverageOnlyFailure = window.GmcTestActionsHelper
      ? window.GmcTestActionsHelper.isCoverageOnlyFailure(finalReport, parsedFailed) : false;
    if (this.isCoverageOnlyFailure) {
      this.lastUncoveredReport = String(res.uncovered || finalReport).trim();
      this.lastCoveragePercent = this.parseCoveragePercent(this.lastUncoveredReport);
    }
    this.resetTestsButton();
    if (haltedByCycle) {
      this.setBtnState(this.testsBtn, "fail", "⏸️ Cycle arrêté (4 KO)");
      this.onRefreshUi();
      return;
    }
    if (finalReport) {
      const sig = this.computeFailureSignature(finalReport);
      const compactPayload = this.truncateReportForPrompt(finalReport);
      if (sig && sig === this.lastSentFailureSig && curEv === this.lastFailureEventSnapshot) {
        try { await navigator.clipboard.writeText(finalReport); } catch (_err) {}
        this.setBtnState(this.testsBtn, "fail", "⚠️ Échec déjà envoyé");
      } else if (this.chat.insertTestResults(compactPayload, { minDelayMs: 900, maxWaitMs: 5500 })) {
        this.budget?.recordPayload(compactPayload);
        this.lastSentFailureSig = sig;
        this.lastFailureEventSnapshot = curEv;
        this.resetTestsButton();
        this.panel.close();
      } else {
        try { await navigator.clipboard.writeText(finalReport); } catch (_err) {}
        this.setBtnState(this.testsBtn, "fail", "⚠️ Échecs copiés");
      }
    } else this.setBtnState(this.testsBtn, "fail", "⚠️ Échecs (vide)");
    this.onRefreshUi();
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

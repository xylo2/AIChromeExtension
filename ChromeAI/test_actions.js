// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Gestion du cycle d'exécution des tests unitaires, relance des tests KO et couverture.
 */
class TestActionsController {
  /** Initialise les contrôles de tests, le panneau de logs et les écouteurs. */
  constructor(chatInjector, sendBgMessage, setBtnState, buttons, getWatcherState, onRefreshUi, budgetManager = null, onOpenGitStatus = null) {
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
    this.lastPassedEventSnapshot = null;
    this.lastSentFailureSig = "";
    this.lastFailureEventSnapshot = null;
    this.lastFailureReport = "";
    this.lastRunEventSnapshot = null;
    this.lastObservedFileEvent = null;
    this.lastFailedTests = [];
    this.isTargetedRun = false;
    this.lastExtraArgs = [];
    this.argsMenu = window.GmcTestArgsMenuManager ? new window.GmcTestArgsMenuManager() : null;
    this.panel = new window.GmcTestOutputPanelManager(
      chatInjector,
      () => this.sendBgMessage({ type: "STOP_PROJECT_TESTS" }, () => {}),
      () => this.resetTestsButton(),
      onOpenGitStatus
    );
    this.bindEvents();
  }

  /** Recense tous les fichiers encore en [ATTENTE] dans l'historique du watcher. */
  collectPendingIncompleteFiles(st) {
    const latest = new Map();
    const history = Array.isArray(st?.recentEvents) ? st.recentEvents : [];
    const list = st?.lastEvent ? [...history, st.lastEvent] : history;
    for (const rawEv of list) {
      const clean = String(rawEv || "").trim();
      const m = clean.match(/^\[[^\]]+\]\s+([^\s(]+)/);
      if (m) latest.set(m.at(1), clean);
    }
    return Array.from(latest.entries()).filter(([, ev]) => /^\[ATTENTE\]/i.test(ev)).map(([fp]) => fp);
  }
  /** Détecte un statut non fonctionnel ou fichier incomplet bloquant les tests. */
  getBlockingStatusReason() {
    const st = this.getWatcherState?.();
    if (!st) return "";
    const pendingFiles = this.collectPendingIncompleteFiles(st);
    if (pendingFiles.length > 0) return `fichier(s) incomplet(s) en [ATTENTE] : ${pendingFiles.join(", ")}`;
    const ev = String(st.lastEvent || "").trim();
    if (st.hasSyntaxError || /^\[SYNTAXE\]/i.test(ev)) return ev || "Erreur de syntaxe détectée";
    if (st.hasHeaderError || /^\[ENT[ÊE]TE CASS[ÉE]\]/i.test(ev)) return ev || "En-tête FILE/FILE_PART cassé";
    if (/^\[(?:ATTENTE|BLOQU[EÉ])\]/i.test(ev)) return ev;
    return "";
  }

  /** Réinitialise le libellé et l'état visuel du bouton principal des tests. */
  resetTestsButton() {
    this.setBtnState(this.testsBtn, null, "🧪 Lancer les tests");
    if (this.rerunFailedBtn) this.setBtnState(this.rerunFailedBtn, null, `🎯 Relancer les tests KO (${this.lastFailedTests.length})`);
  }

  /** Calcule une empreinte normalisée d'un rapport d'échec pour éviter les doublons. */
  computeFailureSignature(reportText) { return String(reportText || "").replace(/\s+/g, " ").trim().slice(0, 400); }
  /** Indique si un échec de tests non encore résolu est mémorisé. */
  hasPendingFailure() { return Boolean(this.lastFailureReport && !this.lastTestsPassed); }
  /** Retourne la liste des tests KO mémorisés lors de la dernière exécution. */
  getFailedTests() { return [...this.lastFailedTests]; }

  /** Extrait les identifiants des tests en échec depuis un rapport Python ou Node.js. */
  extractFailedTestNames(reportText) {
    const names = [], seen = new Set();
    const pushName = (raw) => {
      const clean = String(raw || "").replace(/\s*\([0-9.]+m?s\)\s*$/, "").trim();
      if (clean && !/\.(?:test|spec)\.(?:js|mjs|cjs|ts)$/i.test(clean) && !seen.has(clean)) { seen.add(clean); names.push(clean); }
    };
    for (const line of String(reportText || "").split("\n")) {
      const trimmed = line.trim();
      const pyMatch = trimmed.match(/^(?:\[DOUBLON\]\s*)?(?:FAIL|ERROR):\s+(.+?)(?:\s+->\s+.*)?$/);
      if (pyMatch) { pushName(pyMatch.at(1)); continue; }
      const jsMatch = trimmed.match(/^[✖✗]\s+(.+)$/);
      if (jsMatch && !/^failing tests:?$/i.test(jsMatch.at(1).trim())) pushName(jsMatch.at(1));
    }
    return names;
  }

  /** Tronque un rapport volumineux avant insertion dans le prompt pour économiser les tokens. */
  truncateReportForPrompt(reportText) {
    const clean = String(reportText || "").trim();
    if (clean.length <= this.MAX_PROMPT_REPORT_CHARS) return clean;
    return `${clean.slice(0, this.MAX_PROMPT_REPORT_CHARS).trim()}\n[... ${clean.length - this.MAX_PROMPT_REPORT_CHARS} caractères tronqués — voir panneau Sortie tests ...]`;
  }

  /** Indique si l'événement concerne un fichier de code (exclut .md, .markdown, .txt, .rst). */
  isCodeFileEvent(eventStr) {
    const clean = String(eventStr || "").trim();
    if (!clean || /^\[(?:ATTENTE|BLOQU[EÉ]|ENT[ÊE]TE CASS[ÉE])\]/i.test(clean)) return false;
    const m = clean.match(/^\[[^\]]+\]\s+([^\s(]+)/);
    return Boolean(m && m.at(1) && !this.NON_CODE_EXT_RE.test(m.at(1)));
  }
  /** Réinitialise l'état du bouton principal sur nouveau code tout en préservant les tests KO. */
  invalidateOnNewFiles() {
    const curEv = this.getWatcherState()?.lastEvent ?? null;
    if (!curEv || curEv === this.lastObservedFileEvent) return;
    this.lastObservedFileEvent = curEv;
    if (!this.isCodeFileEvent(curEv)) return;
    const hasCompletedRun = Boolean(this.lastTestsPassed || this.lastFailureReport || this.panel.fullReport);
    if (!hasCompletedRun || this.panel.isRunning || curEv === this.lastRunEventSnapshot) return;
    this.lastTestsPassed = false; this.lastPassedEventSnapshot = null;
    this.lastUncoveredReport = ""; this.lastCoveragePercent = null;
    this.lastSentFailureSig = ""; this.lastFailureEventSnapshot = null; this.lastFailureReport = "";
    this.panel.fullReport = ""; this.panel.detailedReport = ""; this.panel.artifacts = [];
    this.panel.passed = false; this.panel.hasFinished = false; this.panel.wasStopped = false;
    this.panel.close(); this.resetTestsButton(); this.renderCoverageIndicator();
  }

  /** Extrait le pourcentage numérique global depuis le rapport de couverture. */
  parseCoveragePercent(reportText) {
    const m = String(reportText || "").match(/COUVERTURE GLOBALE\s*:\s*([0-9]+(?:\.[0-9]+)?)%/i);
    return m ? Number.parseFloat(m.at(1)) : null;
  }

  /** Met à jour l'affichage des boutons de tests, couverture et relance KO. */
  renderCoverageIndicator() {
    const st = this.getWatcherState(), active = Boolean(st?.running && st.hasRunTestsClip);
    const blockingReason = this.getBlockingStatusReason(), isBlocked = Boolean(blockingReason);
    if (this.testsBtn) {
      this.testsBtn.disabled = Boolean(this.panel.isRunning || isBlocked);
      if (!this.panel.isRunning) this.testsBtn.title = isBlocked ? `Exécution bloquée — ${blockingReason}` : "Exécuter la suite de tests";
    }
    if (this.rerunFailedBtn) {
      const hasFailed = active && this.lastFailedTests.length > 0;
      this.rerunFailedBtn.style.display = hasFailed ? "inline-flex" : "none";
      this.rerunFailedBtn.disabled = Boolean(this.panel.isRunning || isBlocked);
      if (hasFailed && !this.panel.isRunning) {
        this.rerunFailedBtn.textContent = `🎯 Relancer les tests KO (${this.lastFailedTests.length})`;
        this.rerunFailedBtn.title = isBlocked ? `Exécution bloquée — ${blockingReason}` : "Relancer uniquement les tests KO";
      }
    }
    if (!active || !this.lastTestsPassed || !this.lastUncoveredReport) { this.coverageBtn.style.display = "none"; return; }
    this.coverageBtn.style.display = "inline-flex";
    const pct = this.lastCoveragePercent ?? this.parseCoveragePercent(this.lastUncoveredReport);
    const isFull = pct !== null && pct >= 100;
    this.coverageBtn.classList.toggle("state-pass", isFull);
    this.coverageBtn.classList.toggle("state-fail", pct !== null && pct < 70);
    this.coverageBtn.textContent = isFull ? "✅ Couv. 100.0%" : `📊 Couverture de tests${pct !== null ? ` (${pct.toFixed(1)}%)` : ""}`;
    this.coverageBtn.title = isFull ? "Toutes les lignes exécutables mesurées sont couvertes par les tests" : "Envoyer à l'IA le bilan de couverture";
  }
  /** Met à jour en direct le compteur d'avancement des tests. */
  updateLiveProgress(progress) {
    if (!progress || typeof progress !== "object") return;
    const done = Number(progress.completed || 0), total = Number(progress.total || 0), cur = String(progress.current || "").trim();
    if (done === 0 && total === 0 && !cur) return;
    const countLabel = total > 0 ? `${done}/${total}` : `${done}`;
    this.setBtnState(this.isTargetedRun ? (this.rerunFailedBtn || this.testsBtn) : this.testsBtn, "running", `${this.isTargetedRun ? "⏳ KO" : "⏳ Tests"} (${countLabel})...`);
    if (this.panel.headerEl) this.panel.headerEl.textContent = this.panel.formatHeaderTitle(`⏳ Tests (${countLabel})${cur ? ` — ${cur}` : ""}`);
  }

  /** Construit les surcharges transitoires d'options CLI pour une relance ciblée KO. */
  buildFailedOverrides(argSpecs, failedList) {
    if (!Array.isArray(failedList) || failedList.length === 0) return {};
    const names = new Set((argSpecs || []).map((s) => s.name)), overrides = {};
    if (names.has("failed_tests")) overrides.failed_tests = JSON.stringify(failedList);
    if (names.has("test_name_pattern")) overrides.test_name_pattern = failedList.join("|");
    return overrides;
  }

  /** Extrait les tests KO effectivement cochés dans extraArgs ou repli sur fallbackList. */
  resolveChosenFailedTests(extraArgs, fallbackList) {
    if (Array.isArray(extraArgs)) {
      const idx = extraArgs.indexOf("--failed-tests");
      if (idx >= 0 && idx + 1 < extraArgs.length && this.argsMenu?.parseFailedTestsList) return this.argsMenu.parseFailedTestsList(extraArgs.at(idx + 1));
      const inlineFlag = extraArgs.find((a) => String(a).startsWith("--failed-tests="));
      if (inlineFlag && this.argsMenu?.parseFailedTestsList) return this.argsMenu.parseFailedTestsList(String(inlineFlag).split("=").slice(1).join("="));
    }
    return Array.isArray(fallbackList) ? fallbackList : [];
  }

  /** Interroge les options CLI du script et ouvre la fenêtre d'options si disponible. */
  openTestArgsOrStart(isTrustedClick = true, onlyFailed = false) {
    if (this.getBlockingStatusReason()) { this.renderCoverageIndicator(); return; }
    if (this.testsBtn.disabled || this.panel.isRunning) { if (!this.panel.panelEl) this.panel.toggle(); return; }
    const targetFailed = onlyFailed ? this.getFailedTests() : [];
    if ((onlyFailed && targetFailed.length === 0) || this.argsMenu?.menuEl) return;
    if (!this.argsMenu) { this.startTestExecution(onlyFailed, isTrustedClick, []); return; }
    const activeProj = String(this.getWatcherState?.()?.activeProject || "").trim();
    this.sendBgMessage({ type: "GET_TEST_RUNNER_ARGS" }, (res) => {
      if (this.argsMenu.menuEl) return;
      const specs = Array.isArray(res?.args) ? res.args : [];
      if (!res?.ok || specs.length === 0) { this.startTestExecution(onlyFailed, isTrustedClick, []); return; }
      const sName = res?.script || "tests", overrides = this.buildFailedOverrides(specs, targetFailed);
      const launch = (savedMap) => this.argsMenu.open(sName, specs, savedMap, (chosen) => this.startTestExecution(onlyFailed, isTrustedClick, chosen), activeProj, overrides);
      if (typeof chrome !== "undefined" && chrome.storage?.local?.get) chrome.storage.local.get("gmcTestRunnerArgValues", (st) => launch(st?.gmcTestRunnerArgValues?.[sName] || {}));
      else launch({});
    });
  }
  /** Démarre l'exécution de la suite de tests (complète ou ciblée KO) avec extraArgs. */
  startTestExecution(onlyFailed = false, isTrustedClick = true, extraArgs = null) {
    if (this.getBlockingStatusReason()) { this.renderCoverageIndicator(); return; }
    if (this.testsBtn.disabled || this.panel.isRunning) { if (!this.panel.panelEl) this.panel.toggle(); return; }
    const rawFailed = onlyFailed ? this.getFailedTests() : [];
    if (onlyFailed && rawFailed.length === 0) return;
    if (Array.isArray(extraArgs)) this.lastExtraArgs = [...extraArgs];
    const activeExtra = Array.isArray(extraArgs) ? extraArgs : this.lastExtraArgs;
    const targetFailed = onlyFailed ? this.resolveChosenFailedTests(activeExtra, rawFailed) : [];
    if (onlyFailed && targetFailed.length === 0) return;
    if (isTrustedClick) { this.lastSentFailureSig = ""; this.lastFailureEventSnapshot = null; }
    this.lastFailureReport = ""; this.isTargetedRun = targetFailed.length > 0; this.isAutoTriggeredRun = !isTrustedClick;
    const curEv = this.getWatcherState()?.lastEvent ?? null;
    this.lastRunEventSnapshot = curEv; this.lastObservedFileEvent = curEv;
    const activeProj = String(this.getWatcherState?.()?.activeProject || "").trim();
    this.testsBtn.disabled = true; if (this.rerunFailedBtn) this.rerunFailedBtn.disabled = true;
    this.setBtnState(this.isTargetedRun ? (this.rerunFailedBtn || this.testsBtn) : this.testsBtn, "running", this.isTargetedRun ? `⏳ KO (${targetFailed.length})...` : "⏳ Tests...");
    this.lastTestsPassed = false; this.lastPassedEventSnapshot = null; this.lastUncoveredReport = ""; this.lastCoveragePercent = null;
    this.panel.open(this.isTargetedRun ? `⏳ Relance des ${targetFailed.length} test(s) KO...` : "⏳ Exécution des tests en cours...", "", true, this.isTargetedRun ? `Relance ciblée — ${targetFailed.length} test(s) KO` : "Suite complète", activeProj);
    this.onRefreshUi();
    this.sendBgMessage({ type: "START_PROJECT_TESTS", failedTests: targetFailed, extraArgs: activeExtra }, (startRes) => {
      const errTxt = String(startRes?.error || "");
      if (errTxt === "not_found") { this.panel.appendChunk("Mode streaming indisponible. Exécution synchrone...\n"); this.sendBgMessage({ type: "RUN_PROJECT_TESTS", injectIntoActiveTab: false, failedTests: targetFailed, extraArgs: activeExtra }, (r) => this.finalizeTestRun(r)); return; }
      if (!startRes?.ok && !/déjà en cours/i.test(errTxt)) { this.finalizeTestRun(startRes); return; }
      this.startPollingStream(0);
    });
  }

  /** Traite le résultat final des tests et transmet les échecs (ChatInjector préserve tout brouillon). */
  async finalizeTestRun(res) {
    const isBlocked = Boolean(this.getBlockingStatusReason());
    this.testsBtn.disabled = isBlocked; if (this.rerunFailedBtn) this.rerunFailedBtn.disabled = isBlocked;
    const wasAutoRun = this.isAutoTriggeredRun; this.isAutoTriggeredRun = false;
    const curEv = this.getWatcherState()?.lastEvent ?? null;
    this.lastRunEventSnapshot = curEv; this.lastObservedFileEvent = curEv;
    const artifacts = Array.isArray(res?.artifacts) ? res.artifacts : [], rawDetail = String(res?.raw_output || "").trim();
    if (!res?.ok && !res?.stopped) { this.setBtnState(this.testsBtn, "fail", "❌ Erreur"); this.panel.finish(false, res?.error || "Erreur d'exécution des tests.", false, artifacts, rawDetail); this.onRefreshUi(); return; }
    if (res?.stopped) { this.isTargetedRun = false; this.resetTestsButton(); this.panel.finish(false, this.panel.fullReport || "Exécution interrompue.", true, artifacts, rawDetail); this.onRefreshUi(); return; }
    const finalReport = String(res.output ?? this.panel.fullReport ?? "").trim();
    this.panel.finish(Boolean(res.passed), finalReport, false, artifacts, rawDetail);
    const haltedByCycleLimit = wasAutoRun && typeof this.onAutoTestResult === "function" ? Boolean(this.onAutoTestResult(Boolean(res.passed))) : false;
    if (res.passed) {
      const wasTargeted = this.isTargetedRun; this.isTargetedRun = false; this.lastFailedTests = []; this.resetTestsButton();
      this.setBtnState(this.testsBtn, "pass", wasTargeted ? "✅ Tests KO OK" : "✅ Tests OK");
      this.lastTestsPassed = !wasTargeted; this.lastPassedEventSnapshot = !wasTargeted ? curEv : null;
      this.lastSentFailureSig = ""; this.lastFailureEventSnapshot = null; this.lastFailureReport = "";
      this.lastUncoveredReport = wasTargeted ? "" : String(res.uncovered || "").trim(); this.lastCoveragePercent = this.parseCoveragePercent(this.lastUncoveredReport);
      this.onRefreshUi(); return;
    }
    this.isTargetedRun = false; this.lastFailureReport = finalReport;
    const parsedFailed = this.extractFailedTestNames(finalReport);
    if (parsedFailed.length > 0) this.lastFailedTests = parsedFailed;
    this.resetTestsButton();
    if (haltedByCycleLimit) { this.setBtnState(this.testsBtn, "fail", "⏸️ Cycle arrêté (4 KO)"); this.onRefreshUi(); return; }
    if (finalReport) {
      const sig = this.computeFailureSignature(finalReport), compactPayload = this.truncateReportForPrompt(finalReport);
      if (sig && sig === this.lastSentFailureSig && curEv === this.lastFailureEventSnapshot) { try { await navigator.clipboard.writeText(finalReport); } catch (_err) {} this.setBtnState(this.testsBtn, "fail", "⚠️ Échec déjà envoyé"); }
      else if (this.chat.insertTestResults(compactPayload, { minDelayMs: 900, maxWaitMs: 5500 })) { this.budget?.recordPayload(compactPayload); this.lastSentFailureSig = sig; this.lastFailureEventSnapshot = curEv; this.resetTestsButton(); this.panel.close(); }
      else { try { await navigator.clipboard.writeText(finalReport); } catch (_err) {} this.setBtnState(this.testsBtn, "fail", "⚠️ Échecs copiés"); }
    } else this.setBtnState(this.testsBtn, "fail", "⚠️ Échecs (vide)");
    this.onRefreshUi();
  }

  /** Interroge périodiquement le flux de sortie des tests en cours. */
  startPollingStream(initialOffset = 0) {
    let offset = initialOffset;
    if (window.__gmcStreamTimer) clearInterval(window.__gmcStreamTimer);
    window.__gmcStreamTimer = setInterval(() => {
      this.sendBgMessage({ type: "POLL_TEST_STREAM", offset }, (snap) => {
        if (!snap?.ok) return;
        if (snap.chunk) this.panel.appendChunk(snap.chunk);
        if (snap.progress) this.updateLiveProgress(snap.progress);
        offset = Number(snap.offset || offset);
        if (!snap.running) { clearInterval(window.__gmcStreamTimer); window.__gmcStreamTimer = null; this.finalizeTestRun(snap); }
      });
    }, 300);
  }

  /** Attache les écouteurs sur les boutons Couverture, Lancer les tests et Relancer KO. */
  bindEvents() {
    const ticks = String.fromCharCode(96).repeat(3);
    this.coverageBtn.addEventListener("click", () => {
      if (!this.lastUncoveredReport) return;
      const compactCov = this.truncateReportForPrompt(this.lastUncoveredReport);
      this.chat.insertPrompt("Voici le bilan de couverture et les lignes non encore couvertes par les tests unitaires :\n" + ticks + "text\n" + compactCov + "\n" + ticks + "\nPeux-tu ajouter ou compléter les tests unitaires pour améliorer la couverture ?\n", true);
      this.budget?.recordPayload(compactCov); this.lastUncoveredReport = ""; this.lastCoveragePercent = null; this.lastTestsPassed = false; this.lastPassedEventSnapshot = null; this.renderCoverageIndicator();
    });
    this.testsBtn.addEventListener("click", (ev) => this.openTestArgsOrStart(ev?.isTrusted !== false, false));
    this.rerunFailedBtn?.addEventListener("click", (ev) => this.openTestArgsOrStart(ev?.isTrusted !== false, true));
  }
}
window.GmcTestActionsController = TestActionsController;

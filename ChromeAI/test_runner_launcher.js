// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Découverte des options CLI, démarrage du streaming et finalisation des tests.
 */
class TestRunnerLauncherHelper {
  /** Interroge les options CLI du script et ouvre la fenêtre d'options sans écraser le bouton tests. */
  static openArgsOrStart(ctrl, isTrustedClick = true, onlyFailed = false, retryCount = 0) {
    if (ctrl.getBlockingStatusReason()) { ctrl.renderCoverageIndicator(); return; }
    if (ctrl.testsBtn.disabled || ctrl.panel.isRunning) {
      if (!ctrl.panel.panelEl) ctrl.panel.toggle();
      return;
    }
    const targetFailed = onlyFailed ? ctrl.getFailedTests() : [];
    if (onlyFailed && targetFailed.length === 0) return;
    if (ctrl.isArgsMenuOpen()) return;
    if (ctrl.argsMenu) ctrl.argsMenu.close();
    if (!ctrl.argsMenu) { TestRunnerLauncherHelper.startExecution(ctrl, onlyFailed, isTrustedClick, []); return; }
    if (isTrustedClick) ctrl.resetTestsButton();
    const activeProj = ctrl.getCurrentProject();
    ctrl.sendBgMessage({ type: "GET_TEST_RUNNER_ARGS", project: activeProj }, (res) => {
      if (ctrl.isArgsMenuOpen()) return;
      if (!res?.ok) {
        if (retryCount < 1) {
          setTimeout(() => TestRunnerLauncherHelper.openArgsOrStart(ctrl, isTrustedClick, onlyFailed, retryCount + 1), 250);
          return;
        }
        ctrl.resetTestsButton();
        ctrl.sendBgMessage({ type: "REFRESH_STATUS", project: activeProj }, () => {});
        return;
      }
      const specs = Array.isArray(res.args) ? res.args : [];
      const sName = res?.script || "tests";
      const overrides = ctrl.buildFailedOverrides(specs, targetFailed);
      const launch = (savedMap) => ctrl.argsMenu.open(
        sName, specs, onlyFailed ? { ...savedMap, coverage_file: "" } : savedMap,
        (chosen) => TestRunnerLauncherHelper.startExecution(ctrl, onlyFailed, isTrustedClick, chosen),
        activeProj, overrides
      );
      if (typeof chrome !== "undefined" && chrome.storage?.local?.get) {
        chrome.storage.local.get("gmcTestRunnerArgValues", (st) => launch(st?.gmcTestRunnerArgValues?.[sName] || {}));
      } else launch({});
    });
  }

  /** Démarre l'exécution de la suite de tests (complète ou ciblée KO) avec extraArgs. */
  static startExecution(ctrl, onlyFailed = false, isTrustedClick = true, extraArgs = null, explicitTargets = null) {
    if (ctrl.getBlockingStatusReason()) { ctrl.renderCoverageIndicator(); return; }
    if (ctrl.testsBtn.disabled || ctrl.panel.isRunning) {
      if (!ctrl.panel.panelEl) ctrl.panel.toggle();
      return;
    }
    const rawFailed = Array.isArray(explicitTargets) ? explicitTargets : (onlyFailed ? ctrl.getFailedTests() : []);
    if (onlyFailed && rawFailed.length === 0) return;
    if (Array.isArray(extraArgs)) ctrl.lastExtraArgs = [...extraArgs];
    const baseExtra = Array.isArray(extraArgs) ? extraArgs : ctrl.lastExtraArgs;
    const targetFailed = Array.isArray(explicitTargets) ? explicitTargets : (onlyFailed ? ctrl.resolveChosenFailedTests(baseExtra, rawFailed) : []);
    const activeExtra = (onlyFailed || Array.isArray(explicitTargets)) && window.GmcTestActionsHelper
      ? window.GmcTestActionsHelper.stripCoverageArgs(baseExtra) : baseExtra;
    if (onlyFailed && targetFailed.length === 0) return;
    if (isTrustedClick) { ctrl.lastSentFailureSig = ""; ctrl.lastFailureEventSnapshot = null; }
    ctrl.lastFailureReport = "";
    ctrl.isCoverageOnlyFailure = false;
    ctrl.isTargetedRun = targetFailed.length > 0;
    ctrl.isAutoTriggeredRun = !isTrustedClick;
    const curEv = ctrl.getWatcherState()?.lastEvent ?? null;
    ctrl.lastRunEventSnapshot = curEv;
    ctrl.lastObservedFileEvent = curEv;
    const activeProj = ctrl.getCurrentProject();
    ctrl.runningProject = activeProj;
    ctrl.testsBtn.disabled = true;
    if (ctrl.rerunFailedBtn) ctrl.rerunFailedBtn.disabled = true;
    const runBtn = ctrl.isTargetedRun ? (ctrl.rerunFailedBtn || ctrl.testsBtn) : ctrl.testsBtn;
    ctrl.setBtnState(runBtn, "running", ctrl.isTargetedRun ? `⏳ KO (${targetFailed.length})...` : "⏳ Tests...");
    ctrl.lastTestsPassed = false;
    ctrl.lastPassedEventSnapshot = null;
    ctrl.lastUncoveredReport = "";
    ctrl.lastCoveragePercent = null;
    const pTitle = ctrl.isTargetedRun ? `⏳ Relance ciblée (${targetFailed.length})...` : "⏳ Exécution des tests en cours...";
    const pSub = ctrl.isTargetedRun ? `Relance ciblée — ${targetFailed.length} cible(s)` : "Suite complète";
    ctrl.panel.open(pTitle, "", true, pSub, activeProj);
    ctrl.onRefreshUi();
    ctrl.sendBgMessage({ type: "START_PROJECT_TESTS", project: activeProj, failedTests: targetFailed, extraArgs: activeExtra }, (startRes) => {
      const errTxt = String(startRes?.error || "");
      if (errTxt === "not_found") {
        ctrl.panel.appendChunk("Mode streaming indisponible. Exécution synchrone...\n");
        ctrl.sendBgMessage({ type: "RUN_PROJECT_TESTS", project: activeProj, injectIntoActiveTab: false, failedTests: targetFailed, extraArgs: activeExtra }, (r) => TestRunnerLauncherHelper.finalize(ctrl, r));
        return;
      }
      if (!startRes?.ok && !/déjà en cours/i.test(errTxt)) { TestRunnerLauncherHelper.finalize(ctrl, startRes); return; }
      ctrl.startPollingStream(0, activeProj);
    });
  }
  /** Traite le résultat final des tests et transmet les échecs au chat. */
  static async finalize(ctrl, res) {
    const isBlocked = Boolean(ctrl.getBlockingStatusReason());
    ctrl.testsBtn.disabled = isBlocked;
    if (ctrl.rerunFailedBtn) ctrl.rerunFailedBtn.disabled = isBlocked;
    const wasAutoRun = ctrl.isAutoTriggeredRun;
    ctrl.isAutoTriggeredRun = false;
    const curEv = ctrl.getWatcherState()?.lastEvent ?? null;
    ctrl.lastRunEventSnapshot = curEv;
    ctrl.lastObservedFileEvent = curEv;
    const artifacts = Array.isArray(res?.artifacts) ? res.artifacts : [];
    const rawDetail = String(res?.raw_output || "").trim();
    if (!res?.ok && !res?.stopped) {
      ctrl.setBtnState(ctrl.testsBtn, "fail", "❌ Erreur");
      ctrl.panel.finish(false, res?.error || "Erreur d'exécution des tests.", false, artifacts, rawDetail);
      ctrl.onRefreshUi();
      return;
    }
    if (res?.stopped) {
      ctrl.isTargetedRun = false;
      ctrl.resetTestsButton();
      ctrl.panel.finish(false, ctrl.panel.fullReport || "Exécution interrompue.", true, artifacts, rawDetail);
      ctrl.onRefreshUi();
      return;
    }
    const finalReport = String(res.output ?? ctrl.panel.fullReport ?? "").trim();
    ctrl.panel.finish(Boolean(res.passed), finalReport, false, artifacts, rawDetail);
    const haltedByCycle = wasAutoRun && typeof ctrl.onAutoTestResult === "function"
      ? Boolean(ctrl.onAutoTestResult(Boolean(res.passed))) : false;
    if (res.passed) {
      const wasTargeted = ctrl.isTargetedRun;
      ctrl.isTargetedRun = false;
      ctrl.lastFailedTests = [];
      ctrl.isCoverageOnlyFailure = false;
      ctrl.resetTestsButton();
      ctrl.setBtnState(ctrl.testsBtn, "pass", wasTargeted ? "✅ Tests KO OK" : "✅ Tests OK");
      ctrl.lastTestsPassed = !wasTargeted;
      ctrl.lastPassedEventSnapshot = !wasTargeted ? curEv : null;
      ctrl.lastSentFailureSig = "";
      ctrl.lastFailureEventSnapshot = null;
      ctrl.lastFailureReport = "";
      ctrl.lastUncoveredReport = wasTargeted ? "" : String(res.uncovered || "").trim();
      ctrl.lastCoveragePercent = ctrl.parseCoveragePercent(ctrl.lastUncoveredReport);
      ctrl.onRefreshUi();
      return;
    }
    ctrl.isTargetedRun = false;
    ctrl.lastFailureReport = finalReport;
    const parsedFailed = ctrl.extractFailedTestNames(finalReport);
    ctrl.lastFailedTests = parsedFailed;
    ctrl.isCoverageOnlyFailure = window.GmcTestActionsHelper
      ? window.GmcTestActionsHelper.isCoverageOnlyFailure(finalReport, parsedFailed) : false;
    if (ctrl.isCoverageOnlyFailure) {
      ctrl.lastUncoveredReport = String(res.uncovered || finalReport).trim();
      ctrl.lastCoveragePercent = ctrl.parseCoveragePercent(ctrl.lastUncoveredReport);
    }
    ctrl.resetTestsButton();
    if (haltedByCycle) {
      ctrl.setBtnState(ctrl.testsBtn, "fail", "⏸️ Cycle arrêté (4 KO)");
      ctrl.onRefreshUi();
      return;
    }
    await TestRunnerLauncherHelper.dispatchFailureReport(ctrl, finalReport, curEv);
    ctrl.onRefreshUi();
  }

  /** Insère le rapport d'échec dans le chat ou le copie en presse-papiers. */
  static async dispatchFailureReport(ctrl, finalReport, curEv) {
    if (!finalReport) { ctrl.setBtnState(ctrl.testsBtn, "fail", "⚠️ Échecs (vide)"); return; }
    const sig = ctrl.computeFailureSignature(finalReport);
    const compactPayload = ctrl.truncateReportForPrompt(finalReport);
    if (sig && sig === ctrl.lastSentFailureSig && curEv === ctrl.lastFailureEventSnapshot) {
      try { await navigator.clipboard.writeText(finalReport); } catch (_err) {}
      ctrl.setBtnState(ctrl.testsBtn, "fail", "⚠️ Échec déjà envoyé");
    } else if (ctrl.chat.insertTestResults(compactPayload, { minDelayMs: 900, maxWaitMs: 5500 })) {
      ctrl.budget?.recordPayload(compactPayload);
      ctrl.lastSentFailureSig = sig;
      ctrl.lastFailureEventSnapshot = curEv;
      ctrl.resetTestsButton();
      ctrl.panel.close();
    } else {
      try { await navigator.clipboard.writeText(finalReport); } catch (_err) {}
      ctrl.setBtnState(ctrl.testsBtn, "fail", "⚠️ Échecs copiés");
    }
  }
}
window.GmcTestRunnerLauncherHelper = TestRunnerLauncherHelper;

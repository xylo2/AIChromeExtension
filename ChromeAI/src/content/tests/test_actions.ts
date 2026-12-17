// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { WatcherPendingState } from "./test_actions_helper";
import { TestActionsHelper } from "./test_actions_helper";
import type { TestRunnerArgSpec } from "./test_args_menu";
import { TestArgsMenuManager } from "./test_args_menu";
import { TestOutputPanelManager } from "./test_panel";
import type { TestRunnerControllerTarget, TestRunReply } from "./test_runner_launcher";
import { TestRunnerLauncherHelper } from "./test_runner_launcher";

/** État du watcher lu par TestActionsController. */
export interface TestWatcherState extends WatcherPendingState {
  running?: boolean;
  activeProject?: string;
  hasRunTestsClip?: boolean;
  hasSyntaxError?: boolean;
  hasHeaderError?: boolean;
}

/**
 * Gestion du cycle d'exécution des tests unitaires, relance KO et couverture par projet.
 */
export class TestActionsController implements TestRunnerControllerTarget {
  readonly chat: TestRunnerControllerTarget["chat"] & {
    insertPrompt: (promptText: string, autoSubmit?: boolean) => boolean;
  };
  readonly sendBgMessage: (
    msg: Record<string, unknown>,
    cb: (res?: TestRunReply & {
      chunk?: string;
      offset?: number;
      running?: boolean;
      progress?: { completed?: number; total?: number; current?: string };
    }) => void
  ) => void;
  readonly setBtnState: TestRunnerControllerTarget["setBtnState"];
  readonly testsBtn: HTMLButtonElement;
  readonly rerunFailedBtn: HTMLButtonElement | null;
  readonly coverageBtn: HTMLButtonElement;
  readonly getWatcherState: () => TestWatcherState | null;
  readonly onRefreshUi: () => void;
  readonly budget: TestRunnerControllerTarget["budget"];
  readonly MAX_PROMPT_REPORT_CHARS = 6500;
  readonly NON_CODE_EXT_RE = /\.(?:md|markdown|txt|rst)$/i;

  lastUncoveredReport = "";
  lastCoveragePercent: number | null = null;
  lastTestsPassed = false;
  isCoverageOnlyFailure = false;
  lastPassedEventSnapshot: string | null = null;
  lastSentFailureSig = "";
  lastFailureEventSnapshot: string | null = null;
  lastFailureReport = "";
  lastRunEventSnapshot: string | null = null;
  lastObservedFileEvent: string | null = null;
  lastFailedTests: string[] = [];
  isTargetedRun = false;
  isAutoTriggeredRun = false;
  runningProject = "";
  lastExtraArgs: string[] = [];
  onAutoTestResult: ((passed: boolean) => boolean) | null = null;
  readonly argsMenu: TestArgsMenuManager;
  readonly panel: TestOutputPanelManager;

  constructor(
    chatInjector: TestActionsController["chat"],
    sendBgMessage: TestActionsController["sendBgMessage"],
    setBtnState: TestRunnerControllerTarget["setBtnState"],
    buttons: {
      testsBtn: HTMLButtonElement;
      rerunFailedBtn?: HTMLButtonElement | null;
      coverageBtn: HTMLButtonElement;
    },
    getWatcherState: () => TestWatcherState | null,
    onRefreshUi: () => void,
    budgetManager: TestRunnerControllerTarget["budget"] = null,
    onOpenGitStatus: (() => void) | null = null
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
    this.argsMenu = new TestArgsMenuManager();
    this.panel = new TestOutputPanelManager(
      chatInjector as never,
      () => this.sendBgMessage(
        { type: "STOP_PROJECT_TESTS", project: this.runningProject || this.getCurrentProject() },
        () => {}
      ),
      () => this.resetTestsButton(),
      onOpenGitStatus
    );
    this.bindEvents();
  }

  /** Retourne le projet actif pour cet onglet. */
  getCurrentProject(): string {
    return String(this.getWatcherState?.()?.activeProject || "").trim();
  }

  /** Recense tous les fichiers encore en [ATTENTE] dans l'historique du watcher. */
  collectPendingIncompleteFiles(st: WatcherPendingState | null | undefined): string[] {
    return TestActionsHelper.collectPendingIncompleteFiles(st);
  }

  /** Extrait les noms techniques des tests en échec depuis un rapport. */
  extractFailedTestNames(reportText: string): string[] {
    return TestActionsHelper.extractFailedTestNames(reportText);
  }

  /** Tronque un rapport volumineux avant insertion dans le prompt. */
  truncateReportForPrompt(reportText: string): string {
    return TestActionsHelper.truncateReportForPrompt(
      reportText,
      this.MAX_PROMPT_REPORT_CHARS
    );
  }
  /** Indique si l'événement concerne un fichier de code. */
  isCodeFileEvent(eventStr: string): boolean {
    return TestActionsHelper.isCodeFileEvent(eventStr, this.NON_CODE_EXT_RE);
  }

  /** Extrait le pourcentage numérique global depuis le rapport de couverture. */
  parseCoveragePercent(reportText: string): number | null {
    return TestActionsHelper.parseCoveragePercent(reportText);
  }

  /** Construit les surcharges transitoires d'options CLI pour une relance KO. */
  buildFailedOverrides(
    argSpecs: TestRunnerArgSpec[],
    failedList: string[]
  ): Record<string, string> {
    return TestActionsHelper.buildFailedOverrides(argSpecs, failedList);
  }

  /** Extrait les tests KO effectivement cochés dans extraArgs. */
  resolveChosenFailedTests(
    extraArgs: string[] | null,
    fallbackList: string[]
  ): string[] {
    return TestActionsHelper.resolveChosenFailedTests(
      extraArgs,
      fallbackList,
      this.argsMenu
    );
  }

  /** Détecte un statut non fonctionnel ou fichier incomplet bloquant les tests. */
  getBlockingStatusReason(): string {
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
  resetTestsButton(): void {
    this.setBtnState(this.testsBtn, null, "🧪 Lancer les tests");
    if (this.rerunFailedBtn) {
      const cnt = this.lastFailedTests.length;
      this.setBtnState(this.rerunFailedBtn, null, `🎯 Relancer les tests KO (${cnt})`);
    }
  }

  /** Calcule une empreinte normalisée d'un rapport d'échec pour éviter les doublons. */
  computeFailureSignature(reportText: string): string {
    return String(reportText || "").replace(/\s+/g, " ").trim().slice(0, 400);
  }

  /** Indique si un échec de tests non encore résolu est mémorisé. */
  hasPendingFailure(): boolean {
    return Boolean(this.lastFailureReport && !this.lastTestsPassed);
  }

  /** Retourne la liste des tests KO mémorisés lors de la dernière exécution. */
  getFailedTests(): string[] {
    return [...this.lastFailedTests];
  }

  /** Indique si la fenêtre d'options CLI est actuellement affichée. */
  isArgsMenuOpen(): boolean {
    const el = this.argsMenu?.menuEl;
    const inBody = typeof document?.body?.contains !== "function"
      || (el ? document.body.contains(el) : false);
    return Boolean(el && el.isConnected !== false && inBody);
  }
  /** Réinitialise l'état du bouton principal sur nouveau code en préservant les KO. */
  invalidateOnNewFiles(): void {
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
    this.panel.artifacts = [];
    this.panel.passed = false;
    this.panel.hasFinished = false;
    this.panel.wasStopped = false;
    this.panel.close();
    this.resetTestsButton();
    this.renderCoverageIndicator();
  }

  /** Met à jour l'affichage des boutons de tests, couverture et relance KO. */
  renderCoverageIndicator(): void {
    const st = this.getWatcherState();
    const active = Boolean(st?.running && st.hasRunTestsClip);
    const blockingReason = this.getBlockingStatusReason();
    const isBlocked = Boolean(blockingReason);
    if (this.testsBtn) {
      this.testsBtn.disabled = Boolean(this.panel.isRunning || isBlocked);
      if (!this.panel.isRunning) {
        this.testsBtn.title = isBlocked
          ? `Exécution bloquée — ${blockingReason}`
          : "Exécuter la suite de tests";
      }
    }
    this.syncRerunAndCoverageButtons(active, isBlocked, blockingReason);
  }

  /** Synchronise les boutons Relancer KO et Couverture selon le dernier bilan. */
  syncRerunAndCoverageButtons(
    active: boolean,
    isBlocked: boolean,
    blockingReason: string
  ): void {
    if (this.rerunFailedBtn) {
      const hasFailed = active && this.lastFailedTests.length > 0;
      this.rerunFailedBtn.style.display = hasFailed ? "inline-flex" : "none";
      this.rerunFailedBtn.disabled = Boolean(this.panel.isRunning || isBlocked);
      if (hasFailed && !this.panel.isRunning) {
        const cnt = this.lastFailedTests.length;
        this.rerunFailedBtn.textContent = `🎯 Relancer les tests KO (${cnt})`;
        this.rerunFailedBtn.title = isBlocked
          ? `Exécution bloquée — ${blockingReason}`
          : "Relancer uniquement les tests KO";
      }
    }
    const showCov = active
      && (this.lastTestsPassed || this.isCoverageOnlyFailure)
      && Boolean(this.lastUncoveredReport);
    if (!showCov) {
      this.coverageBtn.style.display = "none";
      return;
    }
    this.coverageBtn.style.display = "inline-flex";
    const pct = this.lastCoveragePercent ?? this.parseCoveragePercent(this.lastUncoveredReport);
    const isFull = !this.isCoverageOnlyFailure && pct !== null && pct >= 100;
    this.coverageBtn.classList.toggle("state-pass", isFull);
    this.coverageBtn.classList.toggle(
      "state-fail",
      this.isCoverageOnlyFailure || (pct !== null && pct < 70)
    );
    const pctTag = pct !== null ? ` (${pct.toFixed(1)}%)` : "";
    this.coverageBtn.textContent = this.isCoverageOnlyFailure
      ? `📊 Couverture insuffisante${pctTag}`
      : isFull
        ? "✅ Couv. 100.0%"
        : `📊 Couverture de tests${pctTag}`;
  }

  /** Met à jour en direct le compteur d'avancement des tests. */
  updateLiveProgress(progress: {
    completed?: number;
    total?: number;
    current?: string;
  }): void {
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
  runSingleFileTest(fileTarget: string): void {
    const clean = String(fileTarget || "").trim().split("/").pop();
    if (clean) this.startTestExecution(false, true, ["--no-clipboard"], [clean]);
  }

  /** Délègue l'ouverture des options CLI à TestRunnerLauncherHelper. */
  openTestArgsOrStart(isTrustedClick = true, onlyFailed = false, retryCount = 0): void {
    TestRunnerLauncherHelper.openArgsOrStart(this, isTrustedClick, onlyFailed, retryCount);
  }

  /** Délègue le démarrage des tests à TestRunnerLauncherHelper. */
  startTestExecution(
    onlyFailed = false,
    isTrustedClick = true,
    extraArgs: string[] | null = null,
    explicitTargets: string[] | null = null
  ): void {
    TestRunnerLauncherHelper.startExecution(
      this,
      onlyFailed,
      isTrustedClick,
      extraArgs,
      explicitTargets
    );
  }

  /** Délègue la finalisation des tests à TestRunnerLauncherHelper. */
  async finalizeTestRun(res: TestRunReply | undefined): Promise<void> {
    await TestRunnerLauncherHelper.finalize(this, res);
  }

  /** Interroge périodiquement le flux de sortie des tests en cours pour le projet actif. */
  startPollingStream(initialOffset = 0, project = ""): void {
    let offset = initialOffset;
    const targetProj = String(project || this.runningProject || "");
    const win = window as unknown as { __gmcStreamTimer?: ReturnType<typeof setInterval> | null };
    if (win.__gmcStreamTimer) clearInterval(win.__gmcStreamTimer);
    win.__gmcStreamTimer = setInterval(() => {
      this.sendBgMessage({ type: "POLL_TEST_STREAM", offset, project: targetProj }, (snap) => {
        if (!snap?.ok) return;
        if (snap.chunk) this.panel.appendChunk(snap.chunk);
        if (snap.progress) this.updateLiveProgress(snap.progress);
        offset = Number(snap.offset || offset);
        if (!snap.running) {
          if (win.__gmcStreamTimer) clearInterval(win.__gmcStreamTimer);
          win.__gmcStreamTimer = null;
          void this.finalizeTestRun(snap);
        }
      });
    }, 300);
  }

  /** Attache les écouteurs sur les boutons Couverture, Lancer les tests et Relancer KO. */
  bindEvents(): void {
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
      this.budget?.recordPayload?.(compactCov);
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

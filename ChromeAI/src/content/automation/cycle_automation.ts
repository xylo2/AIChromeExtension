// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { CycleControllerTarget } from "./cycle_action_runner";
import { CycleActionRunner } from "./cycle_action_runner";
import { CycleDirectivesHelper } from "./cycle_directives";
import type { CycleDispatchContext } from "./cycle_quota_helper";

/** Interface du contrôleur parent content_automation. */
export interface CycleParentAutomation {
  syncToggleButtons: () => void;
  ctx: CycleDispatchContext & {
    sendBgMessage?: (
      msg: Record<string, unknown>,
      cb: (res?: unknown) => void
    ) => void;
    getWatcherState?: () => {
      running?: boolean;
      hasSyntaxError?: boolean;
      hasPathError?: boolean;
      hasHeaderError?: boolean;
      hasRunTestsClip?: boolean;
      recentEvents?: string[];
      lastEvent?: string | null;
    } | null;
    updateIndicators?: () => void;
  };
}
/** Pilotage du cycle automatique (copie, streaming, budget 75%, 12 tours). */
export class CycleAutomationHelper implements CycleControllerTarget {
  readonly parent: CycleParentAutomation;
  readonly directives: CycleDirectivesHelper;
  readonly runner: CycleActionRunner;
  enabled = false;
  armedByManualCopy = false;
  copyTimer: ReturnType<typeof setTimeout> | null = null;
  copyWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  isCopyInProgress = false;
  pendingVerifyFiles = new Set<string>();
  verifiedCodeFiles = new Set<string>();
  copyFailedFiles = new Set<string>();
  readonly MAX_CONSECUTIVE_TEST_FAILURES = 4;
  readonly MAX_CONSECUTIVE_AI_CRASHES = 4;
  readonly MAX_AUTO_TURNS = 12;
  readonly SAFE_BUDGET_RATIO = 0.75;
  readonly CLEAN_COPY_DEBOUNCE_MS = 180;
  readonly STREAMING_POLL_MS = 400;

  lastRedBlockSig = "";
  lastPromptSig = "";
  lastStateObj: unknown = null;
  lastTurnQuotaKey = "";
  lastContinueTurnKey = "";
  hasSentFirstContinue = false;
  quotaPausedUntil = 0;
  consecutiveTestFailures = 0;
  consecutiveAiCrashes = 0;
  autoTurnsCount = 0;

  constructor(parent: CycleParentAutomation) {
    this.parent = parent;
    this.directives = new CycleDirectivesHelper();
    this.runner = new CycleActionRunner(this);
    this._resetCycleState();
  }

  /** Réinitialise les compteurs et ensembles de suivi d'une session. */
  _resetCycleState(): void {
    this.lastRedBlockSig = "";
    this.lastPromptSig = "";
    this.lastStateObj = null;
    this.lastTurnQuotaKey = "";
    this.lastContinueTurnKey = "";
    this.hasSentFirstContinue = false;
    this.quotaPausedUntil = 0;
    this.consecutiveTestFailures = 0;
    this.consecutiveAiCrashes = 0;
    this.autoTurnsCount = 0;
    this.directives.clearTimers();
    const mgr = this.parent?.ctx?.blockManager as {
      suiteHelper?: { cancelQuotaResume?: () => void };
    } | undefined;
    mgr?.suiteHelper?.cancelQuotaResume?.();
    this.pendingVerifyFiles.clear();
    this.verifiedCodeFiles.clear();
    this.copyFailedFiles.clear();
  }
  /** Réinitialise tous les compteurs et désactive le cycle automatique. */
  stop(): void {
    this.enabled = false;
    this.armedByManualCopy = false;
    this.isCopyInProgress = false;
    this._resetCycleState();
    if (this.copyTimer) {
      clearTimeout(this.copyTimer);
      this.copyTimer = null;
    }
    this._setCopyWatchdog(null);
    chrome.storage?.local?.set?.({ gmcAutoCycle: false });
    this.parent.syncToggleButtons();
  }

  /** Arme le cycle automatique à la 1re copie manuelle ou réarme le quota. */
  notifyManualBlockCopy(
    blockManager?: CycleControllerTarget["parent"]["ctx"]["blockManager"]
  ): void {
    if (!this.enabled) return;
    if (!this.armedByManualCopy) {
      this.armedByManualCopy = true;
      this._resetCycleState();
      this.parent.syncToggleButtons();
    } else {
      this.autoTurnsCount = 0;
      this.lastTurnQuotaKey = "";
      this.lastContinueTurnKey = "";
    }
    if (blockManager) this.processScannedBlocks(blockManager);
  }

  /** Indique si l'IA est encore en train de générer sa réponse. */
  isAssistantStreaming(): boolean {
    return this.directives.isAssistantStreaming();
  }

  /** Envoie un prompt au chat en respectant 2 s min et le verrou par tour. */
  dispatchCyclePrompt(prompt: string, immediate = false, turnKey = ""): void {
    this.directives.dispatchPrompt(
      this.parent.ctx,
      prompt,
      () => this.enabled,
      immediate,
      turnKey
    );
  }

  /** Envoie Continue en verrouillant le tour courant. */
  sendCycleContinue(turnKey = ""): void {
    if (turnKey) this.lastContinueTurnKey = turnKey;
    const prompt = this.directives.buildContinuePrompt(
      !this.hasSentFirstContinue
    );
    this.hasSentFirstContinue = true;
    this.dispatchCyclePrompt(prompt, false, turnKey);
  }

  /** Envoie une alerte de sécurité à l'IA et repasse le cycle sur OFF. */
  haltWithNotice(prompt: string): void {
    this.dispatchCyclePrompt(prompt, true);
    this.stop();
    this.parent.ctx.updateIndicators?.();
  }

  /** Vérifie budget (<75 %) et plafond tours (<=12) ; sinon stoppe Cycle ON. */
  checkSafetyLimits(turnKey = ""): boolean {
    const ratio = this.directives.computeBudgetRatio(
      this.parent.ctx?.tokenBudget
    );
    if (ratio >= this.SAFE_BUDGET_RATIO) {
      this.haltWithNotice(this.directives.buildSafetyNotice("budget", ratio));
      return false;
    }
    const cleanKey = String(turnKey || "").trim();
    if (cleanKey && cleanKey === this.lastTurnQuotaKey) return true;
    if (this.autoTurnsCount >= this.MAX_AUTO_TURNS) {
      this.haltWithNotice(
        this.directives.buildSafetyNotice("max_turns", this.MAX_AUTO_TURNS)
      );
      return false;
    }
    this.autoTurnsCount += 1;
    if (cleanKey) this.lastTurnQuotaKey = cleanKey;
    return true;
  }
  /** Normalise le chemin cible depuis un en-tête FILE ou FILE_PART. */
  extractHeaderFilePath(headerName: string): string {
    return String(headerName || "").split("|").at(0)?.trim().replace(/\\/g, "/") || "";
  }

  /** Arme ou annule le minuteur débloquant isCopyInProgress après 4.5s. */
  _setCopyWatchdog(mgr: unknown): void {
    if (this.copyWatchdogTimer) {
      clearTimeout(this.copyWatchdogTimer);
      this.copyWatchdogTimer = null;
    }
    if (!mgr) return;
    this.copyWatchdogTimer = setTimeout(() => {
      if (!this.isCopyInProgress) return;
      this.isCopyInProgress = false;
      this.pendingVerifyFiles.clear();
      this.processScannedBlocks(
        mgr as CycleControllerTarget["parent"]["ctx"]["blockManager"]
      );
    }, 4500);
  }

  /** Délègue la copie et le suivi des blocs complets à CycleActionRunner. */
  copyBlocksAndTrack(blocks: Array<{ headerName: string }>): void {
    this.runner.copyBlocksAndTrack(blocks);
  }

  /** Planifie la copie différée des blocs propres après streaming. */
  scheduleCleanBlocksCopy(
    blockManager: unknown,
    delayMs = this.CLEAN_COPY_DEBOUNCE_MS
  ): void {
    const mgr = blockManager as CycleControllerTarget["parent"]["ctx"]["blockManager"];
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      this.copyTimer = null;
      if (!this.enabled || !this.armedByManualCopy || this.isCopyInProgress) {
        return;
      }
      const fresh = mgr?.getUnpurgedBlocks?.() || [];
      const notStable = !this.directives.areBlocksStabilized(fresh);
      if (this.isAssistantStreaming() || notStable) {
        this.scheduleCleanBlocksCopy(mgr, this.STREAMING_POLL_MS);
        return;
      }
      const turnKey = this.directives.computeAssistantTurnSnapshot().key || "";
      if (!this.checkSafetyLimits(turnKey)) return;
      if (fresh.some((b) => mgr?.isSpilledItem?.(b))) {
        this.processScannedBlocks(mgr);
        return;
      }
      if (fresh.length > 0) this.copyBlocksAndTrack(fresh);
    }, delayMs);
  }

  /** Délègue la vérification des blocs scannés à CycleActionRunner. */
  processScannedBlocks(
    blockManager: CycleControllerTarget["parent"]["ctx"]["blockManager"]
  ): void {
    this.runner.processScannedBlocks(blockManager);
  }

  /** Évalue les directives en verrouillant 1 seul Continue par tour. */
  evaluateDirectives(blockManager: unknown): void {
    const mgr = blockManager as { getUnpurgedCount?: () => number } | null;
    const busy = !this.enabled
      || !this.armedByManualCopy
      || this.isCopyInProgress
      || this.pendingVerifyFiles.size > 0
      || this.isAssistantStreaming()
      || this.quotaPausedUntil > Date.now();
    if (busy) return;
    const st = this.parent.ctx.getWatcherState?.();
    const hasBlocker = !st?.running
      || st?.hasSyntaxError
      || st?.hasPathError
      || st?.hasHeaderError
      || (mgr?.getUnpurgedCount?.() || 0) > 0
      || st === this.lastStateObj;
    if (hasBlocker) return;
    this.lastStateObj = st;
    const info = this.directives.resolveTurnAction(
      st,
      this.verifiedCodeFiles.size > 0,
      this.consecutiveAiCrashes
    );
    const sameTurn = info.action === "continue"
      && info.turnKey
      && info.turnKey === this.lastContinueTurnKey;
    if (!info.action || sameTurn) return;
    if (info.sig === this.lastPromptSig || !this.checkSafetyLimits(info.turnKey)) {
      return;
    }
    this.lastPromptSig = info.sig;
    this.runner.execute(info, st);
  }

  /** Gère le résultat d'un test automatique (arrêt au vert ou 4e KO). */
  onAutoTestRunResult(passed: boolean): boolean {
    return this.runner.handleTestResult(passed);
  }

  /** Gère un fichier corrompu après copie de bloc rouge. */
  handleCorruptRedFile(fileKey: string): boolean {
    const isTracked = this.copyFailedFiles.has(fileKey)
      || this.pendingVerifyFiles.has(fileKey);
    if (!this.enabled || !this.armedByManualCopy || !isTracked) return false;
    this.haltWithNotice(
      this.directives.buildSafetyNotice("corrupt_red", fileKey)
    );
    this.parent.ctx.sendBgMessage?.(
      { type: "RESET_FILE_EVENT", subject: fileKey },
      () => {}
    );
    return true;
  }

  /** Marque un fichier assemblé comme valide et poursuit le cycle. */
  onFileVerified(okFile: string): void {
    const removedPending = this.pendingVerifyFiles.delete(okFile);
    const removedFailed = this.copyFailedFiles.delete(okFile);
    if (removedPending || removedFailed) this.consecutiveAiCrashes = 0;
    if (!this.enabled || !this.armedByManualCopy) return;
    if (this.directives.isCodeOrTestPath(okFile)) {
      this.verifiedCodeFiles.add(okFile);
    }
    if (this.pendingVerifyFiles.size === 0) {
      this.evaluateDirectives(this.parent.ctx.blockManager);
    }
  }
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { CycleDirectivesHelper, ResolvedTurnAction } from "./cycle_directives";
import type { CycleDispatchContext, CycleTrackedBlock } from "./cycle_quota_helper";

/** Contrat minimal attendu du contrôleur de cycle parent. */
export interface CycleControllerTarget {
  enabled: boolean;
  armedByManualCopy: boolean;
  isCopyInProgress: boolean;
  quotaPausedUntil: number;
  lastRedBlockSig: string;
  lastPromptSig: string;
  consecutiveAiCrashes: number;
  consecutiveTestFailures: number;
  MAX_CONSECUTIVE_AI_CRASHES: number;
  MAX_CONSECUTIVE_TEST_FAILURES: number;
  CLEAN_COPY_DEBOUNCE_MS: number;
  STREAMING_POLL_MS: number;
  pendingVerifyFiles: Set<string>;
  verifiedCodeFiles: Set<string>;
  copyFailedFiles: Set<string>;
  directives: CycleDirectivesHelper | null;
  parent: {
    syncToggleButtons: () => void;
    ctx: CycleDispatchContext & {
      testActions?: {
        panel?: { isRunning?: boolean };
        getBlockingStatusReason?: () => string;
        startTestExecution?: (
          onlyFailed: boolean,
          isTrusted: boolean
        ) => void;
      };
      els?: { testsBtn?: HTMLButtonElement | null };
      updateIndicators?: () => void;
    };
  };
  extractHeaderFilePath: (headerName: string) => string;
  _setCopyWatchdog: (mgr: unknown) => void;
  scheduleCleanBlocksCopy: (mgr: unknown, delayMs: number) => void;
  evaluateDirectives: (mgr: unknown) => void;
  isAssistantStreaming: () => boolean;
  stop: () => void;
  sendCycleContinue: (turnKey?: string) => void;
  haltWithNotice: (prompt: string) => void;
  dispatchCyclePrompt: (
    prompt: string,
    immediate?: boolean,
    turnKey?: string
  ) => void;
}
/**
 * Exécution des actions du cycle automatique (copie, quota, crash, tests).
 */
export class CycleActionRunner {
  readonly cycle: CycleControllerTarget;

  constructor(cycle: CycleControllerTarget) {
    this.cycle = cycle;
  }

  /** Copie et purge les blocs complets en enregistrant leurs fichiers. */
  copyBlocksAndTrack(blocks: CycleTrackedBlock[]): void {
    const c = this.cycle;
    if (c.isCopyInProgress) return;
    c.lastPromptSig = "";
    c.consecutiveAiCrashes = 0;
    const tracked = blocks
      .map((b) => c.extractHeaderFilePath(b.headerName))
      .filter(Boolean);
    tracked.forEach((fp) => c.pendingVerifyFiles.add(fp));
    const mgr = c.parent.ctx.blockManager;
    const res = mgr?.copyAndPurgeAll?.(true);
    if (!res || typeof (res as Promise<number>).then !== "function") {
      if (res === 0) {
        tracked.forEach((fp) => c.pendingVerifyFiles.delete(fp));
      }
      return;
    }
    c.isCopyInProgress = true;
    c._setCopyWatchdog(mgr);
    /** Libère le verrou de copie et relance l'évaluation du cycle. */
    const finish = (purged: number) => {
      c.isCopyInProgress = false;
      c._setCopyWatchdog(null);
      if (!purged) {
        tracked.forEach((fp) => c.pendingVerifyFiles.delete(fp));
      } else if ((mgr?.getUnpurgedCount?.() || 0) > 0) {
        c.scheduleCleanBlocksCopy(mgr, c.CLEAN_COPY_DEBOUNCE_MS);
      } else if (c.pendingVerifyFiles.size === 0) {
        c.evaluateDirectives(mgr);
      }
    };
    (res as Promise<number>).then(finish, () => finish(0));
  }

  /** Vérifie les blocs complets en mode Cycle ON armé. */
  processScannedBlocks(blockManager: CycleDispatchContext["blockManager"]): void {
    const c = this.cycle;
    const blocked = !c.enabled
      || !c.armedByManualCopy
      || !blockManager
      || c.isCopyInProgress
      || c.quotaPausedUntil > Date.now();
    if (blocked) return;
    const unpurged = blockManager.getUnpurgedBlocks?.() || [];
    const notStable = unpurged.length > 0
      && c.directives?.areBlocksStabilized
      && !c.directives.areBlocksStabilized(unpurged);
    if (c.isAssistantStreaming() || notStable) {
      c.scheduleCleanBlocksCopy(blockManager, c.STREAMING_POLL_MS);
      return;
    }
    if (unpurged.length === 0) {
      c.lastRedBlockSig = "";
      c.evaluateDirectives(blockManager);
      return;
    }
    const redBlocks = unpurged.filter((b) => blockManager.isSpilledItem?.(b));
    if (redBlocks.length > 0) {
      const sig = redBlocks.map((b) => b.headerName).join("|");
      if (sig !== c.lastRedBlockSig) {
        c.lastRedBlockSig = sig;
        for (const rb of redBlocks) {
          const fp = c.extractHeaderFilePath(rb.headerName);
          if (fp) c.copyFailedFiles.add(fp);
        }
        this.copyBlocksAndTrack(redBlocks);
      }
      return;
    }
    c.lastRedBlockSig = "";
    c.scheduleCleanBlocksCopy(blockManager, c.CLEAN_COPY_DEBOUNCE_MS);
  }

  /** Gère la pause sur quota horaire et programme la reprise auto. */
  handleQuotaLimit(prose: string): void {
    const c = this.cycle;
    /** Réactive le cycle et envoie Continue à l'expiration du quota. */
    const onResume = () => {
      c.quotaPausedUntil = 0;
      if (c.enabled) {
        c.parent.syncToggleButtons();
        c.sendCycleContinue();
      }
    };
    const helper = c.parent.ctx.blockManager?.suiteHelper;
    const resetAt = c.directives?.scheduleQuotaPause(
      prose,
      helper,
      onResume,
      () => c.stop()
    );
    c.quotaPausedUntil = resetAt || 0;
    if (!c.quotaPausedUntil) {
      c.stop();
      c.parent.ctx.updateIndicators?.();
    } else {
      c.parent.syncToggleButtons();
    }
  }

  /** Gère un plantage de génération IA (max 4 essais, puis Cycle OFF). */
  handleAiCrash(): void {
    const c = this.cycle;
    c.consecutiveAiCrashes += 1;
    const msg = c.directives?.buildSafetyNotice(
      "crash",
      c.consecutiveAiCrashes,
      c.MAX_CONSECUTIVE_AI_CRASHES
    ) || "Erreur IA.";
    if (c.consecutiveAiCrashes > c.MAX_CONSECUTIVE_AI_CRASHES) {
      c.haltWithNotice(msg);
    } else {
      c.dispatchCyclePrompt(msg);
    }
  }

  /** Déclenche les tests unitaires ou stoppe Cycle ON si bloqués. */
  triggerTestSuite(st: { hasRunTestsClip?: boolean }): void {
    const c = this.cycle;
    const ctx = c.parent.ctx;
    if (!st.hasRunTestsClip || ctx.testActions?.panel?.isRunning) return;
    if (ctx.els?.testsBtn?.disabled) {
      const reason = typeof ctx.testActions?.getBlockingStatusReason === "function"
        ? ctx.testActions.getBlockingStatusReason()
        : "";
      const detail = reason ? ` (${reason})` : "";
      c.haltWithNotice(
        `⚠️ Lancement automatique des tests bloqué${detail} : `
          + "repassage sur Cycle OFF."
      );
      return;
    }
    c.verifiedCodeFiles.clear();
    if (typeof ctx.testActions?.startTestExecution === "function") {
      ctx.testActions.startTestExecution(false, false);
    } else {
      ctx.els?.testsBtn?.click();
    }
  }

  /** Exécute l'action résolue (quota, crash, fragments, tests ou Continue). */
  execute(
    info: ResolvedTurnAction,
    st: { hasRunTestsClip?: boolean; recentEvents?: string[]; lastEvent?: string | null }
  ): void {
    const c = this.cycle;
    if (info.action === "quota_limit") {
      this.handleQuotaLimit(info.prose);
      return;
    }
    if (info.action === "ai_crash") {
      this.handleAiCrash();
      return;
    }
    c.consecutiveAiCrashes = 0;
    const pendingList = c.directives?.collectPendingIncompleteFiles(st) || [];
    if (info.action === "resend_inquiry") {
      const reply = c.directives?.buildMissingPartsPrompt(pendingList, true);
      if (reply) c.dispatchCyclePrompt(reply);
    } else if (info.action === "tests" && pendingList.length === 0) {
      this.triggerTestSuite(st);
    } else if (
      info.action === "continue"
      || (info.action === "tests" && pendingList.length > 0)
    ) {
      c.sendCycleContinue(info.turnKey);
    }
  }

  /** Gère le résultat d'un test automatique (arrêt au vert ou 4e KO). */
  handleTestResult(passed: boolean): boolean {
    const c = this.cycle;
    if (passed) {
      c.consecutiveTestFailures = 0;
      if (c.enabled) {
        c.haltWithNotice("Les tests sont OK. Les tests sont-ils pertinents ?");
      }
      return false;
    }
    c.consecutiveTestFailures += 1;
    const maxFails = c.MAX_CONSECUTIVE_TEST_FAILURES;
    if (!c.enabled || c.consecutiveTestFailures < maxFails) return false;
    const notice = c.directives?.buildSafetyNotice("max_fails")
      || "⚠️ 4e échec consécutif des tests.";
    c.haltWithNotice(notice);
    return true;
  }
}

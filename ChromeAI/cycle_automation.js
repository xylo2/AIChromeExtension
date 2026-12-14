// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Pilotage du cycle automatique (copie, streaming, budget 75%, 12 tours). */
class CycleAutomationHelper {
  /** Initialise l'état, les assistants et les compteurs de sécurité. */
  constructor(parent) {
    this.parent = parent;
    this.directives = window.GmcCycleDirectivesHelper
      ? new window.GmcCycleDirectivesHelper()
      : null;
    this.runner = window.GmcCycleActionRunner
      ? new window.GmcCycleActionRunner(this)
      : null;
    this.enabled = false;
    this.armedByManualCopy = false;
    this.copyTimer = null;
    this.copyWatchdogTimer = null;
    this.isCopyInProgress = false;
    this.pendingVerifyFiles = new Set();
    this.verifiedCodeFiles = new Set();
    this.copyFailedFiles = new Set();
    this.MAX_CONSECUTIVE_TEST_FAILURES = 4;
    this.MAX_CONSECUTIVE_AI_CRASHES = 4;
    this.MAX_AUTO_TURNS = 12;
    this.SAFE_BUDGET_RATIO = 0.75;
    this.CLEAN_COPY_DEBOUNCE_MS = 180;
    this.STREAMING_POLL_MS = 400;
    this._resetCycleState();
  }

  /** Réinitialise les compteurs et ensembles de suivi d'une session. */
  _resetCycleState() {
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
    this.directives?.clearTimers?.();
    this.parent?.ctx?.blockManager?.suiteHelper?.cancelQuotaResume?.();
    this.pendingVerifyFiles.clear();
    this.verifiedCodeFiles.clear();
    this.copyFailedFiles.clear();
  }

  /** Réinitialise tous les compteurs et désactive le cycle automatique. */
  stop() {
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
  notifyManualBlockCopy(blockManager) {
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
  isAssistantStreaming() {
    return Boolean(this.directives?.isAssistantStreaming());
  }

  /** Envoie un prompt au chat en respectant 2 s min et le verrou par tour. */
  dispatchCyclePrompt(prompt, immediate = false, turnKey = "") {
    if (this.directives?.dispatchPrompt) {
      this.directives.dispatchPrompt(
        this.parent.ctx,
        prompt,
        () => this.enabled,
        immediate,
        turnKey
      );
    } else {
      this.parent.ctx.chatInjector?.insertPrompt?.(prompt, true);
    }
  }

  /** Envoie Continue en verrouillant le tour courant. */
  sendCycleContinue(turnKey = "") {
    if (turnKey) this.lastContinueTurnKey = turnKey;
    const prompt = this.directives?.buildContinuePrompt?.(
      !this.hasSentFirstContinue
    ) || "Continue";
    this.hasSentFirstContinue = true;
    this.dispatchCyclePrompt(prompt, false, turnKey);
  }
  /** Envoie une alerte de sécurité à l'IA et repasse le cycle sur OFF. */
  haltWithNotice(prompt) {
    this.dispatchCyclePrompt(prompt, true);
    this.stop();
    this.parent.ctx.updateIndicators?.();
  }

  /** Vérifie budget (<75 %) et plafond tours (<=12) ; sinon stoppe Cycle ON. */
  checkSafetyLimits(turnKey = "") {
    const ratio = this.directives
      ? this.directives.computeBudgetRatio(this.parent.ctx?.tokenBudget)
      : 0;
    if (ratio >= this.SAFE_BUDGET_RATIO) {
      const notice = this.directives?.buildSafetyNotice("budget", ratio)
        || "⚠️ Budget 75 % atteint.";
      this.haltWithNotice(notice);
      return false;
    }
    const cleanKey = String(turnKey || "").trim();
    if (cleanKey && cleanKey === this.lastTurnQuotaKey) return true;
    if (this.autoTurnsCount >= this.MAX_AUTO_TURNS) {
      const notice = this.directives?.buildSafetyNotice(
        "max_turns",
        this.MAX_AUTO_TURNS
      ) || "⏸️ Plafond tours atteint.";
      this.haltWithNotice(notice);
      return false;
    }
    this.autoTurnsCount += 1;
    if (cleanKey) this.lastTurnQuotaKey = cleanKey;
    return true;
  }

  /** Normalise le chemin cible depuis un en-tête FILE ou FILE_PART. */
  extractHeaderFilePath(headerName) {
    return String(headerName || "").split("|").at(0).trim().replace(/\\/g, "/");
  }

  /** Arme ou annule le minuteur débloquant isCopyInProgress après 4.5s. */
  _setCopyWatchdog(mgr) {
    if (this.copyWatchdogTimer) {
      clearTimeout(this.copyWatchdogTimer);
      this.copyWatchdogTimer = null;
    }
    if (!mgr) return;
    this.copyWatchdogTimer = setTimeout(() => {
      if (!this.isCopyInProgress) return;
      this.isCopyInProgress = false;
      this.pendingVerifyFiles.clear();
      this.processScannedBlocks(mgr);
    }, 4500);
  }

  /** Délègue la copie et le suivi des blocs complets à CycleActionRunner. */
  copyBlocksAndTrack(blocks) {
    this.runner?.copyBlocksAndTrack(blocks);
  }

  /** Planifie la copie différée des blocs propres après streaming. */
  scheduleCleanBlocksCopy(blockManager, delayMs = this.CLEAN_COPY_DEBOUNCE_MS) {
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      this.copyTimer = null;
      if (!this.enabled || !this.armedByManualCopy || this.isCopyInProgress) {
        return;
      }
      const fresh = blockManager.getUnpurgedBlocks?.() || [];
      const notStable = this.directives?.areBlocksStabilized
        && !this.directives.areBlocksStabilized(fresh);
      if (this.isAssistantStreaming() || notStable) {
        this.scheduleCleanBlocksCopy(blockManager, this.STREAMING_POLL_MS);
        return;
      }
      const turnKey = this.directives?.computeAssistantTurnSnapshot?.().key
        || "";
      if (!this.checkSafetyLimits(turnKey)) return;
      if (fresh.some((b) => blockManager.isSpilledItem?.(b))) {
        this.processScannedBlocks(blockManager);
        return;
      }
      if (fresh.length > 0) this.copyBlocksAndTrack(fresh);
    }, delayMs);
  }

  /** Délègue la vérification des blocs scannés à CycleActionRunner. */
  processScannedBlocks(blockManager) {
    this.runner?.processScannedBlocks(blockManager);
  }

  /** Évalue les directives en verrouillant 1 seul Continue par tour. */
  evaluateDirectives(blockManager) {
    const busy = !this.enabled
      || !this.armedByManualCopy
      || this.isCopyInProgress
      || this.pendingVerifyFiles.size > 0
      || this.isAssistantStreaming()
      || this.quotaPausedUntil > Date.now();
    if (busy) return;
    const ctx = this.parent.ctx;
    const st = ctx.getWatcherState?.();
    const hasBlocker = !st?.running
      || st?.hasSyntaxError
      || st?.hasPathError
      || st?.hasHeaderError
      || (blockManager?.getUnpurgedCount?.() || 0) > 0
      || st === this.lastStateObj;
    if (hasBlocker) return;
    this.lastStateObj = st;
    const fallbackInfo = {
      action: "",
      turnKey: "",
      pendingList: [],
      sig: "",
      prose: ""
    };
    const info = this.directives?.resolveTurnAction(
      st,
      this.verifiedCodeFiles.size > 0,
      this.consecutiveAiCrashes
    ) || fallbackInfo;
    const sameTurn = info.action === "continue"
      && info.turnKey
      && info.turnKey === this.lastContinueTurnKey;
    if (!info.action || sameTurn) return;
    if (info.sig === this.lastPromptSig || !this.checkSafetyLimits(info.turnKey)) {
      return;
    }
    this.lastPromptSig = info.sig;
    this.runner?.execute(info, st);
  }

  /** Gère le résultat d'un test automatique (arrêt au vert ou 4e KO). */
  onAutoTestRunResult(passed) {
    return this.runner ? this.runner.handleTestResult(passed) : false;
  }

  /** Gère un fichier corrompu après copie de bloc rouge. */
  handleCorruptRedFile(fileKey) {
    const isTracked = this.copyFailedFiles.has(fileKey)
      || this.pendingVerifyFiles.has(fileKey);
    if (!this.enabled || !this.armedByManualCopy || !isTracked) return false;
    const notice = this.directives?.buildSafetyNotice("corrupt_red", fileKey)
      || `⚠️ Fichier corrompu (${fileKey}).`;
    this.haltWithNotice(notice);
    this.parent.ctx.sendBgMessage?.(
      { type: "RESET_FILE_EVENT", subject: fileKey },
      () => {}
    );
    return true;
  }

  /** Marque un fichier assemblé comme valide et poursuit le cycle. */
  onFileVerified(okFile) {
    const removedPending = this.pendingVerifyFiles.delete(okFile);
    const removedFailed = this.copyFailedFiles.delete(okFile);
    if (removedPending || removedFailed) this.consecutiveAiCrashes = 0;
    if (!this.enabled || !this.armedByManualCopy) return;
    if (!this.directives || this.directives.isCodeOrTestPath(okFile)) {
      this.verifiedCodeFiles.add(okFile);
    }
    if (this.pendingVerifyFiles.size === 0) {
      this.evaluateDirectives(this.parent.ctx.blockManager);
    }
  }
}
window.GmcCycleAutomationHelper = CycleAutomationHelper;

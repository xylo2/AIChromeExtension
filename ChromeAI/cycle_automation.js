// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Pilotage du cycle automatique (copie des blocs complets après 1re copie manuelle,
 * détection streaming, seuil budget 75%, plafond 12 tours, max 4 échecs/plantages et arrêt au vert).
 */
class CycleAutomationHelper {
  /** Initialise l'état et les compteurs de sécurité du cycle automatique. */
  constructor(parent) {
    this.parent = parent;
    this.directives = window.GmcCycleDirectivesHelper ? new window.GmcCycleDirectivesHelper() : null;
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

  /** Réinitialise les compteurs et ensembles de suivi d'une session de cycle. */
  _resetCycleState() {
    this.lastRedBlockSig = "";
    this.lastPromptSig = "";
    this.lastStateObj = null;
    this.consecutiveTestFailures = 0;
    this.consecutiveAiCrashes = 0;
    this.autoTurnsCount = 0;
    this.pendingVerifyFiles.clear();
    this.verifiedCodeFiles.clear();
    this.copyFailedFiles.clear();
  }

  /** Réinitialise tous les compteurs et désactive immédiatement le cycle automatique. */
  stop() {
    this.enabled = false;
    this.armedByManualCopy = false;
    this.isCopyInProgress = false;
    this._resetCycleState();
    if (this.copyTimer) { clearTimeout(this.copyTimer); this.copyTimer = null; }
    this._setCopyWatchdog(null);
    chrome.storage?.local?.set?.({ gmcAutoCycle: false });
    this.parent.syncToggleButtons();
  }

  /** Arme définitivement le cycle automatique après la première copie manuelle d'un bloc. */
  notifyManualBlockCopy(blockManager) {
    if (!this.enabled || this.armedByManualCopy) return;
    this.armedByManualCopy = true;
    this._resetCycleState();
    this.parent.syncToggleButtons();
    if (blockManager) this.processScannedBlocks(blockManager);
  }

  /** Indique si l'IA est encore en train de générer sa réponse. */
  isAssistantStreaming() { return Boolean(this.directives?.isAssistantStreaming()); }

  /** Envoie un prompt au chat en enregistrant le budget tokens et en réinitialisant le quota suite. */
  dispatchCyclePrompt(prompt, delayMs = 200) {
    const ctx = this.parent.ctx;
    ctx.blockManager?.resetAutoSuiteQuota?.();
    ctx.tokenBudget?.recordPayload?.(prompt);
    ctx.chatInjector?.insertPrompt?.(prompt, { minDelayMs: delayMs, maxWaitMs: 5500 });
  }

  /** Envoie une alerte de sécurité à l'IA et repasse le cycle sur OFF. */
  haltWithNotice(prompt, delayMs = 250) {
    this.dispatchCyclePrompt(prompt, delayMs);
    this.stop();
    this.parent.ctx.updateIndicators?.();
  }

  /** Vérifie que la jauge de tokens reste sous 75 % ; sinon stoppe Cycle ON avec alerte. */
  ensureBudgetWithinSafetyLimit() {
    const ratio = this.directives ? this.directives.computeBudgetRatio(this.parent.ctx?.tokenBudget) : 0;
    if (ratio < this.SAFE_BUDGET_RATIO) return true;
    this.haltWithNotice(this.directives?.buildSafetyNotice("budget", ratio) || "⚠️ Budget 75 % atteint.");
    return false;
  }

  /** Vérifie et incrémente le compteur global de tours automatiques (max 12). */
  consumeAutoTurnQuota() {
    if (this.autoTurnsCount >= this.MAX_AUTO_TURNS) {
      this.haltWithNotice(this.directives?.buildSafetyNotice("max_turns", this.MAX_AUTO_TURNS) || "⏸️ Plafond tours atteint.");
      return false;
    }
    this.autoTurnsCount += 1;
    return true;
  }

  /** Normalise le chemin cible depuis un en-tête FILE ou FILE_PART. */
  extractHeaderFilePath(headerName) { return String(headerName || "").split("|").at(0).trim().replace(/\\/g, "/"); }
  /** Arme ou annule le minuteur de sécurité débloquant isCopyInProgress après 4.5s. */
  _setCopyWatchdog(mgr) {
    if (this.copyWatchdogTimer) { clearTimeout(this.copyWatchdogTimer); this.copyWatchdogTimer = null; }
    if (!mgr) return;
    this.copyWatchdogTimer = setTimeout(() => {
      if (!this.isCopyInProgress) return;
      this.isCopyInProgress = false;
      this.pendingVerifyFiles.clear();
      this.processScannedBlocks(mgr);
    }, 4500);
  }

  /** Copie et purge les blocs complets fournis en enregistrant leurs fichiers. */
  copyBlocksAndTrack(blocks) {
    if (this.isCopyInProgress) return;
    this.lastPromptSig = "";
    this.consecutiveAiCrashes = 0;
    const tracked = blocks.map((b) => this.extractHeaderFilePath(b.headerName)).filter(Boolean);
    tracked.forEach((fp) => this.pendingVerifyFiles.add(fp));
    const mgr = this.parent.ctx.blockManager;
    const res = mgr?.copyAndPurgeAll?.(true);
    if (!res || typeof res.then !== "function") {
      if (res === 0) tracked.forEach((fp) => this.pendingVerifyFiles.delete(fp));
      return;
    }
    this.isCopyInProgress = true;
    this._setCopyWatchdog(mgr);
    res.then(
      (purged) => {
        this.isCopyInProgress = false;
        this._setCopyWatchdog(null);
        if (purged === 0) tracked.forEach((fp) => this.pendingVerifyFiles.delete(fp));
        else if ((mgr?.getUnpurgedCount?.() || 0) > 0) this.scheduleCleanBlocksCopy(mgr, this.CLEAN_COPY_DEBOUNCE_MS);
        else if (this.pendingVerifyFiles.size === 0) this.evaluateDirectives(mgr);
      },
      () => { this.isCopyInProgress = false; this._setCopyWatchdog(null); tracked.forEach((fp) => this.pendingVerifyFiles.delete(fp)); }
    );
  }

  /** Planifie la copie différée des blocs propres avec latence minimale après streaming. */
  scheduleCleanBlocksCopy(blockManager, delayMs = this.CLEAN_COPY_DEBOUNCE_MS) {
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      this.copyTimer = null;
      if (!this.enabled || !this.armedByManualCopy || this.isCopyInProgress) return;
      const fresh = blockManager.getUnpurgedBlocks?.() || [];
      if (this.isAssistantStreaming() || (this.directives?.areBlocksStabilized && !this.directives.areBlocksStabilized(fresh))) {
        this.scheduleCleanBlocksCopy(blockManager, this.STREAMING_POLL_MS);
        return;
      }
      if (!this.ensureBudgetWithinSafetyLimit()) return;
      if (fresh.some((b) => blockManager.isSpilledItem?.(b))) { this.processScannedBlocks(blockManager); return; }
      if (fresh.length > 0) this.copyBlocksAndTrack(fresh);
    }, delayMs);
  }

  /** Vérifie les blocs complets en mode Cycle ON armé et surveille les blocs rouges. */
  processScannedBlocks(blockManager) {
    if (!this.enabled || !this.armedByManualCopy || !blockManager || this.isCopyInProgress) return;
    const unpurged = blockManager.getUnpurgedBlocks?.() || [];
    if (this.isAssistantStreaming() || (unpurged.length > 0 && this.directives?.areBlocksStabilized && !this.directives.areBlocksStabilized(unpurged))) {
      this.scheduleCleanBlocksCopy(blockManager, this.STREAMING_POLL_MS);
      return;
    }
    if (unpurged.length === 0) { this.lastRedBlockSig = ""; this.evaluateDirectives(blockManager); return; }
    const redBlocks = unpurged.filter((b) => blockManager.isSpilledItem?.(b));
    if (redBlocks.length > 0) {
      const sig = redBlocks.map((b) => b.headerName).join("|");
      if (sig !== this.lastRedBlockSig) {
        this.lastRedBlockSig = sig;
        for (const rb of redBlocks) { const fp = this.extractHeaderFilePath(rb.headerName); if (fp) this.copyFailedFiles.add(fp); }
        this.copyBlocksAndTrack(redBlocks);
      }
      return;
    }
    this.lastRedBlockSig = "";
    this.scheduleCleanBlocksCopy(blockManager, this.CLEAN_COPY_DEBOUNCE_MS);
  }

  /** Gère un plantage de génération IA (max 4 essais consécutifs, puis Cycle OFF). */
  handleAiGenerationCrash() {
    this.consecutiveAiCrashes += 1;
    const msg = this.directives?.buildSafetyNotice("crash", this.consecutiveAiCrashes, this.MAX_CONSECUTIVE_AI_CRASHES) || "Erreur IA.";
    if (this.consecutiveAiCrashes > this.MAX_CONSECUTIVE_AI_CRASHES) { this.haltWithNotice(msg); return; }
    this.dispatchCyclePrompt(msg, 250);
  }

  /** Déclenche les tests, Continue ou la réponse sur fragments manquants en mode Cycle ON. */
  triggerTestsOrAskMissing(st, explicitMissingQuestion = false) {
    const ctx = this.parent.ctx, pendingList = this.directives?.collectPendingIncompleteFiles(st) || [];
    if (explicitMissingQuestion) {
      const reply = this.directives?.buildMissingPartsPrompt(pendingList, true);
      if (reply) this.dispatchCyclePrompt(reply, 200);
      return;
    }
    if (pendingList.length > 0) { ctx.blockManager?.resetAutoSuiteQuota?.(); ctx.chatInjector?.insertPrompt?.("Continue", true); return; }
    if (st.hasRunTestsClip && !ctx.testActions?.panel?.isRunning) {
      this.verifiedCodeFiles.clear();
      if (typeof ctx.testActions?.startTestExecution === "function") ctx.testActions.startTestExecution(false, false);
      else ctx.els.testsBtn?.click();
    }
  }

  /** Évalue les directives en donnant priorité aux questions de manque puis à Continue avant les tests. */
  evaluateDirectives(blockManager) {
    if (!this.enabled || !this.armedByManualCopy || this.isCopyInProgress || this.pendingVerifyFiles.size > 0 || this.isAssistantStreaming()) return;
    const ctx = this.parent.ctx, st = ctx.getWatcherState?.();
    if (!st?.running || st?.hasSyntaxError || st?.hasPathError || st?.hasHeaderError || (blockManager?.getUnpurgedCount?.() || 0) > 0 || st === this.lastStateObj) return;
    this.lastStateObj = st;
    const prose = this.directives?.readLastAssistantProse() || "", detected = this.directives?.detectDirective(prose) || "";
    const pendingList = this.directives?.collectPendingIncompleteFiles(st) || [];
    const action = (detected === "ai_crash" || detected === "resend_inquiry") ? detected
      : (detected === "continue" || pendingList.length > 0 ? "continue" : (detected || (this.verifiedCodeFiles.size > 0 ? "tests" : "")));
    if (!action) return;
    const sig = `${action}${action === "ai_crash" ? `:${this.consecutiveAiCrashes}` : ""}:${prose.slice(-160)}:${pendingList.join(",")}`;
    if (sig === this.lastPromptSig || !this.ensureBudgetWithinSafetyLimit() || !this.consumeAutoTurnQuota()) return;
    this.lastPromptSig = sig;
    if (action === "ai_crash") { this.handleAiGenerationCrash(); return; }
    this.consecutiveAiCrashes = 0;
    if (action === "resend_inquiry") { this.triggerTestsOrAskMissing(st, true); return; }
    if (action === "tests") { this.triggerTestsOrAskMissing(st, false); return; }
    if (action === "continue") { ctx.blockManager?.resetAutoSuiteQuota?.(); ctx.chatInjector?.insertPrompt?.("Continue", true); }
  }

  /** Gère le résultat d'un test automatique : arrêt au vert ou au 4e échec consécutif. */
  onAutoTestRunResult(passed) {
    if (passed) { this.consecutiveTestFailures = 0; if (this.enabled) { this.stop(); this.parent.ctx.updateIndicators?.(); } return false; }
    if (!this.enabled || ++this.consecutiveTestFailures < this.MAX_CONSECUTIVE_TEST_FAILURES) return false;
    this.haltWithNotice(this.directives?.buildSafetyNotice("max_fails") || "⚠️ 4e échec consécutif des tests.", 350);
    return true;
  }

  /** Gère un fichier corrompu après copie de bloc rouge : message IA, purge cache et Cycle OFF. */
  handleCorruptRedFile(fileKey) {
    if (!this.enabled || !this.armedByManualCopy || (!this.copyFailedFiles.has(fileKey) && !this.pendingVerifyFiles.has(fileKey))) return false;
    this.haltWithNotice(this.directives?.buildSafetyNotice("corrupt_red", fileKey) || `⚠️ Fichier corrompu (${fileKey}).`);
    this.parent.ctx.sendBgMessage?.({ type: "RESET_FILE_EVENT", subject: fileKey }, () => {});
    return true;
  }

  /** Marque un fichier assemblé comme valide et poursuit le cycle. */
  onFileVerified(okFile) {
    if (this.pendingVerifyFiles.delete(okFile) || this.copyFailedFiles.delete(okFile)) this.consecutiveAiCrashes = 0;
    if (!this.enabled || !this.armedByManualCopy) return;
    if (!this.directives || this.directives.isCodeOrTestPath(okFile)) this.verifiedCodeFiles.add(okFile);
    if (this.pendingVerifyFiles.size === 0) this.evaluateDirectives(this.parent.ctx.blockManager);
  }
}
window.GmcCycleAutomationHelper = CycleAutomationHelper;

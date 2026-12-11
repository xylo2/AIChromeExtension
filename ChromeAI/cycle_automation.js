// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Pilotage du cycle automatique (copie blocs, streaming, budget 75%, 12 tours, arrêt au vert). */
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

  /** Arme le cycle automatique à la 1re copie manuelle ou réarme le quota. */
  notifyManualBlockCopy(blockManager) {
    if (!this.enabled) return;
    if (!this.armedByManualCopy) { this.armedByManualCopy = true; this._resetCycleState(); this.parent.syncToggleButtons(); }
    else { this.autoTurnsCount = 0; this.lastTurnQuotaKey = ""; this.lastContinueTurnKey = ""; }
    if (blockManager) this.processScannedBlocks(blockManager);
  }
  /** Indique si l'IA est encore en train de générer sa réponse. */
  isAssistantStreaming() { return Boolean(this.directives?.isAssistantStreaming()); }

  /** Envoie un prompt au chat en respectant 2 s min et le verrou par tour. */
  dispatchCyclePrompt(prompt, immediate = false, turnKey = "") {
    if (this.directives?.dispatchPrompt) {
      this.directives.dispatchPrompt(this.parent.ctx, prompt, () => this.enabled, immediate, turnKey);
    } else {
      this.parent.ctx.chatInjector?.insertPrompt?.(prompt, true);
    }
  }

  /** Envoie Continue (avec consigne explicite au 1er envoi) en verrouillant le tour courant. */
  sendCycleContinue(turnKey = "") {
    if (turnKey) this.lastContinueTurnKey = turnKey;
    const prompt = this.directives?.buildContinuePrompt?.(!this.hasSentFirstContinue) || "Continue";
    this.hasSentFirstContinue = true;
    this.dispatchCyclePrompt(prompt, false, turnKey);
  }

  /** Envoie une alerte de sécurité à l'IA et repasse le cycle sur OFF. */
  haltWithNotice(prompt) {
    this.dispatchCyclePrompt(prompt, true);
    this.stop();
    this.parent.ctx.updateIndicators?.();
  }

  /** Vérifie que la jauge de tokens reste sous 75 % ; sinon stoppe Cycle ON. */
  ensureBudgetWithinSafetyLimit() {
    const ratio = this.directives ? this.directives.computeBudgetRatio(this.parent.ctx?.tokenBudget) : 0;
    if (ratio < this.SAFE_BUDGET_RATIO) return true;
    this.haltWithNotice(this.directives?.buildSafetyNotice("budget", ratio) || "⚠️ Budget 75 % atteint.");
    return false;
  }

  /** Vérifie et incrémente le compteur de tours automatiques (1 crédit max/tour). */
  consumeAutoTurnQuota(turnKey = "") {
    const cleanKey = String(turnKey || "").trim();
    if (cleanKey && cleanKey === this.lastTurnQuotaKey) return true;
    if (this.autoTurnsCount >= this.MAX_AUTO_TURNS) {
      this.haltWithNotice(this.directives?.buildSafetyNotice("max_turns", this.MAX_AUTO_TURNS) || "⏸️ Plafond tours atteint.");
      return false;
    }
    this.autoTurnsCount += 1;
    if (cleanKey) this.lastTurnQuotaKey = cleanKey;
    return true;
  }

  /** Normalise le chemin cible depuis un en-tête FILE ou FILE_PART. */
  extractHeaderFilePath(headerName) { return String(headerName || "").split("|").at(0).trim().replace(/\\/g, "/"); }

  /** Arme ou annule le minuteur débloquant isCopyInProgress après 4.5s. */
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
    const finish = (purged) => {
      this.isCopyInProgress = false;
      this._setCopyWatchdog(null);
      if (!purged) tracked.forEach((fp) => this.pendingVerifyFiles.delete(fp));
      else if ((mgr?.getUnpurgedCount?.() || 0) > 0) this.scheduleCleanBlocksCopy(mgr, this.CLEAN_COPY_DEBOUNCE_MS);
      else if (this.pendingVerifyFiles.size === 0) this.evaluateDirectives(mgr);
    };
    res.then(finish, () => finish(0));
  }

  /** Planifie la copie différée des blocs propres après streaming. */
  scheduleCleanBlocksCopy(blockManager, delayMs = this.CLEAN_COPY_DEBOUNCE_MS) {
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      this.copyTimer = null;
      if (!this.enabled || !this.armedByManualCopy || this.isCopyInProgress) return;
      const fresh = blockManager.getUnpurgedBlocks?.() || [];
      const notReady = this.isAssistantStreaming() || (this.directives?.areBlocksStabilized && !this.directives.areBlocksStabilized(fresh));
      if (notReady) { this.scheduleCleanBlocksCopy(blockManager, this.STREAMING_POLL_MS); return; }
      if (!this.ensureBudgetWithinSafetyLimit()) return;
      if (fresh.some((b) => blockManager.isSpilledItem?.(b))) { this.processScannedBlocks(blockManager); return; }
      if (fresh.length > 0) this.copyBlocksAndTrack(fresh);
    }, delayMs);
  }

  /** Vérifie les blocs complets en mode Cycle ON armé et surveille les blocs rouges. */
  processScannedBlocks(blockManager) {
    if (!this.enabled || !this.armedByManualCopy || !blockManager || this.isCopyInProgress || this.quotaPausedUntil > Date.now()) return;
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
  /** Gère la pause sur quota horaire et programme la reprise automatique à HH:MM (+15s). */
  handleQuotaLimitPause(prose) {
    const onResume = () => { this.quotaPausedUntil = 0; if (this.enabled) { this.parent.syncToggleButtons(); this.sendCycleContinue(); } };
    this.quotaPausedUntil = this.directives?.scheduleQuotaPause(prose, this.parent.ctx.blockManager?.suiteHelper, onResume, () => this.stop()) || 0;
    if (!this.quotaPausedUntil) { this.stop(); this.parent.ctx.updateIndicators?.(); return; }
    this.parent.syncToggleButtons();
  }

  /** Gère un plantage de génération IA (max 4 essais consécutifs, puis Cycle OFF). */
  handleAiGenerationCrash() {
    this.consecutiveAiCrashes += 1;
    const msg = this.directives?.buildSafetyNotice("crash", this.consecutiveAiCrashes, this.MAX_CONSECUTIVE_AI_CRASHES) || "Erreur IA.";
    if (this.consecutiveAiCrashes > this.MAX_CONSECUTIVE_AI_CRASHES) { this.haltWithNotice(msg); return; }
    this.dispatchCyclePrompt(msg);
  }

  /** Déclenche les tests, Continue ou la réponse sur fragments manquants. */
  triggerTestsOrAskMissing(st, explicitMissingQuestion = false) {
    const ctx = this.parent.ctx, pendingList = this.directives?.collectPendingIncompleteFiles(st) || [];
    if (explicitMissingQuestion) { const reply = this.directives?.buildMissingPartsPrompt(pendingList, true); if (reply) this.dispatchCyclePrompt(reply); return; }
    if (pendingList.length > 0) { this.sendCycleContinue(); return; }
    if (st.hasRunTestsClip && !ctx.testActions?.panel?.isRunning) { this.verifiedCodeFiles.clear(); if (typeof ctx.testActions?.startTestExecution === "function") ctx.testActions.startTestExecution(false, false); else ctx.els.testsBtn?.click(); }
  }

  /** Évalue les directives en verrouillant 1 seul Continue et 1 seul crédit par tour. */
  evaluateDirectives(blockManager) {
    if (!this.enabled || !this.armedByManualCopy || this.isCopyInProgress || this.pendingVerifyFiles.size > 0 || this.isAssistantStreaming() || this.quotaPausedUntil > Date.now()) return;
    const ctx = this.parent.ctx, st = ctx.getWatcherState?.();
    if (!st?.running || st?.hasSyntaxError || st?.hasPathError || st?.hasHeaderError || (blockManager?.getUnpurgedCount?.() || 0) > 0 || st === this.lastStateObj) return;
    this.lastStateObj = st;
    const info = this.directives?.resolveTurnAction(st, this.verifiedCodeFiles.size > 0, this.consecutiveAiCrashes) || { action: "", turnKey: "", pendingList: [], sig: "", prose: "" };
    if (!info.action || (info.action === "continue" && info.turnKey && info.turnKey === this.lastContinueTurnKey)) return;
    if (info.sig === this.lastPromptSig || !this.ensureBudgetWithinSafetyLimit() || !this.consumeAutoTurnQuota(info.turnKey)) return;
    this.lastPromptSig = info.sig;
    if (info.action === "quota_limit") { this.handleQuotaLimitPause(info.prose); return; }
    if (info.action === "ai_crash") { this.handleAiGenerationCrash(); return; }
    this.consecutiveAiCrashes = 0;
    if (info.action === "resend_inquiry") { this.triggerTestsOrAskMissing(st, true); return; }
    if (info.action === "tests") { this.triggerTestsOrAskMissing(st, false); return; }
    if (info.action === "continue") this.sendCycleContinue(info.turnKey);
  }

  /** Gère le résultat d'un test automatique : question pertinence au vert ou arrêt au 4e KO. */
  onAutoTestRunResult(passed) {
    if (passed) { this.consecutiveTestFailures = 0; if (this.enabled) this.haltWithNotice("Les tests sont OK. Les tests sont-ils pertinents ?"); return false; }
    if (!this.enabled || ++this.consecutiveTestFailures < this.MAX_CONSECUTIVE_TEST_FAILURES) return false;
    this.haltWithNotice(this.directives?.buildSafetyNotice("max_fails") || "⚠️ 4e échec consécutif des tests.");
    return true;
  }

  /** Gère un fichier corrompu après copie de bloc rouge : message IA et Cycle OFF. */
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

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Pilotage du cycle automatique (copie des blocs complets après 1re copie manuelle,
 * détection streaming, seuil budget 75%, plafond 12 tours, max 4 échecs tests et arrêt au vert).
 */
class CycleAutomationHelper {
  /** Initialise l'état et les compteurs de sécurité du cycle automatique. */
  constructor(parent) {
    this.parent = parent;
    this.directives = window.GmcCycleDirectivesHelper ? new window.GmcCycleDirectivesHelper() : null;
    this.enabled = false;
    this.armedByManualCopy = false;
    this.lastRedBlockSig = "";
    this.lastPromptSig = "";
    this.pendingVerifyFiles = new Set();
    this.copyFailedFiles = new Set();
    this.copyTimer = null;
    this.isCopyInProgress = false;
    this.consecutiveTestFailures = 0;
    this.MAX_CONSECUTIVE_TEST_FAILURES = 4;
    this.autoTurnsCount = 0;
    this.MAX_AUTO_TURNS = 12;
    this.SAFE_BUDGET_RATIO = 0.75;
  }

  /** Réinitialise tous les compteurs et désactive immédiatement le cycle automatique. */
  stop() {
    this.enabled = false;
    this.armedByManualCopy = false;
    this.isCopyInProgress = false;
    this.consecutiveTestFailures = 0;
    this.autoTurnsCount = 0;
    this.pendingVerifyFiles.clear();
    this.copyFailedFiles.clear();
    if (this.copyTimer) {
      clearTimeout(this.copyTimer);
      this.copyTimer = null;
    }
    chrome.storage?.local?.set?.({ gmcAutoCycle: false });
    this.parent.syncToggleButtons();
  }

  /** Arme définitivement le cycle automatique après la première copie manuelle d'un bloc. */
  notifyManualBlockCopy(blockManager) {
    if (!this.enabled || this.armedByManualCopy) return;
    this.armedByManualCopy = true;
    this.consecutiveTestFailures = 0;
    this.autoTurnsCount = 0;
    this.parent.syncToggleButtons();
    if (blockManager) this.processScannedBlocks(blockManager);
  }

  /** Indique si l'IA est encore en train de générer sa réponse. */
  isAssistantStreaming() {
    return Boolean(this.directives?.isAssistantStreaming());
  }

  /** Envoie une alerte de sécurité à l'IA et repasse le cycle sur OFF. */
  haltWithNotice(prompt, delayMs = 650) {
    const ctx = this.parent.ctx;
    ctx.blockManager?.resetAutoSuiteQuota?.();
    ctx.tokenBudget?.recordPayload?.(prompt);
    ctx.chatInjector?.insertPrompt?.(prompt, { minDelayMs: delayMs, maxWaitMs: 5500 });
    this.stop();
    ctx.updateIndicators?.();
  }
  /** Vérifie que la jauge de tokens reste sous 75 % ; sinon stoppe Cycle ON avec alerte. */
  ensureBudgetWithinSafetyLimit() {
    const budget = this.parent.ctx?.tokenBudget;
    if (!budget) return true;
    let ratio = 0;
    if (typeof budget.getUsageRatio === "function") ratio = Number(budget.getUsageRatio()) || 0;
    else if (typeof budget.usedTokens === "number" && budget.maxTokens > 0) ratio = budget.usedTokens / budget.maxTokens;
    else if (budget.formatBadgeState?.()?.level === "fail") ratio = 0.85;
    if (ratio < this.SAFE_BUDGET_RATIO) return true;
    this.haltWithNotice(`⚠️ Jauge de contexte à ${Math.round(ratio * 100)}% (seuil de sécurité 75 % atteint) : j'arrête le cycle automatique (Cycle OFF) pour éviter toute troncature. Pense à ouvrir un nouveau chat avant de poursuivre.`);
    return false;
  }

  /** Vérifie et incrémente le compteur global de tours automatiques (max 12). */
  consumeAutoTurnQuota() {
    if (this.autoTurnsCount >= this.MAX_AUTO_TURNS) {
      this.haltWithNotice(`⏸️ Plafond de ${this.MAX_AUTO_TURNS} tours automatiques atteint : je repasse le cycle automatique sur OFF par sécurité. Vérifie l'avancement puis réactive Cycle ON si nécessaire.`);
      return false;
    }
    this.autoTurnsCount += 1;
    return true;
  }

  /** Normalise le chemin cible depuis un en-tête FILE ou FILE_PART. */
  extractHeaderFilePath(headerName) {
    return String(headerName || "").split("|").at(0).trim().replace(/\\/g, "/");
  }

  /** Copie et purge les blocs complets fournis en enregistrant leurs fichiers. */
  copyBlocksAndTrack(blocks) {
    if (this.isCopyInProgress) return;
    const trackedPaths = [];
    for (const blk of blocks) {
      const fp = this.extractHeaderFilePath(blk.headerName);
      if (fp) { this.pendingVerifyFiles.add(fp); trackedPaths.push(fp); }
    }
    const res = this.parent.ctx.blockManager?.copyAndPurgeAll?.(true);
    if (res && typeof res.then === "function") {
      this.isCopyInProgress = true;
      res.then(
        (purged) => {
          this.isCopyInProgress = false;
          if (purged === 0) { for (const fp of trackedPaths) this.pendingVerifyFiles.delete(fp); }
          else if (this.pendingVerifyFiles.size === 0) this.evaluateDirectives(this.parent.ctx.blockManager);
        },
        () => {
          this.isCopyInProgress = false;
          for (const fp of trackedPaths) this.pendingVerifyFiles.delete(fp);
        }
      );
    } else if (res === 0) {
      for (const fp of trackedPaths) this.pendingVerifyFiles.delete(fp);
    }
  }

  /** Planifie la copie différée des blocs propres après fin de streaming. */
  scheduleCleanBlocksCopy(blockManager) {
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      this.copyTimer = null;
      if (!this.enabled || !this.armedByManualCopy || this.isCopyInProgress) return;
      if (this.isAssistantStreaming()) { this.scheduleCleanBlocksCopy(blockManager); return; }
      if (!this.ensureBudgetWithinSafetyLimit()) return;
      const fresh = blockManager.getUnpurgedBlocks?.() || [];
      if (fresh.some((b) => blockManager.isSpilledItem?.(b))) { this.processScannedBlocks(blockManager); return; }
      if (fresh.length > 0) this.copyBlocksAndTrack(fresh);
    }, 650);
  }

  /** Vérifie les blocs complets en mode Cycle ON armé et surveille les blocs rouges. */
  processScannedBlocks(blockManager) {
    if (!this.enabled || !this.armedByManualCopy || !blockManager || this.isCopyInProgress) return;
    if (this.isAssistantStreaming()) { this.scheduleCleanBlocksCopy(blockManager); return; }
    const unpurged = blockManager.getUnpurgedBlocks?.() || [];
    if (unpurged.length === 0) { this.evaluateDirectives(blockManager); return; }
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
    this.scheduleCleanBlocksCopy(blockManager);
  }

  /** Déclenche Continue, les tests ou réclame les blocs manquants en mode Cycle ON armé. */
  evaluateDirectives(blockManager) {
    if (!this.enabled || !this.armedByManualCopy || this.isCopyInProgress || this.pendingVerifyFiles.size > 0 || this.isAssistantStreaming()) return;
    const ctx = this.parent.ctx;
    const st = ctx.getWatcherState?.();
    if (!st?.running || st?.hasSyntaxError || st?.hasPathError || st?.hasHeaderError || (blockManager?.getUnpurgedCount?.() || 0) > 0) return;
    const prose = this.directives?.readLastAssistantProse() || "";
    const action = this.directives?.detectDirective(prose) || "";
    if (!action) return;
    const sig = `${action}:${prose.slice(-160)}`;
    if (sig === this.lastPromptSig || !this.ensureBudgetWithinSafetyLimit() || !this.consumeAutoTurnQuota()) return;
    this.lastPromptSig = sig;
    if (action === "tests") {
      const pendingList = this.directives?.collectPendingIncompleteFiles(st) || [];
      if (pendingList.length > 0) {
        const bt = String.fromCharCode(96);
        const prompt = `⏳ Impossible de lancer les tests maintenant — des fichiers découpés sont encore incomplets :\n${pendingList.map((e) => `- ${bt}${e}${bt}`).join("\n")}\nPeux-tu fournir les blocs/fragments manquants (en blocs courts <= 65 lignes) avant que je lance les tests ?`;
        blockManager?.resetAutoSuiteQuota?.();
        ctx.tokenBudget?.recordPayload?.(prompt);
        ctx.chatInjector?.insertPrompt?.(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
        return;
      }
      if (st.hasRunTestsClip && !ctx.testActions?.panel?.isRunning) {
        if (typeof ctx.testActions?.startTestExecution === "function") ctx.testActions.startTestExecution(false, false);
        else ctx.els.testsBtn?.click();
      }
    } else if (action === "continue") { blockManager?.resetAutoSuiteQuota?.(); ctx.chatInjector?.insertPrompt?.("Continue", true); }
  }

  /** Gère le résultat d'un test automatique : arrêt au vert ou au 4e échec consécutif. */
  onAutoTestRunResult(passed) {
    if (passed) { this.consecutiveTestFailures = 0; if (this.enabled) { this.stop(); this.parent.ctx.updateIndicators?.(); } return false; }
    if (!this.enabled) return false;
    this.consecutiveTestFailures += 1;
    if (this.consecutiveTestFailures < this.MAX_CONSECUTIVE_TEST_FAILURES) return false;
    this.haltWithNotice("⚠️ Nous en sommes au 4e échec consécutif des tests en mode automatique : est-ce qu'on patauge ? As-tu besoin de quelque chose en particulier (un fichier complet, un extrait de log détaillé ou une autre piste) pour débloquer la situation ? Je repasse le cycle automatique sur OFF en attendant tes instructions.", 900);
    return true;
  }

  /** Gère un fichier corrompu après copie de bloc rouge : message IA, purge cache et Cycle OFF. */
  handleCorruptRedFile(fileKey) {
    if (!this.enabled || !this.armedByManualCopy) return false;
    if (!this.copyFailedFiles.has(fileKey) && !this.pendingVerifyFiles.has(fileKey)) return false;
    const bt = String.fromCharCode(96);
    this.haltWithNotice(`⚠️ Fichier corrompu détecté après copie du bloc rouge (${bt}${fileKey}${bt}) : une erreur de syntaxe a été relevée et son cache a été invalidé. Merci de redécouper ce fichier en blocs plus courts (<= 65 lignes par bloc Markdown) et de le régénérer intégralement.`);
    this.parent.ctx.sendBgMessage?.({ type: "RESET_FILE_EVENT", subject: fileKey }, () => {});
    return true;
  }

  /** Marque un fichier assemblé comme valide et poursuit le cycle. */
  onFileVerified(okFile) {
    this.pendingVerifyFiles.delete(okFile);
    this.copyFailedFiles.delete(okFile);
    if (this.enabled && this.armedByManualCopy && this.pendingVerifyFiles.size === 0) this.evaluateDirectives(this.parent.ctx.blockManager);
  }
}
window.GmcCycleAutomationHelper = CycleAutomationHelper;

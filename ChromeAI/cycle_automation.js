// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Pilotage du cycle automatique (copie des blocs complets après 1re copie manuelle,
 * gestion bloc rouge/syntaxe, limite d'échecs de tests et enchaînement Continue / tests).
 */
class CycleAutomationHelper {
  /** Initialise l'état de suivi du cycle automatique. */
  constructor(parent) {
    this.parent = parent;
    this.enabled = false;
    this.armedByManualCopy = false;
    this.lastRedBlockSig = "";
    this.lastPromptSig = "";
    this.pendingVerifyFiles = new Set();
    this.copyFailedFiles = new Set();
    this.copyTimer = null;
    this.consecutiveTestFailures = 0;
    this.MAX_CONSECUTIVE_TEST_FAILURES = 4;
  }

  /** Réinitialise et désactive immédiatement le cycle automatique. */
  stop() {
    this.enabled = false;
    this.armedByManualCopy = false;
    this.consecutiveTestFailures = 0;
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
    this.parent.syncToggleButtons();
    if (blockManager) this.processScannedBlocks(blockManager);
  }
  /** Normalise le chemin cible depuis un en-tête FILE ou FILE_PART. */
  extractHeaderFilePath(headerName) {
    return String(headerName || "").split("|").at(0).trim().replace(/\\/g, "/");
  }

  /** Copie et purge les blocs complets fournis en enregistrant leurs fichiers. */
  copyBlocksAndTrack(blocks) {
    for (const blk of blocks) {
      const fp = this.extractHeaderFilePath(blk.headerName);
      if (fp) this.pendingVerifyFiles.add(fp);
    }
    this.parent.ctx.blockManager?.copyAndPurgeAll?.(true);
  }

  /** Planifie la copie différée des blocs propres après stabilisation du DOM. */
  scheduleCleanBlocksCopy(blockManager) {
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      this.copyTimer = null;
      if (!this.enabled || !this.armedByManualCopy) return;
      const fresh = blockManager.getUnpurgedBlocks?.() || [];
      if (fresh.some((b) => blockManager.isSpilledItem?.(b))) {
        this.processScannedBlocks(blockManager);
        return;
      }
      if (fresh.length > 0) this.copyBlocksAndTrack(fresh);
    }, 650);
  }

  /** Vérifie les blocs complets en mode Cycle ON armé, les copie et surveille les blocs rouges. */
  processScannedBlocks(blockManager) {
    if (!this.enabled || !this.armedByManualCopy || !blockManager) return;
    const unpurged = blockManager.getUnpurgedBlocks?.() || [];
    if (unpurged.length === 0) {
      this.evaluateDirectives(blockManager);
      return;
    }
    const redBlocks = unpurged.filter((b) => blockManager.isSpilledItem?.(b));
    if (redBlocks.length > 0) {
      const sig = redBlocks.map((b) => b.headerName).join("|");
      if (sig !== this.lastRedBlockSig) {
        this.lastRedBlockSig = sig;
        for (const rb of redBlocks) {
          const fp = this.extractHeaderFilePath(rb.headerName);
          if (fp) this.copyFailedFiles.add(fp);
        }
        this.copyBlocksAndTrack(redBlocks);
      }
      return;
    }
    this.scheduleCleanBlocksCopy(blockManager);
  }

  /** Retourne les événements [ATTENTE] non encore résolus dans l'historique du watcher. */
  collectPendingIncompleteFiles(watcherState) {
    const latestBySubject = new Map();
    const list = Array.isArray(watcherState?.recentEvents) ? [...watcherState.recentEvents] : [];
    if (watcherState?.lastEvent) list.push(watcherState.lastEvent);
    for (const rawEv of list) {
      const clean = String(rawEv || "").trim();
      const m = clean.match(/^\[[^\]]+\]\s+([^\s(]+)/);
      if (m) latestBySubject.set(m.at(1), clean);
    }
    return Array.from(latestBySubject.values()).filter((ev) => /^\[ATTENTE\]/i.test(ev));
  }
  /** Extrait le texte de la dernière réponse de l'assistant hors blocs de code. */
  readLastAssistantProse() {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return "";
    const turns = Array.from(document.querySelectorAll(".ds-markdown, .ds-message, model-response, message-content"));
    const lastTurn = turns.at(-1);
    if (!lastTurn) return "";
    const parts = [];
    for (const node of Array.from(lastTurn.querySelectorAll?.("p, li, div, span") || [])) {
      if (node.closest?.("pre, code, .gmc-placeholder, .gmc-floating-bar")) continue;
      if (node.children && node.children.length > 0) continue;
      const t = String(node.textContent || "").trim();
      if (t) parts.push(t);
    }
    return (parts.length > 0 ? parts.join("\n") : String(lastTurn.textContent || "")).replace(/[*_`]+/g, "").trim();
  }

  /** Détermine la directive attendue par l'IA ('tests', 'continue' ou ''). */
  detectDirective(prose) {
    const noAccents = String(prose || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const clean = noAccents.toLowerCase().replace(/[^a-z0-9\s?-]+/g, " ").replace(/\s+/g, " ").trim();
    if (!clean) return "";
    if (/\b(?:lancer|executer|relancer|demarrer|jouer|passer)\s+(?:la suite de |les )?tests?\b/.test(clean)) return "tests";
    if (/\b(?:continue|suite)\b/.test(clean) && /(?:partie suivante|recevoir|repond|dire|dis|dites|ecri|tape|envoie|indique|demande|saisi|attend|\?)/.test(clean)) return "continue";
    return "";
  }

  /** Déclenche Continue, les tests ou réclame les blocs manquants en mode Cycle ON armé. */
  evaluateDirectives(blockManager) {
    if (!this.enabled || !this.armedByManualCopy || this.pendingVerifyFiles.size > 0) return;
    const ctx = this.parent.ctx;
    const st = ctx.getWatcherState?.();
    if (!st?.running || st?.hasSyntaxError || st?.hasPathError) return;
    if ((blockManager?.getUnpurgedCount?.() || 0) > 0) return;
    const prose = this.readLastAssistantProse();
    const action = this.detectDirective(prose);
    if (!action) return;
    const sig = `${action}:${prose.slice(-160)}`;
    if (sig === this.lastPromptSig) return;
    this.lastPromptSig = sig;
    if (action === "tests") {
      const pendingList = this.collectPendingIncompleteFiles(st);
      if (pendingList.length > 0) {
        const prompt = `⏳ Impossible de lancer les tests maintenant — des fichiers découpés sont encore incomplets :\n${pendingList.map((e) => "- `" + e + "`").join("\n")}\nPeux-tu fournir les blocs/fragments manquants (en blocs courts <= 65 lignes) avant que je lance les tests ?`;
        blockManager?.resetAutoSuiteQuota?.();
        ctx.tokenBudget?.recordPayload?.(prompt);
        ctx.chatInjector?.insertPrompt?.(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
        return;
      }
      if (st.hasRunTestsClip && !ctx.testActions?.panel?.isRunning) {
        if (typeof ctx.testActions?.startTestExecution === "function") ctx.testActions.startTestExecution(false, false);
        else ctx.els.testsBtn?.click();
      }
    } else if (action === "continue") {
      blockManager?.resetAutoSuiteQuota?.();
      ctx.chatInjector?.insertPrompt?.("Continue", true);
    }
  }

  /** Compte les échecs consécutifs des tests automatiques et stoppe le cycle au 4e échec. */
  onAutoTestRunResult(passed) {
    if (passed) { this.consecutiveTestFailures = 0; return false; }
    if (!this.enabled) return false;
    this.consecutiveTestFailures += 1;
    if (this.consecutiveTestFailures < this.MAX_CONSECUTIVE_TEST_FAILURES) return false;
    const ctx = this.parent.ctx;
    const prompt = "⚠️ Nous en sommes au 4e échec consécutif des tests en mode automatique : est-ce qu'on patauge ? As-tu besoin de quelque chose en particulier (un fichier complet, un extrait de log détaillé ou une autre piste) pour débloquer la situation ? Je repasse le cycle automatique sur OFF en attendant tes instructions.";
    ctx.blockManager?.resetAutoSuiteQuota?.();
    ctx.tokenBudget?.recordPayload?.(prompt);
    ctx.chatInjector?.insertPrompt?.(prompt, { minDelayMs: 900, maxWaitMs: 5500 });
    this.stop();
    ctx.updateIndicators?.();
    return true;
  }

  /** Gère un fichier corrompu après copie de bloc rouge : message IA, purge cache et Cycle OFF. */
  handleCorruptRedFile(fileKey) {
    if (!this.enabled || !this.armedByManualCopy) return false;
    if (!this.copyFailedFiles.has(fileKey) && !this.pendingVerifyFiles.has(fileKey)) return false;
    const ctx = this.parent.ctx;
    const prompt = `⚠️ Fichier corrompu détecté après copie du bloc rouge (\`${fileKey}\`) : une erreur de syntaxe a été relevée et son cache a été invalidé. Merci de redécouper ce fichier en blocs plus courts (<= 65 lignes par bloc Markdown) et de le régénérer intégralement.`;
    ctx.blockManager?.resetAutoSuiteQuota?.();
    ctx.tokenBudget?.recordPayload?.(prompt);
    ctx.chatInjector?.insertPrompt?.(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
    ctx.sendBgMessage?.({ type: "RESET_FILE_EVENT", subject: fileKey }, () => {});
    this.stop();
    ctx.updateIndicators?.();
    return true;
  }

  /** Marque un fichier assemblé comme valide et poursuit le cycle si aucun reste en attente. */
  onFileVerified(okFile) {
    this.pendingVerifyFiles.delete(okFile);
    this.copyFailedFiles.delete(okFile);
    if (this.enabled && this.armedByManualCopy && this.pendingVerifyFiles.size === 0) {
      this.evaluateDirectives(this.parent.ctx.blockManager);
    }
  }
}
window.GmcCycleAutomationHelper = CycleAutomationHelper;

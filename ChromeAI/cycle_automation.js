// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Pilotage du cycle automatique (copie des blocs complets, gestion bloc rouge/syntaxe,
 * et enchaînement Continue / tests selon les directives de l'IA).
 */
class CycleAutomationHelper {
  /** Initialise l'état de suivi du cycle automatique. */
  constructor(parent) {
    this.parent = parent;
    this.enabled = false;
    this.lastRedBlockSig = "";
    this.lastPromptSig = "";
    this.pendingVerifyFiles = new Set();
    this.copyFailedFiles = new Set();
    this.copyTimer = null;
  }

  /** Réinitialise et désactive immédiatement le cycle automatique. */
  stop() {
    this.enabled = false;
    this.pendingVerifyFiles.clear();
    this.copyFailedFiles.clear();
    if (this.copyTimer) {
      clearTimeout(this.copyTimer);
      this.copyTimer = null;
    }
    chrome.storage?.local?.set?.({ gmcAutoCycle: false });
    this.parent.syncToggleButtons();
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
    this.parent.ctx.blockManager?.copyAndPurgeAll?.();
  }

  /** Planifie la copie différée des blocs propres après stabilisation du DOM. */
  scheduleCleanBlocksCopy(blockManager) {
    if (this.copyTimer) clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      this.copyTimer = null;
      if (!this.enabled) return;
      const fresh = blockManager.getUnpurgedBlocks?.() || [];
      if (fresh.some((b) => blockManager.isSpilledItem?.(b))) {
        this.processScannedBlocks(blockManager);
        return;
      }
      if (fresh.length > 0) this.copyBlocksAndTrack(fresh);
    }, 650);
  }
  /** Vérifie les blocs complets en mode Cycle ON, les copie et surveille les blocs rouges. */
  processScannedBlocks(blockManager) {
    if (!this.enabled || !blockManager) return;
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
    const clean = String(prose || "").toLowerCase().replace(/[^a-z0-9\s?-]+/g, " ").replace(/\s+/g, " ").trim();
    if (!clean) return "";
    if (/\b(?:lancer|executer|relancer|demarrer|jouer|passer)\s+(?:la suite de |les )?tests?\b/.test(clean)) return "tests";
    if (/\b(?:continue|suite)\b/.test(clean) && /(?:partie suivante|recevoir|repond|dire|dis|dites|ecri|tape|envoie|indique|demande|saisi|attend|\?)/.test(clean)) return "continue";
    return "";
  }

  /** Déclenche Continue ou les tests lorsque l'IA l'indique en mode Cycle ON. */
  evaluateDirectives(blockManager) {
    if (!this.enabled || this.pendingVerifyFiles.size > 0) return;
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
    if (action === "tests" && st.hasRunTestsClip && !ctx.testActions?.panel?.isRunning) {
      if (typeof ctx.testActions?.startTestExecution === "function") ctx.testActions.startTestExecution(false, false);
      else ctx.els.testsBtn?.click();
    } else if (action === "continue") {
      blockManager?.resetAutoSuiteQuota?.();
      ctx.chatInjector?.insertPrompt?.("Continue", true);
    }
  }

  /** Gère un fichier corrompu après copie de bloc rouge : message IA, purge cache et Cycle OFF. */
  handleCorruptRedFile(fileKey) {
    if (!this.enabled) return false;
    if (!this.copyFailedFiles.has(fileKey) && !this.pendingVerifyFiles.has(fileKey)) return false;
    const ctx = this.parent.ctx;
    const prompt = `⚠️ Fichier corrompu détecté après copie du bloc rouge (\x60${fileKey}\x60) : une erreur de syntaxe a été relevée et son cache a été invalidé. Merci de redécouper ce fichier en blocs plus courts (<= 65 lignes par bloc Markdown) et de le régénérer intégralement.`;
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
    if (this.enabled && this.pendingVerifyFiles.size === 0) {
      this.evaluateDirectives(this.parent.ctx.blockManager);
    }
  }
}
window.GmcCycleAutomationHelper = CycleAutomationHelper;

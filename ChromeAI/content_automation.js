// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Automatisation des corrections syntaxiques et du cycle complet (copie -> Continue -> tests).
 */
class ContentAutomationHelper {
  /** Initialise les compteurs d'auto-fix et de cycle automatique. */
  constructor(ctx) {
    this.ctx = ctx;
    this.autoFixEnabled = true;
    this.autoCycleEnabled = false;
    this.lastAutoSyntaxSig = "";
    this.lastAutoPathSig = "";
    this.autoSyntaxAttemptsByFile = new Map();
    this.MAX_AUTO_SYNTAX_PER_FILE = 2;
    this.lastAutoTestEventSig = "";
    this.lastCycleRedBlockSig = "";
    this.autoCycleCopyTimer = null;
    this.autoFixNoticeTimer = null;
    this.autoFixNoticeLabel = "";
  }

  /** Réactive et réinitialise le compteur auto-fix au démarrage du watcher. */
  enableAutoFixOnStart() {
    this.autoFixEnabled = true;
    this.autoSyntaxAttemptsByFile.clear();
    this.lastAutoSyntaxSig = "";
    this.lastAutoPathSig = "";
    this.clearAutoFixNotice();
    chrome.storage?.local?.set?.({ gmcAutoFix: true });
    this.syncToggleButtons();
  }

  /** Charge les préférences d'automatisation depuis chrome.storage.local. */
  loadPrefs() {
    this.autoFixEnabled = true;
    this.syncToggleButtons();
    chrome.storage?.local?.set?.({ gmcAutoFix: true });
    chrome.storage?.local?.get?.(["gmcAutoCycle", "gmcAutoTest"], (res) => {
      if (typeof res?.gmcAutoCycle === "boolean") this.autoCycleEnabled = res.gmcAutoCycle;
      else if (typeof res?.gmcAutoTest === "boolean") this.autoCycleEnabled = res.gmcAutoTest;
      this.syncToggleButtons();
    });
  }

  /** Arrête immédiatement le cycle automatique complet et met à jour l'interface. */
  stopAutoCycle() {
    this.autoCycleEnabled = false;
    if (this.autoCycleCopyTimer) { clearTimeout(this.autoCycleCopyTimer); this.autoCycleCopyTimer = null; }
    chrome.storage?.local?.set?.({ gmcAutoCycle: false });
    this.syncToggleButtons();
  }

  /** Annule le minuteur de notification visuelle d'envoi auto-fix. */
  clearAutoFixNotice() {
    if (this.autoFixNoticeTimer) { clearTimeout(this.autoFixNoticeTimer); this.autoFixNoticeTimer = null; }
    this.autoFixNoticeLabel = "";
  }

  /** Affiche temporairement le fichier et le numéro d'essai sur le bouton Fix. */
  notifyAutoFixTriggered(fileKey, attemptNum) {
    const shortName = String(fileKey || "fichier").split(/[\\/]/).pop();
    const maxTries = this.MAX_AUTO_SYNTAX_PER_FILE;
    this.clearAutoFixNotice();
    this.autoFixNoticeLabel = `⚡ Fix envoyé (${shortName} ${attemptNum}/${maxTries})`;
    this.syncToggleButtons();
    this.autoFixNoticeTimer = setTimeout(() => { this.autoFixNoticeTimer = null; this.autoFixNoticeLabel = ""; this.syncToggleButtons(); }, 6500);
  }
  /** Indique si l'auto-fix prend déjà en charge l'erreur syntaxique courante. */
  isHandlingCurrentError() {
    const st = this.ctx.getWatcherState?.();
    if (!this.autoFixEnabled || !st?.hasSyntaxError) return false;
    const fk = this.extractSyntaxEventFile(st.lastEvent || "") || "__default__";
    const tries = this.autoSyntaxAttemptsByFile.get(fk) || 0;
    return tries < this.MAX_AUTO_SYNTAX_PER_FILE || Boolean(this.autoFixNoticeLabel);
  }

  /** Synchronise le libellé, aria-pressed et les classes CSS des boutons Auto. */
  syncToggleButtons() {
    const { els } = this.ctx;
    if (els.autoSyntaxBtn) {
      const hasNotice = Boolean(this.autoFixNoticeLabel);
      els.autoSyntaxBtn.classList.toggle("state-running", hasNotice);
      els.autoSyntaxBtn.classList.toggle("state-pass", this.autoFixEnabled && !hasNotice);
      els.autoSyntaxBtn.setAttribute?.("aria-pressed", String(this.autoFixEnabled));
      els.autoSyntaxBtn.textContent = this.autoFixNoticeLabel || (this.autoFixEnabled ? "⚡ Fix ON" : "⚡ Fix OFF");
    }
    if (els.autoTestBtn) {
      els.autoTestBtn.textContent = this.autoCycleEnabled ? "🔄 Cycle ON" : "🔄 Cycle OFF";
      els.autoTestBtn.setAttribute?.("aria-pressed", String(this.autoCycleEnabled));
      els.autoTestBtn.classList.toggle("state-pass", this.autoCycleEnabled);
    }
  }

  /** Extrait le nom de fichier depuis un événement de type [SYNTAXE]. */
  extractSyntaxEventFile(evSig) {
    const m = String(evSig || "").match(/^\[SYNTAXE\]\s+([^\s(]+)/);
    return m ? m.at(1) : "";
  }

  /** Remet à zéro le compteur d'essais auto-fix pour un fichier donné. */
  resetSyntaxAttempts(evSig) {
    const fk = this.extractSyntaxEventFile(evSig);
    if (fk) this.autoSyntaxAttemptsByFile.delete(fk);
    else this.autoSyntaxAttemptsByFile.clear();
    this.lastAutoSyntaxSig = "";
    this.clearAutoFixNotice();
    this.syncToggleButtons();
  }

  /** Récupère l'erreur de syntaxe auprès du watcher et demande la réémission intégrale. */
  sendSyntaxErrorToAi(fallbackText = "", onSent = null) {
    const { blockManager, sendBgMessage, chatInjector, tokenBudget, updateIndicators } = this.ctx;
    blockManager.resetAutoSuiteQuota();
    sendBgMessage({ type: "GET_SYNTAX_ERROR" }, (res) => {
      const err = res?.syntax_error;
      const ticks = String.fromCharCode(96).repeat(3);
      const guidance = "Il faut mieux découper les blocs (<= 65 lignes par bloc Markdown) pour éviter les blocs rouges de débordement et les erreurs de syntaxe. Le cache partiel a été purgé : redonne le contenu intégral du fichier cassé (toutes les parties de 1/N à N/N).";
      const prompt = (res?.ok && err?.file)
        ? `Erreur de syntaxe détectée dans \x60${err.file}\x60 (${err.message}) :\n${ticks}text\n${err.snippet || ""}\n${ticks}\n${guidance}`
        : (fallbackText ? `${fallbackText}\n${guidance}` : "");
      if (!prompt) return;
      tokenBudget?.recordPayload(prompt);
      const sent = chatInjector.insertPrompt(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
      if (sent && typeof onSent === "function") onSent(err?.file || "");
      updateIndicators?.();
    });
  }
  /** Signale à l'IA que les emplacements de fichiers fournis sont hors workspace. */
  sendPathErrorToAi(fallbackText = "") {
    const { blockManager, sendBgMessage, chatInjector, tokenBudget, updateIndicators } = this.ctx;
    blockManager.resetAutoSuiteQuota();
    sendBgMessage({ type: "GET_PATH_ERROR" }, (res) => {
      const err = res?.path_error;
      const headers = Array.isArray(err?.headers) ? err.headers : [];
      const projects = Array.isArray(err?.allowed_projects) ? err.allowed_projects : [];
      const allowedStr = projects.length > 0 ? projects.map((p) => "\x60" + p + "\x60").join(", ") : "les répertoires existants du workspace";
      const badList = headers.length > 0 ? headers.map((h) => "- \x60" + h + "\x60").join("\n") : fallbackText;
      if (!badList) return;
      const prompt = `Emplacement(s) de fichier(s) incorrect(s) — aucun fichier n'a été écrit :\n${badList}\nChaque chemin doit obligatoirement commencer par un répertoire racine présent sous la racine du workspace (${allowedStr}). Peux-tu renvoyer ces blocs avec le bon chemin préfixé par le projet cible ?`;
      tokenBudget?.recordPayload(prompt);
      chatInjector.insertPrompt(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
      updateIndicators?.();
    });
  }

  /** Vérifie les blocs détectés en mode Cycle ON : bloque sur bloc rouge ou copie/purge. */
  processScannedBlocks(blockManager) {
    if (!this.autoCycleEnabled || !blockManager) return;
    const unpurged = blockManager.getUnpurgedBlocks?.() || [];
    if (unpurged.length === 0) return;
    const redBlocks = unpurged.filter((b) => blockManager.isSpilledItem?.(b));
    if (redBlocks.length > 0) {
      const names = redBlocks.map((b) => "\x60" + (b.headerName || "bloc") + "\x60").join(", ");
      const sig = redBlocks.map((b) => b.headerName).join("|");
      if (sig !== this.lastCycleRedBlockSig) {
        this.lastCycleRedBlockSig = sig;
        blockManager.resetAutoSuiteQuota?.();
        const prompt = `⚠️ Problème détecté sur la dernière génération de fichiers : le bloc rouge ${names} présente un débordement hors bloc. Ce bloc n'a pas été copié : merci de redécouper le fichier en blocs plus courts (<= 65 lignes par bloc Markdown) et de le régénérer intégralement.`;
        this.ctx.tokenBudget?.recordPayload?.(prompt);
        this.ctx.chatInjector?.insertPrompt?.(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
      }
      this.stopAutoCycle();
      this.ctx.updateIndicators?.();
      return;
    }
    if (this.autoCycleCopyTimer) clearTimeout(this.autoCycleCopyTimer);
    this.autoCycleCopyTimer = setTimeout(() => {
      this.autoCycleCopyTimer = null;
      if (!this.autoCycleEnabled) return;
      const freshUnpurged = blockManager.getUnpurgedBlocks?.() || [];
      if (freshUnpurged.some((b) => blockManager.isSpilledItem?.(b))) { this.processScannedBlocks(blockManager); return; }
      if (freshUnpurged.length > 0) blockManager.copyAndPurgeAll?.();
    }, 900);
  }

  /** Évalue les événements entrants pour déclencher auto-fix, alerte chemin ou tests du cycle. */
  evaluateState(nextState) {
    const evSig = String(nextState?.lastEvent || "");
    const okMatch = evSig.match(/^\[(?:OK|COMPLET)\]\s+([^\s(]+)/);
    if (okMatch) this.autoSyntaxAttemptsByFile.delete(okMatch.at(1));
    if (nextState?.hasPathError && /^\[BLOQU[EÉ]\]/.test(evSig)) {
      if (evSig !== this.lastAutoPathSig) { this.lastAutoPathSig = evSig; this.sendPathErrorToAi(evSig); }
      return;
    }
    if (!nextState?.hasPathError) this.lastAutoPathSig = "";
    if (this.autoFixEnabled && nextState?.hasSyntaxError && evSig) {
      if (evSig !== this.lastAutoSyntaxSig) {
        this.lastAutoSyntaxSig = evSig;
        const fk = this.extractSyntaxEventFile(evSig) || "__default__";
        const tries = this.autoSyntaxAttemptsByFile.get(fk) || 0;
        if (tries >= this.MAX_AUTO_SYNTAX_PER_FILE) {
          this.clearAutoFixNotice();
          if (this.ctx.els.autoSyntaxBtn) this.ctx.els.autoSyntaxBtn.textContent = "⏸️ Fix max (" + fk + ")";
          this.ctx.updateIndicators();
          return;
        }
        const nextTry = tries + 1;
        this.autoSyntaxAttemptsByFile.set(fk, nextTry);
        this.sendSyntaxErrorToAi(evSig, (rf) => this.notifyAutoFixTriggered(rf || fk, nextTry));
      }
      return;
    }
    if (!nextState?.hasSyntaxError) this.lastAutoSyntaxSig = "";
    if (this.autoCycleEnabled && nextState?.running && nextState?.hasRunTestsClip && !nextState?.hasSyntaxError && /^\[(?:OK|COMPLET)\]/.test(evSig)) {
      if (evSig !== this.lastAutoTestEventSig && !this.ctx.testActions?.panel?.isRunning) {
        this.lastAutoTestEventSig = evSig;
        if (typeof this.ctx.testActions?.startTestExecution === "function") this.ctx.testActions.startTestExecution(false, false);
        else this.ctx.els.testsBtn?.click();
      }
    }
  }
}
window.GmcContentAutomationHelper = ContentAutomationHelper;

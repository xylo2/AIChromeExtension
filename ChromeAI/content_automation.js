// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Automatisation des corrections syntaxiques, troncatures et cycle complet.
 */
class ContentAutomationHelper {
  /** Initialise les compteurs d'auto-fix et l'assistant de cycle. */
  constructor(ctx) {
    this.ctx = ctx;
    const hasTpl = this.ctx
      && !this.ctx.promptTemplates
      && window.GmcPromptTemplatesManager;
    if (hasTpl) {
      this.ctx.promptTemplates = new window.GmcPromptTemplatesManager(
        this.ctx.sendBgMessage || null
      );
    }
    this.autoFixEnabled = true;
    this.cycle = window.GmcCycleAutomationHelper
      ? new window.GmcCycleAutomationHelper(this)
      : null;
    this.lastAutoSyntaxSig = "";
    this.lastAutoPathSig = "";
    this.lastAutoHeaderSig = "";
    this.autoSyntaxAttemptsByFile = new Map();
    this.MAX_AUTO_SYNTAX_PER_FILE = 2;
    this.autoFixNoticeTimer = null;
    this.autoFixNoticeLabel = "";
  }

  /** Indique si le mode Cycle automatique est actif. */
  get autoCycleEnabled() {
    return Boolean(this.cycle?.enabled);
  }

  /** Active ou désactive le mode Cycle automatique. */
  set autoCycleEnabled(val) {
    if (this.cycle) {
      this.cycle.enabled = Boolean(val);
      if (!this.cycle.enabled) this.cycle.armedByManualCopy = false;
    }
  }

  /** Signale une copie manuelle d'un bloc pour armer le cycle. */
  notifyManualBlockCopy() {
    this.cycle?.notifyManualBlockCopy(this.ctx.blockManager);
  }

  /** Réactive et réinitialise les compteurs auto-fix au démarrage. */
  enableAutoFixOnStart() {
    this.autoFixEnabled = true;
    this.autoSyntaxAttemptsByFile.clear();
    this.lastAutoSyntaxSig = "";
    this.lastAutoPathSig = "";
    this.lastAutoHeaderSig = "";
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
      if (typeof res?.gmcAutoCycle === "boolean") {
        this.autoCycleEnabled = res.gmcAutoCycle;
      } else if (typeof res?.gmcAutoTest === "boolean") {
        this.autoCycleEnabled = res.gmcAutoTest;
      }
      this.syncToggleButtons();
    });
  }

  /** Arrête immédiatement le cycle automatique complet. */
  stopAutoCycle() {
    this.cycle?.stop();
  }

  /** Annule le minuteur de notification visuelle d'envoi auto-fix. */
  clearAutoFixNotice() {
    if (this.autoFixNoticeTimer) {
      clearTimeout(this.autoFixNoticeTimer);
      this.autoFixNoticeTimer = null;
    }
    this.autoFixNoticeLabel = "";
  }

  /** Affiche temporairement le fichier et l'essai sur le bouton Fix. */
  notifyAutoFixTriggered(fileKey, attemptNum) {
    const shortName = String(fileKey || "fichier").split(/[\\/]/).pop();
    const maxTries = this.MAX_AUTO_SYNTAX_PER_FILE;
    this.clearAutoFixNotice();
    this.autoFixNoticeLabel = `⚡ Fix envoyé (${shortName} ${attemptNum}/${maxTries})`;
    this.syncToggleButtons();
    this.autoFixNoticeTimer = setTimeout(() => {
      this.autoFixNoticeTimer = null;
      this.autoFixNoticeLabel = "";
      this.syncToggleButtons();
    }, 6500);
  }

  /** Indique si l'auto-fix prend déjà en charge l'erreur courante. */
  isHandlingCurrentError() {
    const st = this.ctx.getWatcherState?.();
    const ev = String(st?.lastEvent || "");
    const hasErr = Boolean(
      st?.hasSyntaxError || /^\[(?:SYNTAXE|TRUNC)\]/i.test(ev)
    );
    if (!this.autoFixEnabled || !hasErr) return false;
    const fk = this.extractSyntaxEventFile(ev) || "__default__";
    const tries = this.autoSyntaxAttemptsByFile.get(fk) || 0;
    return tries < this.MAX_AUTO_SYNTAX_PER_FILE
      || Boolean(this.autoFixNoticeLabel);
  }
  /** Synchronise le libellé, aria-pressed et les classes CSS. */
  syncToggleButtons() {
    const { els } = this.ctx;
    if (els.autoSyntaxBtn) {
      const hasNotice = Boolean(this.autoFixNoticeLabel);
      els.autoSyntaxBtn.classList.toggle("state-running", hasNotice);
      els.autoSyntaxBtn.classList.toggle(
        "state-pass",
        this.autoFixEnabled && !hasNotice
      );
      els.autoSyntaxBtn.setAttribute?.(
        "aria-pressed",
        String(this.autoFixEnabled)
      );
      const defaultLbl = this.autoFixEnabled ? "⚡ Fix ON" : "⚡ Fix OFF";
      els.autoSyntaxBtn.textContent = this.autoFixNoticeLabel || defaultLbl;
    }
    if (els.autoTestBtn) {
      const armed = Boolean(this.cycle?.armedByManualCopy);
      const paused = Boolean(this.cycle?.quotaPausedUntil > Date.now());
      els.autoTestBtn.textContent = !this.autoCycleEnabled
        ? "🔄 Cycle OFF"
        : (paused
          ? "⏸️ Cycle (Quota)"
          : (armed ? "🔄 Cycle ON" : "⏸️ Cycle (1er bloc)"));
      els.autoTestBtn.title = !this.autoCycleEnabled
        ? "Activer le cycle automatique (après votre 1re copie manuelle)"
        : (armed
          ? "Cycle automatique actif"
          : "En attente de votre première copie manuelle d'un bloc");
      els.autoTestBtn.setAttribute?.(
        "aria-pressed",
        String(this.autoCycleEnabled)
      );
      els.autoTestBtn.classList.toggle(
        "state-pass",
        this.autoCycleEnabled && armed
      );
      els.autoTestBtn.classList.toggle(
        "state-running",
        this.autoCycleEnabled && !armed
      );
    }
  }

  /** Extrait le nom de fichier depuis un événement [SYNTAXE] ou [TRUNC]. */
  extractSyntaxEventFile(evSig) {
    const m = String(evSig || "").match(/^\[(?:SYNTAXE|TRUNC)\]\s+([^\s(]+)/);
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

  /** Récupère l'erreur de syntaxe ou troncature depuis le template .md. */
  sendSyntaxErrorToAi(fallbackText = "", onSent = null) {
    const {
      blockManager,
      sendBgMessage,
      chatInjector,
      tokenBudget,
      promptTemplates,
      updateIndicators
    } = this.ctx;
    blockManager.resetAutoSuiteQuota();
    sendBgMessage({ type: "GET_SYNTAX_ERROR" }, (res) => {
      const err = res?.syntax_error;
      const isTrunc = err?.kind === "truncation"
        || /^\[TRUNC\]/i.test(String(fallbackText || ""));
      const tplId = isTrunc ? "fix_truncation" : "fix_syntax";
      const fileVal = (res?.ok && err?.file)
        ? err.file
        : this.extractSyntaxEventFile(fallbackText);
      const vars = {
        file: fileVal,
        message: err?.message || "",
        snippet: err?.snippet || ""
      };
      const prompt = typeof promptTemplates?.renderOrAlert === "function"
        ? promptTemplates.renderOrAlert(tplId, vars)
        : (promptTemplates?.render?.(tplId, vars) || "");
      if (!prompt) {
        updateIndicators?.();
        return;
      }
      tokenBudget?.recordPayload(prompt);
      const sent = chatInjector.insertPrompt(prompt, {
        minDelayMs: 650,
        maxWaitMs: 5500
      });
      if (sent && typeof onSent === "function") onSent(fileVal || "");
      updateIndicators?.();
    });
  }

  /** Signale à l'IA que les emplacements fournis sont hors workspace. */
  sendPathErrorToAi(fallbackText = "") {
    const {
      blockManager,
      sendBgMessage,
      chatInjector,
      tokenBudget,
      updateIndicators
    } = this.ctx;
    blockManager.resetAutoSuiteQuota();
    sendBgMessage({ type: "GET_PATH_ERROR" }, (res) => {
      const err = res?.path_error;
      const headers = Array.isArray(err?.headers) ? err.headers : [];
      const projects = Array.isArray(err?.allowed_projects)
        ? err.allowed_projects
        : [];
      const bt = "\x60";
      const allowedStr = projects.length > 0
        ? projects.map((p) => `${bt}${p}${bt}`).join(", ")
        : "les répertoires existants du workspace";
      const badList = headers.length > 0
        ? headers.map((h) => `- ${bt}${h}${bt}`).join("\n")
        : fallbackText;
      if (!badList) return;
      const prompt = [
        "Emplacement(s) de fichier(s) incorrect(s) — aucun fichier écrit :",
        badList,
        "Chaque chemin doit commencer par un répertoire racine présent "
          + `sous le workspace (${allowedStr}). Peux-tu renvoyer ces blocs `
          + "avec le bon chemin préfixé par le projet cible ?"
      ].join("\n");
      tokenBudget?.recordPayload(prompt);
      chatInjector.insertPrompt(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
      updateIndicators?.();
    });
  }

  /** Signale à l'IA qu'une balise FILE / FILE_PART est malformée. */
  sendHeaderErrorToAi(fallbackText = "") {
    const {
      blockManager,
      sendBgMessage,
      chatInjector,
      tokenBudget,
      updateIndicators
    } = this.ctx;
    blockManager.resetAutoSuiteQuota();
    sendBgMessage({ type: "GET_HEADER_ERROR" }, (res) => {
      const err = res?.header_error;
      const headers = Array.isArray(err?.headers) ? err.headers : [];
      const bt = "\x60";
      const badList = headers.length > 0
        ? headers.map((h) => `- ${bt}${h}${bt}`).join("\n")
        : fallbackText;
      if (!badList) return;
      const ex1 = `${bt}=== FILE: Projet/chemin.ext ===${bt}`;
      const ex2 = `${bt}=== FILE_PART: Projet/chemin.ext | k/N ===${bt}`;
      const prompt = [
        "En-tête(s) FILE / FILE_PART malformé(s) — aucun fichier écrit :",
        badList,
        `Format attendu en 1re ligne du bloc : ${ex1} ou ${ex2}. `
          + "Peux-tu renvoyer ces blocs avec une balise valide ?"
      ].join("\n");
      tokenBudget?.recordPayload(prompt);
      chatInjector.insertPrompt(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
      updateIndicators?.();
    });
  }

  /** Délègue le traitement des blocs scannés au gestionnaire de cycle. */
  processScannedBlocks(blockManager) {
    this.cycle?.processScannedBlocks(blockManager);
  }

  /** Traite l'événement [SYNTAXE] ou [TRUNC] entrant. */
  handleSyntaxStateEvent(evSig) {
    if (!this.autoFixEnabled || !evSig || evSig === this.lastAutoSyntaxSig) {
      return;
    }
    this.lastAutoSyntaxSig = evSig;
    const fk = this.extractSyntaxEventFile(evSig) || "__default__";
    if (this.cycle?.handleCorruptRedFile(fk)) return;
    const tries = this.autoSyntaxAttemptsByFile.get(fk) || 0;
    if (tries >= this.MAX_AUTO_SYNTAX_PER_FILE) {
      this.clearAutoFixNotice();
      if (this.ctx.els.autoSyntaxBtn) {
        this.ctx.els.autoSyntaxBtn.textContent = "⏸️ Fix max (" + fk + ")";
      }
      this.ctx.updateIndicators();
      return;
    }
    const nextTry = tries + 1;
    this.autoSyntaxAttemptsByFile.set(fk, nextTry);
    this.sendSyntaxErrorToAi(
      evSig,
      (rf) => this.notifyAutoFixTriggered(rf || fk, nextTry)
    );
  }

  /** Évalue les événements entrants pour gérer syntaxe, chemin et cycle. */
  evaluateState(nextState) {
    const evSig = String(nextState?.lastEvent || "");
    const okMatch = evSig.match(/^\[(?:OK|COMPLET)\]\s+([^\s(]+)/);
    if (okMatch) {
      const okFile = okMatch.at(1);
      this.autoSyntaxAttemptsByFile.delete(okFile);
      this.cycle?.onFileVerified(okFile);
    }
    if (nextState?.hasHeaderError && /^\[ENT[ÊE]TE CASS[ÉE]\]/i.test(evSig)) {
      if (this.autoFixEnabled && evSig !== this.lastAutoHeaderSig) {
        this.lastAutoHeaderSig = evSig;
        this.sendHeaderErrorToAi(evSig);
      }
      return;
    }
    if (!nextState?.hasHeaderError) this.lastAutoHeaderSig = "";
    if (nextState?.hasPathError && /^\[BLOQU[EÉ]\]/.test(evSig)) {
      if (evSig !== this.lastAutoPathSig) {
        this.lastAutoPathSig = evSig;
        this.sendPathErrorToAi(evSig);
      }
      return;
    }
    if (!nextState?.hasPathError) this.lastAutoPathSig = "";
    const isSyn = nextState?.hasSyntaxError
      || /^\[(?:SYNTAXE|TRUNC)\]/i.test(evSig);
    if (isSyn) {
      this.handleSyntaxStateEvent(evSig);
      return;
    }
    this.lastAutoSyntaxSig = "";
    this.cycle?.evaluateDirectives(this.ctx.blockManager);
  }
}
window.GmcContentAutomationHelper = ContentAutomationHelper;

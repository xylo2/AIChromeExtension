// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Automatisation des corrections syntaxiques, emplacements, auto-tests et build_package.py.
 */
class ContentAutomationHelper {
  /** Initialise les compteurs d'auto-fix, d'auto-tests et le panneau de build. */
  constructor(ctx) {
    this.ctx = ctx;
    this.autoFixEnabled = true;
    this.autoTestEnabled = false;
    this.lastAutoSyntaxSig = "";
    this.lastAutoPathSig = "";
    this.autoSyntaxAttemptsByFile = new Map();
    this.MAX_AUTO_SYNTAX_PER_FILE = 2;
    this.lastAutoTestEventSig = "";
    this.autoFixNoticeTimer = null;
    this.autoFixNoticeLabel = "";
    this.buildPanel = null;
    this.buildAutoCloseTimer = null;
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
    chrome.storage?.local?.get?.(["gmcAutoTest"], (res) => {
      if (typeof res?.gmcAutoTest === "boolean") this.autoTestEnabled = res.gmcAutoTest;
      this.syncToggleButtons();
    });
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
      els.autoTestBtn.textContent = this.autoTestEnabled ? "🧪 Auto ON" : "🧪 Auto OFF";
      els.autoTestBtn.setAttribute?.("aria-pressed", String(this.autoTestEnabled));
      els.autoTestBtn.classList.toggle("state-pass", this.autoTestEnabled);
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
  /** Évalue les événements entrants pour déclencher auto-fix, alerte chemin ou auto-tests. */
  evaluateState(nextState) {
    const evSig = String(nextState?.lastEvent || "");
    const okMatch = evSig.match(/^\[(?:OK|COMPLET)\]\s+([^\s(]+)/);
    if (okMatch) this.autoSyntaxAttemptsByFile.delete(okMatch.at(1));
    if (nextState?.hasPathError && /^\[BLOQU[EÉ]\]/.test(evSig)) {
      if (evSig !== this.lastAutoPathSig) {
        this.lastAutoPathSig = evSig;
        this.sendPathErrorToAi(evSig);
      }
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
    if (this.autoTestEnabled && nextState?.running && nextState?.hasRunTestsClip && !nextState?.hasSyntaxError && /^\[(?:OK|COMPLET)\]/.test(evSig)) {
      if (evSig !== this.lastAutoTestEventSig && !this.ctx.testActions?.panel?.isRunning) {
        this.lastAutoTestEventSig = evSig;
        if (typeof this.ctx.testActions?.startTestExecution === "function") this.ctx.testActions.startTestExecution(false, false);
        else this.ctx.els.testsBtn?.click();
      }
    }
  }

  /** Crée ou retourne le panneau de sortie dédié au script build_package.py. */
  ensureBuildPanel() {
    if (!this.buildPanel && window.GmcTestOutputPanelManager) {
      this.buildPanel = new window.GmcTestOutputPanelManager(
        this.ctx.chatInjector,
        () => this.ctx.sendBgMessage({ type: "STOP_BUILD_PACKAGE" }, () => {}),
        () => this.ctx.setBtnState(this.ctx.els.buildBtn, null, "🔨 Build")
      );
    }
    return this.buildPanel;
  }

  /** Finalise l'affichage de build_package.py (succès, arrêt ou erreur). */
  finalizeBuildPackage(res) {
    const { els, setBtnState, chatInjector, tokenBudget, updateIndicators } = this.ctx;
    const panel = this.ensureBuildPanel();
    els.buildBtn.disabled = false;
    if (this.buildAutoCloseTimer) { clearTimeout(this.buildAutoCloseTimer); this.buildAutoCloseTimer = null; }
    if (res?.stopped) {
      setBtnState(els.buildBtn, "fail", "⏹️ Build arrêté");
      panel?.finish(false, panel.fullReport || "Génération du package arrêtée.", true);
      updateIndicators?.();
      return;
    }
    const finalReport = String(res?.output ?? panel?.fullReport ?? "").trim();
    if (res?.ok) {
      panel?.finish(true, finalReport || "Package généré avec succès.", false);
      els.buildBtn.title = finalReport || "Package généré avec succès";
      setBtnState(els.buildBtn, "pass", "✅ Build OK");
      this.buildAutoCloseTimer = setTimeout(() => { this.buildAutoCloseTimer = null; setBtnState(els.buildBtn, null, "🔨 Build"); els.buildBtn.title = "Générer le package (tools/build_package.py)"; }, 3500);
      updateIndicators?.();
      return;
    }
    const errTxt = String(res?.error || finalReport || "Erreur lors de build_package.py.");
    panel?.finish(false, errTxt, false);
    els.buildBtn.title = errTxt;
    setBtnState(els.buildBtn, "fail", "❌ Build KO");
    const ticks = String.fromCharCode(96).repeat(3);
    const trimmed = errTxt.length <= 3200 ? errTxt : errTxt.slice(0, 3200).trim() + "\n[... tronqué ...]";
    const prompt = `Échec lors de l'exécution de \x60tools/build_package.py\x60 :\n${ticks}text\n${trimmed}\n${ticks}\nPeux-tu analyser et corriger ce problème ?\n`;
    if (chatInjector?.insertPrompt?.(prompt, true)) tokenBudget?.recordPayload(prompt);
    updateIndicators?.();
  }

  /** Démarre la génération du package en streaming et suit sa progression. */
  triggerBuildPackage(project) {
    const { els, sendBgMessage, setBtnState, updateIndicators } = this.ctx;
    const panel = this.ensureBuildPanel();
    if (!els.buildBtn || els.buildBtn.disabled || panel?.isRunning) { if (panel?.isRunning && !panel.panelEl) panel.toggle(); return; }
    els.buildBtn.disabled = true;
    setBtnState(els.buildBtn, "running", "⏳ Build...");
    panel?.open("⏳ Exécution de build_package.py en cours...", "", true, "Build package", project);
    updateIndicators?.();
    sendBgMessage({ type: "START_BUILD_PACKAGE" }, (startRes) => {
      const errTxt = String(startRes?.error || "");
      if (errTxt === "not_found") { panel?.appendChunk("Mode streaming indisponible. Exécution synchrone...\n"); sendBgMessage({ type: "BUILD_PACKAGE" }, (r) => this.finalizeBuildPackage(r)); return; }
      if (!startRes?.ok && !/déjà en cours/i.test(errTxt)) { this.finalizeBuildPackage(startRes); return; }
      let offset = 0;
      if (window.__gmcBuildStreamTimer) clearInterval(window.__gmcBuildStreamTimer);
      window.__gmcBuildStreamTimer = setInterval(() => {
        sendBgMessage({ type: "POLL_BUILD_STREAM", offset }, (snap) => {
          if (!snap?.ok) return;
          if (snap.chunk) panel?.appendChunk(snap.chunk);
          offset = Number(snap.offset || offset);
          if (!snap.running) { clearInterval(window.__gmcBuildStreamTimer); window.__gmcBuildStreamTimer = null; this.finalizeBuildPackage(snap); }
        });
      }, 300);
    });
  }
}
window.GmcContentAutomationHelper = ContentAutomationHelper;

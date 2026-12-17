// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { CycleParentAutomation } from "./cycle_automation";
import { CycleAutomationHelper } from "./cycle_automation";

/** Contrat des templates de prompts externes utilisés par l'auto-fix. */
export interface PromptTemplateRenderer {
  render?: (tplId: string, vars: Record<string, string>) => string | null;
  renderOrAlert?: (tplId: string, vars: Record<string, string>) => string;
}

/** Contexte d'exécution du content script fourni à ContentAutomationHelper. */
export type ContentAutomationContext = CycleParentAutomation["ctx"] & {
  els: {
    autoSyntaxBtn?: HTMLButtonElement | null;
    autoTestBtn?: HTMLButtonElement | null;
    testsBtn?: HTMLButtonElement | null;
  };
  promptTemplates?: PromptTemplateRenderer | null;
  chatInjector?: {
    insertPrompt?: (
      prompt: string,
      auto: boolean | { minDelayMs?: number; maxWaitMs?: number }
    ) => boolean;
  };
};

/** État du watcher reçu par evaluateState. */
export interface AutomationWatcherState {
  running?: boolean;
  hasHeaderError?: boolean;
  hasPathError?: boolean;
  hasSyntaxError?: boolean;
  hasRunTestsClip?: boolean;
  recentEvents?: string[];
  lastEvent?: string | null;
}
/**
 * Automatisation des corrections syntaxiques, troncatures et cycle complet.
 */
export class ContentAutomationHelper implements CycleParentAutomation {
  readonly ctx: ContentAutomationContext;
  readonly cycle: CycleAutomationHelper;
  autoFixEnabled = true;
  lastAutoSyntaxSig = "";
  lastAutoPathSig = "";
  lastAutoHeaderSig = "";
  autoSyntaxAttemptsByFile = new Map<string, number>();
  readonly MAX_AUTO_SYNTAX_PER_FILE = 2;
  autoFixNoticeTimer: ReturnType<typeof setTimeout> | null = null;
  autoFixNoticeLabel = "";

  constructor(ctx: ContentAutomationContext) {
    this.ctx = ctx;
    const win = typeof window !== "undefined"
      ? (window as unknown as Record<string, unknown>)
      : {};
    const TplCls = win.GmcPromptTemplatesManager as
      | (new (sendFn: unknown) => PromptTemplateRenderer)
      | undefined;
    if (this.ctx && !this.ctx.promptTemplates && TplCls) {
      this.ctx.promptTemplates = new TplCls(this.ctx.sendBgMessage || null);
    }
    this.cycle = new CycleAutomationHelper(this);
  }

  /** Indique si le mode Cycle automatique est actif. */
  get autoCycleEnabled(): boolean {
    return this.cycle.enabled;
  }

  /** Active ou désactive le mode Cycle automatique. */
  set autoCycleEnabled(val: boolean) {
    this.cycle.enabled = Boolean(val);
    if (!this.cycle.enabled) this.cycle.armedByManualCopy = false;
  }

  /** Signale une copie manuelle d'un bloc pour armer le cycle. */
  notifyManualBlockCopy(): void {
    this.cycle.notifyManualBlockCopy(this.ctx.blockManager);
  }

  /** Réactive et réinitialise les compteurs auto-fix au démarrage. */
  enableAutoFixOnStart(): void {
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
  loadPrefs(): void {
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
  stopAutoCycle(): void {
    this.cycle.stop();
  }

  /** Annule le minuteur de notification visuelle d'envoi auto-fix. */
  clearAutoFixNotice(): void {
    if (this.autoFixNoticeTimer) {
      clearTimeout(this.autoFixNoticeTimer);
      this.autoFixNoticeTimer = null;
    }
    this.autoFixNoticeLabel = "";
  }

  /** Affiche temporairement le fichier et l'essai sur le bouton Fix. */
  notifyAutoFixTriggered(fileKey: string, attemptNum: number): void {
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
  isHandlingCurrentError(): boolean {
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
  syncToggleButtons(): void {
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
      const armed = Boolean(this.cycle.armedByManualCopy);
      const paused = Boolean(this.cycle.quotaPausedUntil > Date.now());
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
  extractSyntaxEventFile(evSig: string): string {
    const m = String(evSig || "").match(/^\[(?:SYNTAXE|TRUNC)\]\s+([^\s(]+)/);
    return m ? m[1] : "";
  }

  /** Remet à zéro le compteur d'essais auto-fix pour un fichier donné. */
  resetSyntaxAttempts(evSig: string): void {
    const fk = this.extractSyntaxEventFile(evSig);
    if (fk) this.autoSyntaxAttemptsByFile.delete(fk);
    else this.autoSyntaxAttemptsByFile.clear();
    this.lastAutoSyntaxSig = "";
    this.clearAutoFixNotice();
    this.syncToggleButtons();
  }

  /** Récupère l'erreur de syntaxe ou troncature depuis le template .md. */
  sendSyntaxErrorToAi(
    fallbackText = "",
    onSent: ((file: string) => void) | null = null
  ): void {
    const {
      blockManager,
      sendBgMessage,
      chatInjector,
      tokenBudget,
      promptTemplates,
      updateIndicators,
    } = this.ctx;
    blockManager?.resetAutoSuiteQuota?.();
    sendBgMessage?.({ type: "GET_SYNTAX_ERROR" }, (rawRes) => {
      const res = rawRes as {
        ok?: boolean;
        syntax_error?: {
          kind?: string;
          file?: string;
          message?: string;
          snippet?: string;
        };
      } | undefined;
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
        snippet: err?.snippet || "",
      };
      const prompt = typeof promptTemplates?.renderOrAlert === "function"
        ? promptTemplates.renderOrAlert(tplId, vars)
        : (promptTemplates?.render?.(tplId, vars) || "");
      if (!prompt) {
        updateIndicators?.();
        return;
      }
      tokenBudget?.recordPayload?.(prompt);
      const sent = chatInjector?.insertPrompt?.(prompt, {
        minDelayMs: 650,
        maxWaitMs: 5500,
      });
      if (sent && typeof onSent === "function") onSent(fileVal || "");
      updateIndicators?.();
    });
  }

  /** Signale à l'IA que les emplacements fournis sont hors workspace. */
  sendPathErrorToAi(fallbackText = ""): void {
    const {
      blockManager,
      sendBgMessage,
      chatInjector,
      tokenBudget,
      updateIndicators,
    } = this.ctx;
    blockManager?.resetAutoSuiteQuota?.();
    sendBgMessage?.({ type: "GET_PATH_ERROR" }, (rawRes) => {
      const res = rawRes as {
        path_error?: { headers?: string[]; allowed_projects?: string[] };
      } | undefined;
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
          + "avec le bon chemin préfixé par le projet cible ?",
      ].join("\n");
      tokenBudget?.recordPayload?.(prompt);
      chatInjector?.insertPrompt?.(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
      updateIndicators?.();
    });
  }

  /** Signale à l'IA qu'une balise FILE / FILE_PART est malformée. */
  sendHeaderErrorToAi(fallbackText = ""): void {
    const {
      blockManager,
      sendBgMessage,
      chatInjector,
      tokenBudget,
      updateIndicators,
    } = this.ctx;
    blockManager?.resetAutoSuiteQuota?.();
    sendBgMessage?.({ type: "GET_HEADER_ERROR" }, (rawRes) => {
      const res = rawRes as {
        header_error?: { headers?: string[] };
      } | undefined;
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
          + "Peux-tu renvoyer ces blocs avec une balise valide ?",
      ].join("\n");
      tokenBudget?.recordPayload?.(prompt);
      chatInjector?.insertPrompt?.(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
      updateIndicators?.();
    });
  }

  /** Délègue le traitement des blocs scannés au gestionnaire de cycle. */
  processScannedBlocks(
    blockManager: CycleParentAutomation["ctx"]["blockManager"]
  ): void {
    this.cycle.processScannedBlocks(blockManager);
  }

  /** Traite l'événement [SYNTAXE] ou [TRUNC] entrant. */
  handleSyntaxStateEvent(evSig: string): void {
    if (!this.autoFixEnabled || !evSig || evSig === this.lastAutoSyntaxSig) {
      return;
    }
    this.lastAutoSyntaxSig = evSig;
    const fk = this.extractSyntaxEventFile(evSig) || "__default__";
    if (this.cycle.handleCorruptRedFile(fk)) return;
    const tries = this.autoSyntaxAttemptsByFile.get(fk) || 0;
    if (tries >= this.MAX_AUTO_SYNTAX_PER_FILE) {
      this.clearAutoFixNotice();
      if (this.ctx.els.autoSyntaxBtn) {
        this.ctx.els.autoSyntaxBtn.textContent = "⏸️ Fix max (" + fk + ")";
      }
      this.ctx.updateIndicators?.();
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
  evaluateState(nextState: AutomationWatcherState): void {
    const evSig = String(nextState?.lastEvent || "");
    const okMatch = evSig.match(/^\[(?:OK|COMPLET)\]\s+([^\s(]+)/);
    if (okMatch) {
      const okFile = okMatch[1];
      this.autoSyntaxAttemptsByFile.delete(okFile);
      this.cycle.onFileVerified(okFile);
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
    this.cycle.evaluateDirectives(this.ctx.blockManager);
  }
}

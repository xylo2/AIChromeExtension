// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Représentation minimale d'un bloc suivi dans le cycle automatique. */
export interface CycleTrackedBlock {
  headerName: string;
  virtualRawCode?: string;
  el?: Element | null;
}

/** Contexte minimal attendu pour l'envoi temporisé et le cycle automatique. */
export interface CycleDispatchContext {
  blockManager?: {
    resetAutoSuiteQuota?: () => void;
    copyAndPurgeAll?: (isAuto: boolean) => number | Promise<number>;
    getUnpurgedCount?: () => number;
    getUnpurgedBlocks?: () => CycleTrackedBlock[];
    isSpilledItem?: (b: CycleTrackedBlock) => boolean;
    suiteHelper?: {
      cancelQuotaResume?: () => void;
      scheduleQuotaResume?: (
        delayMs: number,
        labelHHMM: string,
        onResume: () => void,
        onCancel: () => void
      ) => void;
    };
  };
  tokenBudget?: {
    recordPayload?: (prompt: string) => void;
    getUsageRatio?: () => number;
    usedTokens?: number;
    maxTokens?: number;
    formatBadgeState?: () => { level?: string };
  };
  chatInjector?: { insertPrompt?: (prompt: string, auto: boolean) => boolean };
}

/** Résultat de détection d'une pause de quota horaire. */
export interface QuotaResetInfo {
  resetAtMs: number;
  delayMs: number;
  labelHHMM: string;
}

/**
 * Temporisation d'envoi, pause quota horaire, streaming et budget.
 */
export class CycleQuotaHelper {
  readonly MIN_AUTO_SEND_INTERVAL_MS = 2000;
  lastAutoSendAt = 0;
  lastDispatchedTurnSig = "";
  autoSendDelayTimer: ReturnType<typeof setTimeout> | null = null;
  quotaResumeTimer: ReturnType<typeof setTimeout> | null = null;

  /** Annule les minuteurs d'envoi différé et de reprise quota. */
  clearTimers(): void {
    this.lastAutoSendAt = 0;
    this.lastDispatchedTurnSig = "";
    if (this.autoSendDelayTimer) {
      clearTimeout(this.autoSendDelayTimer);
      this.autoSendDelayTimer = null;
    }
    if (this.quotaResumeTimer) {
      clearTimeout(this.quotaResumeTimer);
      this.quotaResumeTimer = null;
    }
  }
  /** Envoie un prompt avec délai minimal de 2 s et verrou par tour. */
  dispatchPrompt(
    ctx: CycleDispatchContext,
    prompt: string,
    isEnabledFn: () => boolean,
    immediate = false,
    turnKey = ""
  ): boolean {
    const cleanKey = String(turnKey || "").trim();
    const sig = cleanKey ? `${cleanKey}::${String(prompt || "").trim()}` : "";
    if (sig && sig === this.lastDispatchedTurnSig) return false;
    if (sig) this.lastDispatchedTurnSig = sig;
    if (this.autoSendDelayTimer) {
      clearTimeout(this.autoSendDelayTimer);
      this.autoSendDelayTimer = null;
    }
    /** Enregistre le budget et insère le prompt dans le chat. */
    const sendNow = () => {
      this.lastAutoSendAt = Date.now();
      ctx.blockManager?.resetAutoSuiteQuota?.();
      ctx.tokenBudget?.recordPayload?.(prompt);
      ctx.chatInjector?.insertPrompt?.(prompt, true);
    };
    const elapsed = this.lastAutoSendAt > 0
      ? Date.now() - this.lastAutoSendAt
      : this.MIN_AUTO_SEND_INTERVAL_MS;
    if (immediate || elapsed >= this.MIN_AUTO_SEND_INTERVAL_MS) {
      sendNow();
      return true;
    }
    this.autoSendDelayTimer = setTimeout(() => {
      this.autoSendDelayTimer = null;
      if (isEnabledFn()) sendNow();
    }, this.MIN_AUTO_SEND_INTERVAL_MS - elapsed);
    return true;
  }

  /** Détecte un quota horaire et extrait l'heure de reprise. */
  detectQuotaReset(prose: string, nowMs = Date.now()): QuotaResetInfo | null {
    const raw = String(prose || "").trim();
    if (!raw) return null;
    const clean = raw
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    const quotaRe = new RegExp(
      "(?:limite\\s+horaire|quota\\s+horaire"
        + "|limite\\s+(?:de\\s+)?(?:requetes|messages|utilisation)"
        + "|hourly\\s+limit|usage\\s+limit|rate\\s+limit"
        + "|trop\\s+de\\s+requetes|too\\s+many\\s+requests"
        + "|reessayer\\s+a|try\\s+again\\s+at|resets?\\s+at"
        + "|reinitialis\\w*\\s+a)",
      "i"
    );
    if (!quotaRe.test(clean)) return null;
    const m = raw.match(/\b(\d{1,2})\s*[:hH]\s*(\d{2})(?:\s*(am|pm))?\b/i);
    if (!m) return { resetAtMs: 0, delayMs: 0, labelHHMM: "" };
    let hh = Number(m[1]);
    const mm = Number(m[2]);
    const ampm = String(m[3] || "").toLowerCase();
    if (ampm === "pm" && hh < 12) hh += 12;
    if (ampm === "am" && hh === 12) hh = 0;
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
      return { resetAtMs: 0, delayMs: 0, labelHHMM: "" };
    }
    const target = new Date(nowMs);
    target.setHours(hh, mm, 15, 0);
    if (target.getTime() <= nowMs) target.setDate(target.getDate() + 1);
    const labelHHMM = `${String(hh).padStart(2, "0")}:`
      + `${String(mm).padStart(2, "0")}`;
    const delayMs = Math.max(15000, target.getTime() - nowMs);
    return { resetAtMs: target.getTime(), delayMs, labelHHMM };
  }
  /** Programme la reprise après quota horaire. */
  scheduleQuotaPause(
    prose: string,
    suiteHelper: {
      scheduleQuotaResume?: (
        delayMs: number,
        labelHHMM: string,
        onResume: () => void,
        onCancel: () => void
      ) => void;
    } | null | undefined,
    onResume: () => void,
    onCancel: () => void
  ): number {
    const res = this.detectQuotaReset(prose);
    if (!res || res.delayMs <= 0) return 0;
    if (suiteHelper?.scheduleQuotaResume) {
      suiteHelper.scheduleQuotaResume(
        res.delayMs,
        res.labelHHMM,
        onResume,
        onCancel
      );
    } else {
      if (this.quotaResumeTimer) clearTimeout(this.quotaResumeTimer);
      this.quotaResumeTimer = setTimeout(() => {
        this.quotaResumeTimer = null;
        onResume();
      }, res.delayMs);
    }
    return res.resetAtMs;
  }

  /** Détecte si l'IA génère encore sa réponse dans le DOM. */
  isAssistantStreaming(): boolean {
    const canQuery = typeof document !== "undefined"
      && typeof document.querySelectorAll === "function";
    if (!canQuery) return false;
    const stopSel = [
      'button[aria-label*="Arrêter" i]', 'button[aria-label*="Stop" i]',
      'button[title*="Arrêter" i]', 'button[title*="Stop" i]',
      '[data-testid*="stop" i]', '.ds-icon-button--stop', '.stop-generating'
    ].join(", ");
    const ownSel = ".gmc-floating-bar, .gmc-git-panel, .gmc-autosuite-banner";
    for (const el of Array.from(document.querySelectorAll(stopSel))) {
      const htmlEl = el as HTMLElement & { disabled?: boolean };
      if (htmlEl.closest?.(ownSel)) continue;
      if (htmlEl.disabled || htmlEl.offsetParent === null) continue;
      return true;
    }
    return false;
  }

  /** Calcule le ratio d'utilisation du budget de tokens. */
  computeBudgetRatio(budget: CycleDispatchContext["tokenBudget"]): number {
    if (!budget) return 0;
    if (typeof budget.getUsageRatio === "function") {
      return Number(budget.getUsageRatio()) || 0;
    }
    if (typeof budget.usedTokens === "number" && (budget.maxTokens || 0) > 0) {
      return budget.usedTokens / (budget.maxTokens || 1);
    }
    return budget.formatBadgeState?.()?.level === "fail" ? 0.85 : 0;
  }
}

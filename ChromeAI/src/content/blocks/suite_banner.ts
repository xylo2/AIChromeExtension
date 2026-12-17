// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Contrat minimal de l'injecteur de chat attendu par SuiteBannerHelper. */
export interface SuiteBannerChatTarget {
  findChatInputElement?(): HTMLElement | null;
  findComposerContainer?(inputEl: HTMLElement): HTMLElement;
  getInputText?(inputEl: HTMLElement | null): string;
  insertPrompt?(promptText: string, autoSubmit?: boolean): boolean;
}

/** Contrat minimal du gestionnaire de blocs pour l'auto-Continue. */
export interface SuiteBlockManagerTarget {
  getUnpurgedCount(): number;
  findTurnContainer(el: Element | null): Element | null;
  hasSuitePromptAfterBlock(item: { el: Element | null }): boolean;
}

/**
 * Bannière flottante avec compte à rebours annulable et auto-Continue.
 */
export class SuiteBannerHelper {
  readonly chat: SuiteBannerChatTarget | null;
  readonly canAutoSuite: () => boolean;
  readonly AUTO_SUITE_DELAY_MS = 2800;
  readonly MAX_CONSECUTIVE_AUTO_SUITE = 2;

  countdownTimer: ReturnType<typeof setInterval> | null = null;
  bannerEl: HTMLDivElement | null = null;
  autoSentSuiteForTurn: Element | null = null;
  consecutiveAutoSuiteCount = 0;
  pendingSuiteTimer: ReturnType<typeof setTimeout> | null = null;
  quotaResumeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    chatInjector: SuiteBannerChatTarget | null,
    canAutoSuiteFn: (() => boolean) | null = null
  ) {
    this.chat = chatInjector;
    this.canAutoSuite = typeof canAutoSuiteFn === "function"
      ? canAutoSuiteFn
      : () => true;
    this.bindUserTypingCancelsAutoSuite();
  }

  /** Réinitialise le quota auto-Continue dès que l'utilisateur saisit. */
  bindUserTypingCancelsAutoSuite(): void {
    const canListen = typeof document !== "undefined"
      && typeof document.addEventListener === "function";
    if (!canListen) return;
    /** Annule l'envoi différé sur frappe clavier ou collage. */
    const cancel = (ev: Event) => {
      const kEv = ev as KeyboardEvent;
      const modKey = ev?.type === "keydown"
        && (kEv.ctrlKey || kEv.metaKey || kEv.altKey);
      if (ev?.isTrusted !== false && !modKey) this.resetQuota();
    };
    ["keydown", "beforeinput", "input", "paste"].forEach((evtName) => {
      document.addEventListener(evtName, cancel, true);
    });
  }

  /** Indique si la zone de saisie du compositeur contient un brouillon. */
  isComposerNonEmpty(): boolean {
    const inputEl = this.chat?.findChatInputElement?.() || null;
    return Boolean(inputEl && this.chat?.getInputText?.(inputEl) !== "");
  }

  /** Réinitialise le compteur d'envois automatiques et annule le minuteur. */
  resetQuota(): void {
    this.consecutiveAutoSuiteCount = 0;
    if (this.pendingSuiteTimer) {
      clearTimeout(this.pendingSuiteTimer);
      this.pendingSuiteTimer = null;
    }
    this.hide();
  }

  /** Arrête le compte à rebours et supprime la bannière flottante. */
  hide(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.bannerEl) {
      this.bannerEl.remove();
      this.bannerEl = null;
    }
  }
  /** Aligne la bannière juste au-dessus du compositeur et des boutons. */
  positionAboveComposer(banner: HTMLDivElement): void {
    const inputEl = typeof this.chat?.findChatInputElement === "function"
      ? this.chat.findChatInputElement()
      : null;
    const composerBox = inputEl
      && typeof this.chat?.findComposerContainer === "function"
      ? this.chat.findComposerContainer(inputEl)
      : inputEl?.parentElement;
    const rect = composerBox
      && typeof composerBox.getBoundingClientRect === "function"
      ? composerBox.getBoundingClientRect()
      : null;
    const quickEl = typeof document?.querySelector === "function"
      ? document.querySelector(".gmc-composer-quick-group")
      : null;
    const quickRect = quickEl
      && typeof quickEl.getBoundingClientRect === "function"
      ? quickEl.getBoundingClientRect()
      : null;
    const viewW = typeof window !== "undefined" ? (window.innerWidth || 0) : 0;
    const viewH = typeof window !== "undefined" ? (window.innerHeight || 0) : 0;
    if (rect && rect.height > 0 && rect.top > 40 && viewH > 0) {
      const topEdge = quickRect && quickRect.height > 0 && quickRect.top > 40
        ? Math.min(rect.top, quickRect.top)
        : rect.top;
      banner.style.bottom = Math.max(12, Math.round(viewH - topEdge + 10)) + "px";
      if (rect.width > 0 && viewW > 0) {
        banner.style.left = Math.round(rect.left + rect.width / 2) + "px";
        banner.style.right = "auto";
        banner.style.transform = "translateX(-50%)";
      }
    }
  }

  /** Formate une durée restante en secondes ou en mm:ss / hh:mm:ss. */
  formatCountdown(remainingMs: number): string {
    const ms = Math.max(0, remainingMs);
    if (ms < 60000) return `${Math.max(0.1, ms / 1000).toFixed(1)}s`;
    const totalSec = Math.ceil(ms / 1000);
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    /** Formate un entier sur deux chiffres. */
    const pad = (n: number) => String(n).padStart(2, "0");
    return hrs > 0
      ? `${hrs}h${pad(mins)}m${pad(secs)}s`
      : `${pad(mins)}m${pad(secs)}s`;
  }

  /** Émet une notification navigateur discrète si autorisée. */
  notifyPause(body: string): void {
    const canNotify = typeof Notification !== "undefined"
      && Notification.permission === "granted";
    if (canNotify) {
      try {
        new Notification("Cycle automatique en pause", { body });
      } catch {}
    }
  }

  /** Annule toute reprise programmée suite à une pause de quota. */
  cancelQuotaResume(): void {
    if (this.quotaResumeTimer) {
      clearTimeout(this.quotaResumeTimer);
      this.quotaResumeTimer = null;
    }
    this.hide();
  }

  /** Programme une reprise automatique avec compte à rebours visible. */
  scheduleQuotaResume(
    delayMs: number,
    labelHHMM: string,
    onResume: () => void,
    onCancel: () => void
  ): void {
    this.cancelQuotaResume();
    const prefix = labelHHMM
      ? `⏸️ Quota horaire — reprise auto à ${labelHHMM}`
      : "⏸️ Quota horaire atteint";
    this.notifyPause(prefix);
    this.show(
      delayMs,
      () => {
        this.cancelQuotaResume();
        if (typeof onCancel === "function") onCancel();
      },
      (remMs) => `${prefix} (${this.formatCountdown(remMs)})…`
    );
    this.quotaResumeTimer = setTimeout(() => {
      this.quotaResumeTimer = null;
      this.hide();
      if (typeof onResume === "function") onResume();
    }, delayMs);
  }

  /** Affiche un compte à rebours annulable avant l'envoi automatique. */
  show(
    delayMs: number,
    onCancel: () => void,
    formatLabel: ((remMs: number) => string) | null = null
  ): void {
    this.hide();
    const canMount = typeof document !== "undefined"
      && typeof document.createElement === "function"
      && Boolean(document.body?.appendChild);
    if (!canMount) return;
    const banner = document.createElement("div");
    banner.className = "gmc-autosuite-banner";
    const label = document.createElement("span");
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "gmc-autosuite-cancel";
    cancelBtn.textContent = "Annuler";
    cancelBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      onCancel();
    });
    banner.append(label, cancelBtn);
    document.body.appendChild(banner);
    this.bannerEl = banner;
    const deadline = Date.now() + delayMs;
    /** Actualise la position et le texte du compte à rebours. */
    const updateLabel = () => {
      this.positionAboveComposer(banner);
      const remMs = deadline - Date.now();
      const secsTxt = Math.max(0.1, remMs / 1000).toFixed(1);
      label.textContent = typeof formatLabel === "function"
        ? formatLabel(remMs)
        : `⏳ Envoi auto de « Continue » dans ${secsTxt}s…`;
    };
    updateLabel();
    this.countdownTimer = setInterval(updateLabel, 200);
  }

  /** Planifie l'envoi automatique différé de « Continue ». */
  scheduleAutoSuite(
    item: { el: Element | null },
    mgr: SuiteBlockManagerTarget
  ): boolean {
    const canSend = this.canAutoSuite()
      && this.chat
      && typeof this.chat.insertPrompt === "function";
    if (!canSend) return false;
    if (this.consecutiveAutoSuiteCount >= this.MAX_CONSECUTIVE_AUTO_SUITE) {
      return false;
    }
    if (mgr.getUnpurgedCount() > 0 || this.isComposerNonEmpty()) return false;
    const turnKey = mgr.findTurnContainer(item.el) || item.el;
    if (this.autoSentSuiteForTurn === turnKey || !mgr.hasSuitePromptAfterBlock(item)) {
      return false;
    }
    this.autoSentSuiteForTurn = turnKey;
    if (this.pendingSuiteTimer) clearTimeout(this.pendingSuiteTimer);
    this.show(this.AUTO_SUITE_DELAY_MS, () => this.resetQuota());
    this.pendingSuiteTimer = setTimeout(() => {
      this.pendingSuiteTimer = null;
      this.hide();
      const overQuota = this.consecutiveAutoSuiteCount >= this.MAX_CONSECUTIVE_AUTO_SUITE;
      if (!this.canAutoSuite() || overQuota || this.isComposerNonEmpty()) {
        return;
      }
      this.consecutiveAutoSuiteCount += 1;
      this.chat?.insertPrompt?.("Continue", true);
    }, this.AUTO_SUITE_DELAY_MS);
    return true;
  }
}

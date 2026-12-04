// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Bannière flottante avec compte à rebours annulable et pilotage de l'auto-Continue.
 */
class SuiteBannerHelper {
  /** Initialise la référence à l'injecteur de chat et l'état du minuteur. */
  constructor(chatInjector, canAutoSuiteFn = null) {
    this.chat = chatInjector;
    this.canAutoSuite = typeof canAutoSuiteFn === "function" ? canAutoSuiteFn : () => true;
    this.AUTO_SUITE_DELAY_MS = 2800;
    this.MAX_CONSECUTIVE_AUTO_SUITE = 2;
    this.countdownTimer = null;
    this.bannerEl = null;
    this.autoSentSuiteForTurn = null;
    this.consecutiveAutoSuiteCount = 0;
    this.pendingSuiteTimer = null;
    this.bindUserTypingCancelsAutoSuite();
  }

  /** Réinitialise le quota auto-Continue dès que l'utilisateur saisit du texte. */
  bindUserTypingCancelsAutoSuite() {
    if (typeof document === "undefined" || typeof document.addEventListener !== "function") return;
    const cancel = (ev) => {
      const modKey = ev?.type === "keydown" && (ev.ctrlKey || ev.metaKey || ev.altKey);
      if (ev?.isTrusted !== false && !modKey) this.resetQuota();
    };
    ["keydown", "beforeinput", "input", "paste"].forEach((evtName) => {
      document.addEventListener(evtName, cancel, true);
    });
  }

  /** Indique si la zone de saisie du compositeur contient déjà un brouillon. */
  isComposerNonEmpty() {
    const inputEl = this.chat?.findChatInputElement?.();
    return Boolean(inputEl && this.chat?.getInputText?.(inputEl) !== "");
  }

  /** Réinitialise le compteur d'envois automatiques et annule tout minuteur en cours. */
  resetQuota() {
    this.consecutiveAutoSuiteCount = 0;
    if (this.pendingSuiteTimer) {
      clearTimeout(this.pendingSuiteTimer);
      this.pendingSuiteTimer = null;
    }
    this.hide();
  }

  /** Arrête le compte à rebours et supprime la bannière flottante. */
  hide() {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.bannerEl) {
      this.bannerEl.remove();
      this.bannerEl = null;
    }
  }
  /** Aligne la bannière juste au-dessus du compositeur et des boutons rapides. */
  positionAboveComposer(banner) {
    const inputEl = typeof this.chat?.findChatInputElement === "function" ? this.chat.findChatInputElement() : null;
    const composerBox = inputEl && typeof this.chat?.findComposerContainer === "function"
      ? this.chat.findComposerContainer(inputEl)
      : inputEl?.parentElement;
    const rect = composerBox && typeof composerBox.getBoundingClientRect === "function"
      ? composerBox.getBoundingClientRect()
      : null;
    const quickEl = typeof document?.querySelector === "function"
      ? document.querySelector(".gmc-composer-quick-group")
      : null;
    const quickRect = quickEl && typeof quickEl.getBoundingClientRect === "function"
      ? quickEl.getBoundingClientRect()
      : null;
    const viewW = typeof window !== "undefined" ? (window.innerWidth || 0) : 0;
    const viewH = typeof window !== "undefined" ? (window.innerHeight || 0) : 0;
    if (rect && rect.height > 0 && rect.top > 40 && viewH > 0) {
      const topEdge = (quickRect && quickRect.height > 0 && quickRect.top > 40)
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

  /** Affiche un compte à rebours annulable avant l'envoi automatique de « Continue ». */
  show(delayMs, onCancel) {
    this.hide();
    if (typeof document === "undefined" || !document.createElement || !document.body?.appendChild) return;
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
    const updateLabel = () => {
      this.positionAboveComposer(banner);
      const sec = Math.max(0.1, (deadline - Date.now()) / 1000).toFixed(1);
      label.textContent = `⏳ Envoi auto de « Continue » dans ${sec}s…`;
    };
    updateLabel();
    this.countdownTimer = setInterval(updateLabel, 200);
  }

  /** Planifie l'envoi automatique différé de « Continue » en mode Cycle ON. */
  scheduleAutoSuite(item, mgr) {
    if (!this.canAutoSuite() || !this.chat || typeof this.chat.insertPrompt !== "function") return false;
    if (this.consecutiveAutoSuiteCount >= this.MAX_CONSECUTIVE_AUTO_SUITE) return false;
    if (mgr.getUnpurgedCount() > 0 || this.isComposerNonEmpty()) return false;
    const turnKey = mgr.findTurnContainer(item.el) || item.el;
    if (this.autoSentSuiteForTurn === turnKey || !mgr.hasSuitePromptAfterBlock(item)) return false;
    this.autoSentSuiteForTurn = turnKey;
    if (this.pendingSuiteTimer) clearTimeout(this.pendingSuiteTimer);
    this.show(this.AUTO_SUITE_DELAY_MS, () => this.resetQuota());
    this.pendingSuiteTimer = setTimeout(() => {
      this.pendingSuiteTimer = null;
      this.hide();
      if (!this.canAutoSuite() || this.consecutiveAutoSuiteCount >= this.MAX_CONSECUTIVE_AUTO_SUITE || this.isComposerNonEmpty()) return;
      this.consecutiveAutoSuiteCount += 1;
      this.chat.insertPrompt("Continue", true);
    }, this.AUTO_SUITE_DELAY_MS);
    return true;
  }
}
window.GmcSuiteBannerHelper = SuiteBannerHelper;

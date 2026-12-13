// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Boucliers anti-micro, anti-menu + et anti-édition de prompt natif.
 */
class FileAttacherShield {
  /** Initialise les horodatages de protection des contrôles natifs. */
  constructor() {
    this.micGuardUntil = 0;
    this.plusMenuGuardUntil = 0;
    this.editPromptGuardUntil = 0;
    this.allowProgrammaticPlusClick = false;
  }

  /** Extrait le bouton natif et ses attributs hors UI de l'extension. */
  readNativeControlMeta(el) {
    const btn = el?.closest ? (el.closest("button, [role='button']") || el) : el;
    const ownSel = [
      ".gmc-floating-bar", ".gmc-git-panel", ".gmc-composer-quick-group",
      ".gmc-placeholder", ".gmc-file-req-bar", ".gmc-prompt-queue-pill"
    ].join(", ");
    if (!btn || btn.closest?.(ownSel)) return null;
    const meta = [
      btn.getAttribute?.("aria-label") || "",
      btn.getAttribute?.("title") || "",
      btn.getAttribute?.("data-testid") || "",
      btn.getAttribute?.("data-ved") || "",
      btn.textContent || ""
    ].join(" ").toLowerCase();
    return { btn, meta };
  }

  /** Indique si le contrôle correspond au micro natif à bloquer. */
  isVoiceOrMicButton(el) {
    const info = this.readNativeControlMeta(el);
    const re = /\b(?:micro|microphone|dict[eé]e|voice|vocal|speech|audio)\b/;
    return Boolean(info && re.test(info.meta));
  }

  /** Indique si le contrôle correspond au bouton + natif du compositeur. */
  isAttachOrPlusButton(el) {
    const info = this.readNativeControlMeta(el);
    if (!info) return false;
    const popupAttr = info.btn.getAttribute?.("aria-haspopup");
    if (popupAttr === "menu" || popupAttr === "true") return true;
    if (String(info.btn.textContent || "").trim() === "+") return true;
    const re = /\b(?:ajouter|importer|plus|upload|attach|pi[eè]ce\s+jointe|fichier)\b/;
    return re.test(info.meta);
  }
  /** Indique si le contrôle édite un ancien prompt de l'historique. */
  isEditPromptButton(el) {
    const info = this.readNativeControlMeta(el);
    const turnSel = [
      "user-query", "model-response", '[data-scope-id="turn"]',
      "[data-aim-turn]", "[data-turn-id]", ".mZJni", ".ds-message"
    ].join(", ");
    const editRe = /\b(?:modifier|edit|[eé]diter)\b/;
    return Boolean(info && info.btn.closest?.(turnSel) && editRe.test(info.meta));
  }

  /** Active les boucliers anti-micro, anti-menu + et anti-édition. */
  armShield(durationMs = 2500) {
    const until = Date.now() + durationMs;
    this.micGuardUntil = Math.max(this.micGuardUntil, until);
    this.plusMenuGuardUntil = Math.max(this.plusMenuGuardUntil, until);
    this.editPromptGuardUntil = Math.max(this.editPromptGuardUntil, until);
  }

  /** Installe une capture globale bloquant les contrôles natifs parasites. */
  installGlobalShield() {
    const noDoc = typeof document === "undefined"
      || typeof document.addEventListener !== "function";
    if (noDoc || document.__gmcGlobalMicShieldInstalled) return;
    document.__gmcGlobalMicShieldInstalled = true;
    const ownSel = [
      ".gmc-floating-bar", ".gmc-git-panel", ".gmc-composer-quick-group",
      ".gmc-placeholder", ".gmc-code-header-btn", ".gmc-batch-purge-btn",
      ".gmc-commit-action-bar", ".gmc-prompt-queue-pill", ".gmc-file-req-bar"
    ].join(", ");
    /** Réarme les boucliers lors d'une interaction sur l'UI ChromeAI. */
    const arm = (ev) => {
      if (ev?.target?.closest?.(ownSel)) this.armShield(2500);
    };
    /** Bloque le clic ou focus sur les contrôles natifs protégés. */
    const block = (ev) => {
      const now = Date.now();
      const plus = now <= this.plusMenuGuardUntil
        && !this.allowProgrammaticPlusClick
        && this.isAttachOrPlusButton(ev?.target);
      const mic = now <= this.micGuardUntil && this.isVoiceOrMicButton(ev?.target);
      const edit = now <= this.editPromptGuardUntil
        && this.isEditPromptButton(ev?.target);
      if (!plus && !mic && !edit) return;
      ev.preventDefault?.();
      ev.stopPropagation?.();
      ev.stopImmediatePropagation?.();
      ev.target?.blur?.();
    };
    for (const evtName of ["pointerdown", "mousedown", "click", "focusin"]) {
      document.addEventListener(evtName, arm, true);
      document.addEventListener(evtName, block, true);
    }
  }
}
window.GmcFileAttacherShield = FileAttacherShield;

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Dépôt de pièces jointes, mise en attente différée et boucliers UI natifs.
 */
class ChatFileAttacher {
  /** Initialise l'état de suivi des pièces jointes et des boucliers. */
  constructor(injector) {
    this.injector = injector;
    this.pendingAttachmentName = "";
    this.baselineAttachmentCount = 0;
    this.stagedAttachment = null;
    this.micGuardUntil = 0;
    this.plusMenuGuardUntil = 0;
    this.editPromptGuardUntil = 0;
    this.allowProgrammaticPlusClick = false;
  }

  /** Extrait le bouton natif et ses attributs textuels hors UI de l'extension. */
  readNativeControlMeta(el) {
    const btn = el?.closest ? (el.closest("button, [role='button']") || el) : el;
    const ownSel = ".gmc-floating-bar, .gmc-git-panel, .gmc-composer-quick-group, .gmc-placeholder, .gmc-file-req-bar";
    if (!btn || btn.closest?.(ownSel)) return null;
    const meta = [
      btn.getAttribute?.("aria-label") || "", btn.getAttribute?.("title") || "",
      btn.getAttribute?.("data-testid") || "", btn.getAttribute?.("data-ved") || "", btn.textContent || ""
    ].join(" ").toLowerCase();
    return { btn, meta };
  }

  /** Indique si un contrôle correspond au bouton micro / dictée vocale natif à bloquer. */
  isVoiceOrMicButton(el) {
    const info = this.readNativeControlMeta(el);
    return Boolean(info && /\b(?:micro|microphone|dict[eé]e|voice|vocal|speech|audio)\b/.test(info.meta));
  }

  /** Indique si un contrôle correspond au bouton + / menu d'ajout natif du compositeur. */
  isAttachOrPlusButton(el) {
    const info = this.readNativeControlMeta(el);
    if (!info) return false;
    const popupAttr = info.btn.getAttribute?.("aria-haspopup");
    if (popupAttr === "menu" || popupAttr === "true" || String(info.btn.textContent || "").trim() === "+") return true;
    return /\b(?:ajouter|importer|plus|upload|attach|attachment|pi[eè]ce\s+jointe|fichier)\b/.test(info.meta);
  }

  /** Indique si un contrôle correspond à un bouton natif d'édition d'un ancien prompt. */
  isEditPromptButton(el) {
    const info = this.readNativeControlMeta(el);
    const turnSel = 'user-query, model-response, [data-scope-id="turn"], [data-aim-turn], [data-turn-id], .mZJni, .ds-message';
    return Boolean(info && info.btn.closest?.(turnSel) && /\b(?:modifier|edit|[eé]diter)\b/.test(info.meta));
  }
  /** Active les boucliers anti-micro, anti-menu + et anti-édition de prompt. */
  armShield(durationMs = 2500) {
    const until = Date.now() + durationMs;
    this.micGuardUntil = Math.max(this.micGuardUntil, until);
    this.plusMenuGuardUntil = Math.max(this.plusMenuGuardUntil, until);
    this.editPromptGuardUntil = Math.max(this.editPromptGuardUntil, until);
  }

  /** Installe une capture globale bloquant tout clic/focus parasite vers micro, + ou édition. */
  installGlobalShield() {
    if (typeof document === "undefined" || document.__gmcGlobalMicShieldInstalled || typeof document.addEventListener !== "function") return;
    document.__gmcGlobalMicShieldInstalled = true;
    const ownSel = ".gmc-floating-bar, .gmc-git-panel, .gmc-composer-quick-group, .gmc-placeholder, .gmc-code-header-btn, .gmc-batch-purge-btn, .gmc-commit-action-bar, .gmc-prompt-queue-pill, .gmc-file-req-bar";
    const armOnOwnUi = (ev) => { if (ev?.target?.closest?.(ownSel)) this.armShield(2500); };
    const blockNativeControls = (ev) => {
      const now = Date.now();
      const plusBlocked = now <= this.plusMenuGuardUntil && !this.allowProgrammaticPlusClick && this.isAttachOrPlusButton(ev?.target);
      const isBlocked = (now <= this.micGuardUntil && this.isVoiceOrMicButton(ev?.target))
        || plusBlocked || (now <= this.editPromptGuardUntil && this.isEditPromptButton(ev?.target));
      if (!isBlocked) return;
      ev.preventDefault?.(); ev.stopPropagation?.(); ev.stopImmediatePropagation?.(); ev.target?.blur?.();
    };
    for (const evtName of ["pointerdown", "mousedown", "click", "focusin"]) {
      document.addEventListener(evtName, armOnOwnUi, true);
      document.addEventListener(evtName, blockNativeControls, true);
    }
  }

  /** Remonte le DOM autour du champ de saisie pour localiser la zone du compositeur. */
  findComposerContainer(inputEl) {
    let container = inputEl ? inputEl.parentElement : document.body;
    for (let depth = 0; depth < 7 && container?.parentElement; depth++) {
      const parent = container.parentElement;
      const tag = String(parent.tagName || "").toUpperCase();
      if (["BODY", "HTML", "MAIN", "ARTICLE"].includes(tag) || parent.querySelector?.("[data-aim-turn], [data-turn-id], .ds-message, .ds-markdown")) break;
      container = parent;
    }
    return container || document.body;
  }

  /** Compte le nombre de puces de fichiers actuellement affichées dans le compositeur. */
  countAttachmentChips(container) {
    if (!container) return 0;
    const sel = "[data-file-name], [data-testid*='file'], [data-testid*='attachment'], .ds-file-card, [class*='file-card'], [class*='attachment-card'], button[aria-label*='supprimer' i], button[aria-label*='retirer' i], button[aria-label*='remove' i], button[aria-label*='delete' i]";
    return this.injector.queryDeepAll(sel, container).filter((n) => !String(n.className || "").includes("gmc-") && n.tagName !== "INPUT").length;
  }
  /** Vérifie que le chargement de la pièce jointe est terminé et visible dans l'interface. */
  isAttachmentReady(inputEl, filename) {
    if (!filename) return true;
    const container = this.findComposerContainer(inputEl);
    if (container.querySelector('[role="progressbar"], [aria-busy="true"], .loading, .spinner, .ds-loading')) return false;
    const stem = filename.replace(/\.[^.]+$/, "").toLowerCase();
    const lowerName = filename.toLowerCase();
    const hasMetaMatch = this.injector.queryDeepAll("*", container).some((n) => {
      if (String(n.className || "").includes("gmc-")) return false;
      const blob = `${n.getAttribute?.("data-file-name") || ""} ${n.getAttribute?.("aria-label") || ""} ${n.getAttribute?.("title") || ""} ${n.textContent || ""}`.toLowerCase();
      return blob.includes(lowerName) || (stem.length >= 4 && blob.includes(stem));
    });
    return hasMetaMatch || this.countAttachmentChips(container) > this.baselineAttachmentCount;
  }

  /** Sélectionne un champ input[type="file"] acceptant les fichiers texte. */
  selectCompatibleFileInput(fileInputs) {
    for (let idx = fileInputs.length - 1; idx >= 0; idx--) {
      const inp = fileInputs.at(idx);
      const accept = String(inp?.getAttribute?.("accept") || "").toLowerCase();
      const isImageOnly = accept.includes("image/") && !accept.includes("text/") && !accept.includes(".txt") && !accept.includes("*/*");
      if (!isImageOnly) return inp;
    }
    return null;
  }

  /** Referme immédiatement le menu déroulant natif + s'il a été ouvert. */
  dismissPlusMenu(plusBtn) {
    const escInit = { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true, cancelable: true };
    if (typeof KeyboardEvent === "function") {
      try { plusBtn?.dispatchEvent?.(new KeyboardEvent("keydown", escInit)); } catch (_e) {}
      try { document?.dispatchEvent?.(new KeyboardEvent("keydown", escInit)); } catch (_e) {}
    }
    if (plusBtn?.getAttribute?.("aria-expanded") === "true" && typeof plusBtn.click === "function") {
      this.allowProgrammaticPlusClick = true;
      try { plusBtn.click(); } catch (_e) {} finally { this.allowProgrammaticPlusClick = false; }
    }
  }

  /** Indique si une pièce jointe est déjà prête, en cours de chargement ou comptabilisée. */
  hasAttachmentProgress(inputEl, composerEl, filename) {
    if (this.isAttachmentReady(inputEl, filename)) return true;
    const box = composerEl || this.findComposerContainer(inputEl);
    return this.countAttachmentChips(box) > this.baselineAttachmentCount
      || Boolean(box?.querySelector?.('[role="progressbar"], [aria-busy="true"], .loading, .spinner, .ds-loading'));
  }

  /** Déclenche temporairement le bouton + natif puis referme son menu pour monter l'input. */
  revealLazyFileInput(composerEl) {
    const plusBtn = this.injector.queryDeepAll("button, [role='button']", composerEl || document.body)
      .find((b) => !this.injector.isInsideHistoryTurn(b) && this.isAttachOrPlusButton(b));
    if (!plusBtn || typeof plusBtn.click !== "function") return { input: null, plusClicked: false };
    this.allowProgrammaticPlusClick = true;
    try { plusBtn.click(); } catch (_err) {} finally { this.allowProgrammaticPlusClick = false; }
    const input = this.selectCompatibleFileInput(this.injector.queryDeepAll('input[type="file"]'));
    this.dismissPlusMenu(plusBtn);
    return { input, plusClicked: true };
  }

  /** Tente un dépôt glisser-déposer ou collage presse-papiers sur le compositeur. */
  dispatchFallbackDropOrPaste(inputEl, composerEl, dt, filename = "") {
    for (const target of [inputEl, composerEl, document.body].filter(Boolean)) {
      for (const evtName of ["dragenter", "dragover", "drop"]) {
        const evt = new DragEvent(evtName, { bubbles: true, cancelable: true, dataTransfer: dt });
        if (evtName === "drop" && (!target.dispatchEvent(evt) || this.hasAttachmentProgress(inputEl, composerEl, filename))) return;
      }
    }
    if (typeof ClipboardEvent === "function" && !this.hasAttachmentProgress(inputEl, composerEl, filename)) {
      for (const pasteTarget of [inputEl, composerEl].filter(Boolean)) {
        try {
          if (!pasteTarget.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }))
            || this.hasAttachmentProgress(inputEl, composerEl, filename)) return;
        } catch (_err) {}
      }
    }
  }

  /** Injecte le DataTransfer dans un input[type="file"] compatible si disponible. */
  applyDataTransferToInput(compatibleInput, dt) {
    if (!compatibleInput) return false;
    try {
      compatibleInput.files = dt.files;
      compatibleInput.dispatchEvent(new Event("input", { bubbles: true }));
      compatibleInput.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    } catch (_err) { return false; }
  }

  /** Effectue le dépôt physique d'un fichier texte dans le compositeur (avec relais différé). */
  attachFileDirect(filename, textContent) {
    const dt = new DataTransfer();
    dt.items.add(new File([textContent], filename, { type: "text/plain;charset=utf-8" }));
    const inputEl = this.injector.findChatInputElement();
    const composerEl = this.findComposerContainer(inputEl);
    this.pendingAttachmentName = filename || "";
    this.baselineAttachmentCount = this.countAttachmentChips(composerEl);
    const existingInput = this.selectCompatibleFileInput(this.injector.queryDeepAll('input[type="file"]'));
    const lazyRes = existingInput ? { input: existingInput, plusClicked: false } : this.revealLazyFileInput(composerEl);
    if (!this.applyDataTransferToInput(lazyRes.input, dt)) {
      if (!lazyRes.plusClicked) this.dispatchFallbackDropOrPaste(inputEl, composerEl, dt, filename);
      if (typeof setTimeout === "function") {
        setTimeout(() => {
          if (this.hasAttachmentProgress(inputEl, composerEl, filename)) return;
          const lazy = this.selectCompatibleFileInput(this.injector.queryDeepAll('input[type="file"]'));
          if (!this.applyDataTransferToInput(lazy, dt) && lazyRes.plusClicked) {
            this.dispatchFallbackDropOrPaste(inputEl, composerEl, dt, filename);
          }
        }, 60);
      }
    }
    return this.isAttachmentReady(inputEl, filename);
  }

  /** Attache un fichier texte ou le met en attente si l'utilisateur est en cours de saisie. */
  dropFile(filename, textContent, autoSubmit = true) {
    const inputEl = this.injector.findChatInputElement();
    if (this.injector.promptQueue?.isUserBusyTyping(inputEl)) {
      return this.injector.promptQueue.stageOrEnqueueAttachment(this, filename, textContent, autoSubmit);
    }
    this.stagedAttachment = null;
    this.attachFileDirect(filename, textContent);
    if (autoSubmit) {
      if (!this.injector.getInputText(inputEl)) this.injector.insertPromptImmediate(`Fichier joint (\x60${filename}\x60) :`, false);
      this.injector.waitAndSubmit(inputEl, 1000, 5000, filename);
    }
    return true;
  }

  /** Dépose un fichier sans envoi automatique et confirme la présence de sa vignette. */
  async dropFileVerified(filename, textContent) {
    const inputEl = this.injector.findChatInputElement();
    this.dropFile(filename, textContent, false);
    if (this.stagedAttachment) return true;
    if (typeof this.injector.waitForAttachmentReady === "function") return this.injector.waitForAttachmentReady(inputEl, filename, 650);
    return this.isAttachmentReady(inputEl, filename);
  }
}
window.GmcChatFileAttacher = ChatFileAttacher;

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
  }

  /** Indique si un contrôle correspond au bouton micro / dictée vocale natif à bloquer. */
  isVoiceOrMicButton(el) {
    const btn = el?.closest ? (el.closest("button, [role='button']") || el) : el;
    if (!btn || btn.closest?.(".gmc-floating-bar, .gmc-git-panel, .gmc-composer-quick-group, .gmc-placeholder")) return false;
    const meta = [
      btn.getAttribute?.("aria-label") || "",
      btn.getAttribute?.("title") || "",
      btn.getAttribute?.("data-testid") || "",
      btn.getAttribute?.("data-ved") || "",
      btn.textContent || ""
    ].join(" ").toLowerCase();
    return /\b(?:micro|microphone|dict[eé]e|voice|vocal|speech|audio)\b/.test(meta);
  }

  /** Indique si un contrôle correspond au bouton + / menu d'ajout natif du compositeur. */
  isAttachOrPlusButton(el) {
    const btn = el?.closest ? (el.closest("button, [role='button']") || el) : el;
    if (!btn || btn.closest?.(".gmc-floating-bar, .gmc-git-panel, .gmc-composer-quick-group, .gmc-placeholder")) return false;
    if (btn.getAttribute?.("aria-haspopup") === "menu" || btn.getAttribute?.("aria-haspopup") === "true") return true;
    const txt = String(btn.textContent || "").trim();
    if (txt === "+") return true;
    const meta = [
      btn.getAttribute?.("aria-label") || "",
      btn.getAttribute?.("title") || "",
      btn.getAttribute?.("data-testid") || "",
      txt
    ].join(" ").toLowerCase();
    return /\b(?:ajouter|importer|plus|upload|attach|attachment|pi[eè]ce\s+jointe|fichier)\b/.test(meta);
  }
  /** Indique si un contrôle correspond à un bouton natif d'édition d'un ancien prompt. */
  isEditPromptButton(el) {
    const btn = el?.closest ? (el.closest("button, [role='button']") || el) : el;
    if (!btn || btn.closest?.(".gmc-floating-bar, .gmc-git-panel, .gmc-composer-quick-group, .gmc-placeholder")) return false;
    const inHistoryTurn = Boolean(btn.closest?.('user-query, model-response, [data-scope-id="turn"], [data-aim-turn], [data-turn-id], .mZJni, .ds-message'));
    if (!inHistoryTurn) return false;
    const meta = [
      btn.getAttribute?.("aria-label") || "",
      btn.getAttribute?.("title") || "",
      btn.getAttribute?.("data-testid") || "",
      btn.textContent || ""
    ].join(" ").toLowerCase();
    return /\b(?:modifier|edit|[eé]diter)\b/.test(meta);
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
    const ownSel = ".gmc-floating-bar, .gmc-git-panel, .gmc-composer-quick-group, .gmc-placeholder, .gmc-code-header-btn, .gmc-batch-purge-btn, .gmc-commit-action-bar, .gmc-prompt-queue-pill";
    const armOnOwnUi = (ev) => {
      if (ev?.target?.closest?.(ownSel)) this.armShield(2500);
    };
    const blockNativeControls = (ev) => {
      const now = Date.now();
      const guardActive = now <= this.micGuardUntil || now <= this.plusMenuGuardUntil || now <= this.editPromptGuardUntil;
      if (!guardActive) return;
      const isBlocked = this.isVoiceOrMicButton(ev?.target) || this.isAttachOrPlusButton(ev?.target) || this.isEditPromptButton(ev?.target);
      if (!isBlocked) return;
      ev.preventDefault?.();
      ev.stopPropagation?.();
      ev.stopImmediatePropagation?.();
      ev.target?.blur?.();
    };
    for (const evtName of ["pointerdown", "mousedown", "click", "focusin"]) {
      document.addEventListener(evtName, armOnOwnUi, true);
      document.addEventListener(evtName, blockNativeControls, true);
    }
  }
  /** Remplace le contenu du champ de saisie et notifie les écouteurs réactifs. */
  setRawInputText(inputEl, text) {
    if (!inputEl) return;
    const val = String(text || "");
    if (inputEl.tagName === "TEXTAREA") {
      inputEl.value = val;
      inputEl.selectionStart = inputEl.selectionEnd = val.length;
      inputEl.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    inputEl.textContent = val;
    if (typeof InputEvent === "function") {
      inputEl.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: val }));
    } else {
      inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  /** Remonte le DOM autour du champ de saisie pour localiser la zone du compositeur. */
  findComposerContainer(inputEl) {
    let container = inputEl ? inputEl.parentElement : document.body;
    for (let depth = 0; depth < 7 && container?.parentElement; depth++) {
      const parent = container.parentElement;
      const tag = String(parent.tagName || "").toUpperCase();
      if (["BODY", "HTML", "MAIN", "ARTICLE"].includes(tag)) break;
      if (parent.querySelector?.("[data-aim-turn], [data-turn-id], .ds-message, .ds-markdown")) break;
      container = parent;
    }
    return container || document.body;
  }

  /** Compte le nombre de puces de fichiers actuellement affichées dans le compositeur. */
  countAttachmentChips(container) {
    if (!container) return 0;
    const sel = [
      "[data-file-name]", '[data-testid*="file"]', '[data-testid*="attachment"]',
      ".ds-file-card", '[class*="file-card"]', '[class*="attachment-card"]',
      'button[aria-label*="supprimer" i]', 'button[aria-label*="retirer" i]',
      'button[aria-label*="remove" i]', 'button[aria-label*="delete" i]'
    ].join(", ");
    return this.injector.queryDeepAll(sel, container).filter(
      (n) => !String(n.className || "").includes("gmc-") && n.tagName !== "INPUT"
    ).length;
  }
  /** Vérifie que le chargement de la pièce jointe est terminé et visible dans l'interface. */
  isAttachmentReady(inputEl, filename) {
    if (!filename) return true;
    const container = this.findComposerContainer(inputEl);
    if (container.querySelector('[role="progressbar"], [aria-busy="true"], .loading, .spinner, .ds-loading')) return false;
    const stem = filename.replace(/\.[^.]+$/, "").toLowerCase();
    const lowerName = filename.toLowerCase();
    const nodes = this.injector.queryDeepAll("*", container);
    const hasMetaMatch = nodes.some((n) => {
      if (String(n.className || "").includes("gmc-")) return false;
      const blob = `${n.getAttribute?.("data-file-name") || ""} ${n.getAttribute?.("aria-label") || ""} ${n.getAttribute?.("title") || ""} ${n.textContent || ""}`.toLowerCase();
      return blob.includes(lowerName) || (stem.length >= 4 && blob.includes(stem));
    });
    if (hasMetaMatch) return true;
    return this.countAttachmentChips(container) > this.baselineAttachmentCount;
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

  /** Effectue le dépôt physique d'un fichier texte dans le compositeur. */
  attachFileDirect(filename, textContent) {
    const file = new File([textContent], filename, { type: "text/plain;charset=utf-8" });
    const dt = new DataTransfer();
    dt.items.add(file);
    const inputEl = this.injector.findChatInputElement();
    const composerEl = this.findComposerContainer(inputEl);
    this.pendingAttachmentName = filename || "";
    this.baselineAttachmentCount = this.countAttachmentChips(composerEl);
    const compatibleInput = this.selectCompatibleFileInput(this.injector.queryDeepAll('input[type="file"]'));
    let inputAttached = false;
    if (compatibleInput) {
      try { compatibleInput.files = dt.files; compatibleInput.dispatchEvent(new Event("change", { bubbles: true })); inputAttached = true; } catch (_err) {}
    }
    if (!inputAttached) {
      let dropHandled = false;
      for (const target of [inputEl, inputEl?.parentElement, composerEl, document.body].filter(Boolean)) {
        for (const evtName of ["dragenter", "dragover", "drop"]) {
          const evt = new DragEvent(evtName, { bubbles: true, cancelable: true, dataTransfer: dt });
          if (evtName === "drop" && !target.dispatchEvent(evt)) dropHandled = true;
        }
        if (dropHandled) break;
      }
      if (!dropHandled && inputEl && typeof ClipboardEvent === "function") {
        try { inputEl.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt })); } catch (_err) {}
      }
    }
    return true;
  }

  /** Attache un fichier texte ou le met en attente si l'utilisateur est en cours de saisie. */
  dropFile(filename, textContent, autoSubmit = true) {
    const inputEl = this.injector.findChatInputElement();
    if (this.injector.promptQueue?.isUserBusyTyping(inputEl)) {
      if (autoSubmit) {
        this.injector.promptQueue.enqueue({
          promptText: `Fichier joint (\x60${filename}\x60) :`,
          autoSubmit: { minDelayMs: 1000, maxWaitMs: 5000, waitForFile: filename },
          attachment: { filename, textContent }
        });
      } else {
        this.stagedAttachment = { filename, textContent };
      }
      return true;
    }
    this.stagedAttachment = null;
    this.attachFileDirect(filename, textContent);
    if (autoSubmit) {
      if (!this.injector.getInputText(inputEl)) this.injector.insertPromptImmediate(`Fichier joint (\x60${filename}\x60) :`, false);
      this.injector.waitAndSubmit(inputEl, 1000, 5000, filename);
    }
    return true;
  }
}
window.GmcChatFileAttacher = ChatFileAttacher;

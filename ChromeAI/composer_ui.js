// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Positionnement des boutons rapides (à gauche près du +), de la pastille tokens
 * (à droite près du micro), suivi des pièces jointes manuelles et teinte progressive.
 */
class ComposerQuickButtonsManager {
  /** Initialise la liste d'excuses, le groupe de boutons rapides et la pastille tokens. */
  constructor(chatInjector, bottomRow, exportBtn, tokenBudget = null) {
    this.chat = chatInjector;
    this.bottomRow = bottomRow;
    this.exportBtn = exportBtn;
    this.budget = tokenBudget;
    this.tintedComposerEl = null;
    this.manualFileListenerBound = false;
    this.EXCUSES = [
      "Ça marchait pourtant sur ma branche avant le rebase quantique.",
      "Ce n'est pas un bug, c'est une fonctionnalité non documentée en phase bêta.",
      "Le cache du presse-papiers a décidé de prendre sa pause café.",
      "Les rayons cosmiques ont dû inverser un bit dans le service worker.",
      "C'est un comportement nominal sous un alignement défavorable de Saturne.",
      "Chez moi ça compile, le problème vient sûrement de la gravité locale.",
      "J'avais prévu de corriger ça juste après la conquête du monde."
    ];
    this.groupEl = document.createElement("div");
    this.groupEl.className = "gmc-composer-quick-group";
    this.tokenPillEl = document.createElement("button");
    this.tokenPillEl.type = "button";
    this.tokenPillEl.className = "gmc-budget-pill";
    this.tokenPillEl.textContent = "📊 0 / 1M tok";
    this.tokenPillEl.addEventListener?.("click", () => {
      if (this.budget) { this.budget.reset(); this.syncTokenPillDisplay(); }
    });
  }

  /** Tire aléatoirement une excuse humoristique de développeur. */
  pickExcuse() { return this.EXCUSES.at(Math.floor(Math.random() * this.EXCUSES.length)); }

  /** Met à jour le texte, la couleur et l'infobulle de tokenPillEl depuis this.budget. */
  syncTokenPillDisplay(explicitLevel = null) {
    const info = this.budget ? this.budget.formatBadgeState() : { level: "pass", label: "📊 0 / 1M tok", title: "" };
    const lvl = explicitLevel || info.level || "pass";
    this.tokenPillEl.textContent = info.label;
    if (info.title) this.tokenPillEl.title = info.title;
    this.tokenPillEl.classList?.remove("state-pass", "state-warn", "state-fail", "state-running");
    this.tokenPillEl.classList?.add("state-" + lvl);
    return lvl;
  }

  /** Détermine l'action prioritaire suggérée dans la barre de conversation (hors tests). */
  resolveGuidedAction({ watcherState, canCommitMsg }) {
    if (!watcherState?.running) return null;
    const rawEv = String(watcherState.lastEvent || "").trim();
    if (watcherState.hasSyntaxError || /^\[SYNTAXE\]/i.test(rawEv)) {
      return { id: "fix_syntax", label: "🚨 Corriger syntaxe", title: "Envoyer l'erreur de syntaxe à l'IA" };
    }
    if (/^\[(?:ATTENTE|BLOQU[EÉ])\]/i.test(rawEv)) return null;
    if (canCommitMsg) {
      return { id: "commit_msg", label: "💬 Générer commit", title: "Demander le message de commit à l'IA" };
    }
    return null;
  }

  /** Indique si la conversation AI est démarrée ou si le compositeur est en bas de page. */
  hasStartedConversation() {
    if (document.querySelector("[data-scope-id='turn'], [data-aim-turn], [data-turn-id], message-content, model-response, user-query, .conversation-container, .ds-message, .ds-markdown")) return true;
    const inputEl = this.chat.findChatInputElement();
    return Boolean(inputEl && this.isBottomComposer(inputEl));
  }
  /** Insère le groupe de boutons rapides dans la barre flottante en repli. */
  attachToFloatingBar() {
    this.groupEl.classList.remove("gmc-composer-below");
    if (this.groupEl.parentElement !== this.bottomRow || this.groupEl.nextSibling !== this.exportBtn) {
      this.bottomRow.insertBefore(this.groupEl, this.exportBtn);
    }
  }

  /** Vérifie que le champ de saisie appartient bien au compositeur inférieur du chat. */
  isBottomComposer(inputEl) {
    if (!inputEl || inputEl.closest('form[action="/search"], [role="search"]')) return false;
    if (typeof inputEl.getBoundingClientRect !== "function") return true;
    const rect = inputEl.getBoundingClientRect();
    const viewH = window.innerHeight || 0;
    if (rect.height === 0 && document.hidden) return true;
    return rect.height > 0 && (viewH === 0 || rect.top >= viewH * 0.45);
  }

  /** Localise le bouton d'ajout/trombone du compositeur (Google AI ou DeepSeek). */
  findComposerAttachButton(box, inputEl) {
    const candidates = Array.from(box.querySelectorAll("button, [role='button']")).filter(
      (btn) => !btn.closest(".gmc-composer-quick-group") && !String(btn.className || "").includes("gmc-")
    );
    const labeled = candidates.find((btn) => {
      const meta = `${btn.getAttribute("aria-label") || ""} ${btn.getAttribute("title") || ""} ${btn.textContent || ""}`.toLowerCase();
      return meta.includes("ajouter") || meta.includes("importer") || meta.includes("plus") || meta.includes("upload") || meta.includes("attach") || meta.includes("fichier") || btn.textContent.trim() === "+";
    });
    if (labeled) return labeled;
    if (box.querySelector?.('input[type="file"]') || String(inputEl?.id || "") === "chat-input") {
      const iconBtns = candidates.filter((b) => b.querySelector?.("svg"));
      if (iconBtns.length >= 2) return iconBtns.at(-2);
    }
    return null;
  }

  /** Localise le bouton micro natif dans le conteneur du compositeur. */
  findComposerMicButton(box) {
    const candidates = Array.from(box.querySelectorAll?.("button, [role='button']") || []).filter(
      (b) => !String(b.className || "").includes("gmc-") && !b.closest?.(".gmc-composer-quick-group")
    );
    return candidates.find((btn) => {
      const meta = `${btn.getAttribute?.("aria-label") || ""} ${btn.getAttribute?.("title") || ""} ${btn.textContent || ""}`.toLowerCase();
      return /\b(?:micro|microphone|dict[eé]e|voice|vocal|speech|audio)\b/.test(meta);
    }) || null;
  }

  /** Compte les fichiers joints manuellement via input[type=file] ou puces du compositeur. */
  trackManualAttachments(composerBox) {
    if (!this.budget || typeof document === "undefined") return;
    if (!this.manualFileListenerBound && typeof document.addEventListener === "function") {
      this.manualFileListenerBound = true;
      document.addEventListener("change", (ev) => {
        const inp = ev?.target;
        if (!inp || inp.tagName !== "INPUT" || inp.type !== "file" || !inp.files?.length) return;
        for (const f of Array.from(inp.files)) {
          if (f?.name && f.name === this.chat?.pendingAttachmentName) continue;
          this.budget.recordManualAttachment?.(`input:${f?.name || "file"}:${f?.size || 0}`, Number(f?.size || 0));
        }
        this.syncTokenPillDisplay();
      }, true);
    }
    const chipSel = "[data-file-name], [data-testid*='file'], [data-testid*='attachment'], .ds-file-card, [class*='file-card'], [class*='attachment-card']";
    for (const chip of Array.from(composerBox?.querySelectorAll?.(chipSel) || [])) {
      if (String(chip.className || "").includes("gmc-") || chip.tagName === "INPUT") continue;
      const lbl = String(chip.getAttribute?.("data-file-name") || chip.textContent || "").trim();
      if (lbl && !(this.chat?.pendingAttachmentName && lbl.includes(this.chat.pendingAttachmentName))) {
        this.budget.recordManualAttachment?.(`dom:${lbl}`, 0);
      }
    }
  }
  /** Applique la teinte progressive (vert/orange/rouge) directement sur la boîte du compositeur. */
  applyComposerTint(composerBox, level = "pass") {
    if (this.tintedComposerEl && this.tintedComposerEl !== composerBox) {
      this.tintedComposerEl.classList?.remove("gmc-composer-tinted", "gmc-composer-budget-green", "gmc-composer-budget-orange", "gmc-composer-budget-red");
      this.tintedComposerEl = null;
    }
    if (!composerBox || !composerBox.classList) return;
    composerBox.classList.add("gmc-composer-tinted");
    composerBox.classList.remove("gmc-composer-budget-green", "gmc-composer-budget-orange", "gmc-composer-budget-red");
    const cls = level === "fail" ? "gmc-composer-budget-red" : (level === "warn" ? "gmc-composer-budget-orange" : "gmc-composer-budget-green");
    composerBox.classList.add(cls);
    this.tintedComposerEl = composerBox;
  }

  /** Positionne la pastille budget à droite juste avant le micro dans composerBox. */
  mountBudgetPillNearMic(composerBox, pillEl) {
    if (!composerBox || !pillEl) return;
    if (pillEl.style) pillEl.style.display = "inline-flex";
    const micBtn = this.findComposerMicButton(composerBox);
    const allBtns = Array.from(composerBox.querySelectorAll?.("button, [role='button']") || []).filter(
      (b) => !String(b.className || "").includes("gmc-") && !b.closest?.(".gmc-composer-quick-group")
    );
    const rightTarget = micBtn || (allBtns.length >= 2 ? allBtns.at(-1) : null);
    if (rightTarget?.parentElement) {
      let anchor = rightTarget;
      while (anchor.parentElement && anchor.parentElement !== composerBox && anchor.parentElement.children.length <= 1) anchor = anchor.parentElement;
      if (anchor.parentElement && (pillEl.parentElement !== anchor.parentElement || pillEl.nextSibling !== anchor)) {
        anchor.parentElement.insertBefore(pillEl, anchor);
      }
    }
  }

  /** Insère le groupe de boutons rapides à côté du bouton + dans la barre du compositeur. */
  insertQuickGroupNearPlus(box, plusBtn, inputEl) {
    let anchor = plusBtn;
    while (anchor.parentElement && anchor.parentElement !== box && !anchor.parentElement.contains(inputEl)) {
      const parent = anchor.parentElement;
      const isControlShell = anchor.tagName === "BUTTON" || anchor.getAttribute?.("role") === "button" || parent.children.length <= 2;
      if (!isControlShell) break;
      anchor = parent;
    }
    const rowContainer = anchor.parentElement, siblingInputBox = anchor.nextElementSibling;
    if (siblingInputBox && siblingInputBox.contains(inputEl) && box.parentElement) {
      if (this.groupEl.parentElement !== box.parentElement || box.nextSibling !== this.groupEl) {
        this.groupEl.classList.add("gmc-composer-below");
        box.parentElement.insertBefore(this.groupEl, box.nextSibling);
      }
      return;
    }
    if (rowContainer && (this.groupEl.parentElement !== rowContainer || anchor.nextSibling !== this.groupEl)) {
      this.groupEl.classList.remove("gmc-composer-below");
      rowContainer.insertBefore(this.groupEl, anchor.nextSibling);
    }
  }

  /** Localise le conteneur global du compositeur englobant +, la saisie et le micro à droite. */
  findFullComposerBox(inputEl) {
    let box = inputEl.parentElement;
    let firstWithPlus = null;
    for (let depth = 0; depth < 8 && box; depth++) {
      const tag = String(box.tagName || "").toUpperCase();
      if (["BODY", "HTML", "MAIN", "ARTICLE"].includes(tag)) break;
      if (box.querySelector?.("[data-scope-id='turn'], [data-aim-turn], [data-turn-id], .ds-message, .ds-markdown")) break;
      const plusBtn = this.findComposerAttachButton(box, inputEl);
      if (plusBtn && box.contains(plusBtn)) {
        if (!firstWithPlus) firstWithPlus = { box, plusBtn };
        const nativeBtns = Array.from(box.querySelectorAll?.("button, [role='button']") || []).filter(
          (b) => !String(b.className || "").includes("gmc-") && !b.closest?.(".gmc-composer-quick-group")
        );
        if (nativeBtns.length >= 2) return { box, plusBtn };
      }
      box = box.parentElement;
    }
    return firstWithPlus;
  }

  /** Monte les boutons rapides près du +, teinte composerBox et place la pastille près du micro. */
  mount(externalPill = null, explicitLevel = null) {
    document.querySelectorAll(".gmc-composer-quick-group").forEach((el) => { if (el !== this.groupEl) el.remove?.(); });
    const pillEl = externalPill || this.tokenPillEl;
    if (!this.hasStartedConversation()) { this.groupEl.remove?.(); pillEl?.remove?.(); return; }
    this.groupEl.style.display = "inline-flex";
    const inputEl = this.chat.findChatInputElement();
    if (!this.isBottomComposer(inputEl)) { this.attachToFloatingBar(); return; }
    const found = this.findFullComposerBox(inputEl);
    if (found?.plusBtn?.parentElement && found.box.contains(found.plusBtn)) {
      this.trackManualAttachments(found.box);
      const lvl = this.syncTokenPillDisplay(explicitLevel);
      if (externalPill && externalPill !== this.tokenPillEl) { externalPill.textContent = this.tokenPillEl.textContent; externalPill.title = this.tokenPillEl.title; }
      this.applyComposerTint(found.box, lvl);
      this.mountBudgetPillNearMic(found.box, pillEl);
      this.insertQuickGroupNearPlus(found.box, found.plusBtn, inputEl);
      return;
    }
    this.attachToFloatingBar();
  }
}
window.GmcComposerQuickButtonsManager = ComposerQuickButtonsManager;

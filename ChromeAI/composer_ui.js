// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Positionnement des boutons rapides, de la pastille tokens,
 * suivi des pièces jointes et teinte du compositeur.
 */
class ComposerQuickButtonsManager {
  /** Initialise la liste d'excuses, le groupe rapide et la pastille. */
  constructor(chatInjector, bottomRow, exportBtn, tokenBudget = null) {
    this.chat = chatInjector;
    this.bottomRow = bottomRow;
    this.exportBtn = exportBtn;
    this.budget = tokenBudget;
    this.tintedComposerEl = null;
    this.manualFileListenerBound = false;
    this.EXCUSES = [
      "Ça marchait pourtant sur ma branche avant le rebase quantique.",
      "Ce n'est pas un bug, c'est une fonctionnalité non documentée.",
      "Le cache du presse-papiers a décidé de prendre sa pause café.",
      "Les rayons cosmiques ont dû inverser un bit dans le worker.",
      "C'est un comportement nominal sous alignement de Saturne.",
      "Chez moi ça compile, le problème vient de la gravité locale."
    ];
    this.groupEl = document.createElement("div");
    this.groupEl.className = "gmc-composer-quick-group";
    this.tokenPillEl = document.createElement("button");
    this.tokenPillEl.type = "button";
    this.tokenPillEl.className = "gmc-budget-pill";
    this.tokenPillEl.textContent = "📊 0 / 1M tok";
    this.tokenPillEl.addEventListener?.("click", () => {
      if (this.budget) {
        this.budget.reset();
        this.syncTokenPillDisplay();
      }
    });
  }

  /** Tire aléatoirement une excuse humoristique de développeur. */
  pickExcuse() {
    const idx = Math.floor(Math.random() * this.EXCUSES.length);
    return this.EXCUSES.at(idx);
  }

  /** Met à jour le texte, la couleur et l'infobulle de tokenPillEl. */
  syncTokenPillDisplay(explicitLevel = null) {
    const fallback = { level: "pass", label: "📊 0 / 1M tok", title: "" };
    const info = this.budget ? this.budget.formatBadgeState() : fallback;
    const lvl = explicitLevel || info.level || "pass";
    this.tokenPillEl.textContent = info.label;
    if (info.title) this.tokenPillEl.title = info.title;
    this.tokenPillEl.classList?.remove(
      "state-pass",
      "state-warn",
      "state-fail",
      "state-running"
    );
    this.tokenPillEl.classList?.add("state-" + lvl);
    return lvl;
  }

  /** Détermine l'action prioritaire suggérée dans la barre. */
  resolveGuidedAction({ watcherState }) {
    if (!watcherState?.running) return null;
    const rawEv = String(watcherState.lastEvent || "").trim();
    if (watcherState.hasSyntaxError || /^\[SYNTAXE\]/i.test(rawEv)) {
      return {
        id: "fix_syntax",
        label: "🚨 Corriger syntaxe",
        title: "Envoyer l'erreur de syntaxe à l'IA"
      };
    }
    return null;
  }

  /** Indique si la conversation AI est démarrée. */
  hasStartedConversation() {
    const turnSel = [
      "[data-scope-id='turn']",
      "[data-aim-turn]",
      "[data-turn-id]",
      "message-content",
      "model-response",
      "user-query",
      ".conversation-container",
      ".ds-message",
      ".ds-markdown"
    ].join(", ");
    if (document.querySelector(turnSel)) return true;
    const inputEl = this.chat.findChatInputElement();
    return Boolean(inputEl && this.isBottomComposer(inputEl));
  }

  /** Insère le groupe de boutons rapides dans la barre flottante. */
  attachToFloatingBar() {
    this.groupEl.classList.remove("gmc-composer-below");
    const wrongParent = this.groupEl.parentElement !== this.bottomRow;
    const wrongPos = this.groupEl.nextSibling !== this.exportBtn;
    if (wrongParent || wrongPos) {
      this.bottomRow.insertBefore(this.groupEl, this.exportBtn);
    }
  }

  /** Vérifie que le champ appartient au compositeur inférieur. */
  isBottomComposer(inputEl) {
    if (!inputEl || inputEl.closest('form[action="/search"], [role="search"]')) {
      return false;
    }
    if (typeof inputEl.getBoundingClientRect !== "function") return true;
    const rect = inputEl.getBoundingClientRect();
    const viewH = window.innerHeight || 0;
    if (rect.height === 0 && document.hidden) return true;
    return rect.height > 0 && (viewH === 0 || rect.top >= viewH * 0.45);
  }
  /** Retourne les boutons natifs du compositeur. */
  getNativeComposerButtons(box) {
    const btns = Array.from(
      box?.querySelectorAll?.("button, [role='button']") || []
    );
    return btns.filter(
      (btn) => btn !== this.tokenPillEl
        && !btn.closest?.(".gmc-composer-quick-group")
        && !String(btn.className || "").includes("gmc-")
    );
  }

  /** Localise le bouton d'ajout/trombone du compositeur. */
  findComposerAttachButton(box, inputEl) {
    const candidates = this.getNativeComposerButtons(box);
    const plusKw = [
      "ajouter", "importer", "plus", "upload", "attach", "fichier"
    ];
    const labeled = candidates.find((btn) => {
      const meta = [
        btn.getAttribute?.("aria-label") || "",
        btn.getAttribute?.("title") || "",
        btn.textContent || ""
      ].join(" ").toLowerCase();
      return plusKw.some((k) => meta.includes(k))
        || String(btn.textContent || "").trim() === "+";
    });
    if (labeled) return labeled;
    const hasFile = box.querySelector?.('input[type="file"]')
      || String(inputEl?.id || "") === "chat-input";
    if (hasFile) {
      const iconBtns = candidates.filter((b) => b.querySelector?.("svg"));
      if (iconBtns.length >= 2) return iconBtns.at(-2);
    }
    return null;
  }

  /** Localise le bouton micro ou envoi natif à droite du compositeur. */
  findComposerMicButton(box, excludedBtn = null) {
    const candidates = this.getNativeComposerButtons(box).filter(
      (b) => b !== excludedBtn && !b.contains?.(excludedBtn)
    );
    const micRe = /\b(?:micro|microphone|dict[eé]e|voice|vocal|speech|audio)\b/;
    const mic = candidates.find((btn) => {
      const meta = [
        btn.getAttribute?.("aria-label") || "",
        btn.getAttribute?.("title") || "",
        btn.textContent || ""
      ].join(" ").toLowerCase();
      return micRe.test(meta);
    });
    if (mic) return mic;
    const sendRe = /\b(?:envoyer|send|submit|ask|poser)\b/;
    const send = candidates.find((btn) => {
      const meta = [
        btn.getAttribute?.("aria-label") || "",
        btn.getAttribute?.("title") || "",
        btn.textContent || ""
      ].join(" ").toLowerCase();
      return sendRe.test(meta);
    });
    return send || null;
  }

  /** Compte les fichiers joints manuellement dans le compositeur. */
  trackManualAttachments() {
    const noDoc = !this.budget
      || typeof document === "undefined"
      || this.manualFileListenerBound
      || typeof document.addEventListener !== "function";
    if (noDoc) return;
    this.manualFileListenerBound = true;
    document.addEventListener("change", (ev) => {
      const inp = ev?.target;
      const isFile = inp
        && inp.tagName === "INPUT"
        && inp.type === "file"
        && inp.files?.length;
      if (!isFile) return;
      for (const f of Array.from(inp.files)) {
        if (f?.name && f.name === this.chat?.pendingAttachmentName) continue;
        const key = `input:${f?.name || "file"}:${f?.size || 0}`;
        this.budget.recordManualAttachment?.(key, Number(f?.size || 0));
      }
      this.syncTokenPillDisplay();
    }, true);
  }

  /** Applique la teinte progressive sur le conteneur du compositeur. */
  applyComposerTint(composerBox, level = "pass") {
    const tintCls = [
      "gmc-composer-tinted",
      "gmc-composer-budget-green",
      "gmc-composer-budget-orange",
      "gmc-composer-budget-red"
    ];
    if (this.tintedComposerEl && this.tintedComposerEl !== composerBox) {
      this.tintedComposerEl.classList?.remove(...tintCls);
      this.tintedComposerEl = null;
    }
    if (!composerBox || !composerBox.classList) return;
    composerBox.classList.add("gmc-composer-tinted");
    composerBox.classList.remove(
      "gmc-composer-budget-green",
      "gmc-composer-budget-orange",
      "gmc-composer-budget-red"
    );
    const chosen = level === "fail"
      ? "gmc-composer-budget-red"
      : (level === "warn"
        ? "gmc-composer-budget-orange"
        : "gmc-composer-budget-green");
    composerBox.classList.add(chosen);
    this.tintedComposerEl = composerBox;
  }

  /** Positionne la pastille budget à droite près du micro. */
  mountBudgetPillNearMic(composerBox, pillEl, plusBtn = null) {
    if (!composerBox || !pillEl) return;
    if (pillEl.style) pillEl.style.display = "inline-flex";
    pillEl.classList?.remove("gmc-budget-inline-right");
    const rightBtn = this.findComposerMicButton(composerBox, plusBtn);
    const otherBtns = this.getNativeComposerButtons(composerBox).filter(
      (b) => b !== plusBtn && !b.contains?.(plusBtn) && b !== pillEl
    );
    const rightTarget = rightBtn
      || (otherBtns.length >= 1 ? otherBtns.at(-1) : null);
    if (rightTarget?.parentElement) {
      let anchor = rightTarget;
      while (
        anchor.parentElement
        && anchor.parentElement !== composerBox
        && anchor.parentElement.children.length <= 1
      ) {
        anchor = anchor.parentElement;
      }
      const needsInsert = anchor.parentElement
        && (pillEl.parentElement !== anchor.parentElement
          || pillEl.nextSibling !== anchor);
      if (needsInsert) {
        anchor.parentElement.insertBefore(pillEl, anchor);
      }
      return;
    }
    pillEl.classList?.add("gmc-budget-inline-right");
    if (pillEl.parentElement !== this.groupEl) {
      this.groupEl.appendChild(pillEl);
    }
  }

  /** Insère le groupe de boutons rapides à côté du + ou dessous. */
  insertQuickGroupNearPlus(box, plusBtn, inputEl) {
    let anchor = plusBtn;
    while (
      anchor.parentElement
      && anchor.parentElement !== box
      && !anchor.parentElement.contains(inputEl)
    ) {
      const parent = anchor.parentElement;
      const isBtn = anchor.tagName === "BUTTON"
        || anchor.getAttribute?.("role") === "button";
      if (!(isBtn || parent.children.length <= 2)) break;
      anchor = parent;
    }
    const row = anchor.parentElement;
    if (anchor.nextElementSibling?.contains?.(inputEl) && box.parentElement) {
      const needBelow = this.groupEl.parentElement !== box.parentElement
        || box.nextSibling !== this.groupEl;
      if (needBelow) {
        this.groupEl.classList.add("gmc-composer-below");
        box.parentElement.insertBefore(this.groupEl, box.nextSibling);
      }
      return;
    }
    const needInline = row
      && (this.groupEl.parentElement !== row
        || anchor.nextSibling !== this.groupEl);
    if (needInline) {
      this.groupEl.classList.remove("gmc-composer-below");
      row.insertBefore(this.groupEl, anchor.nextSibling);
    }
  }

  /** Localise le conteneur global du compositeur. */
  findFullComposerBox(inputEl) {
    let box = inputEl.parentElement;
    let firstWithPlus = null;
    const stopTags = ["BODY", "HTML", "MAIN", "ARTICLE"];
    const turnSel = [
      "[data-scope-id='turn']",
      "[data-aim-turn]",
      "[data-turn-id]",
      ".ds-message",
      ".ds-markdown"
    ].join(", ");
    for (let depth = 0; depth < 9 && box; depth++) {
      if (stopTags.includes(String(box.tagName || "").toUpperCase())) break;
      if (box.querySelector?.(turnSel)) break;
      const plusBtn = this.findComposerAttachButton(box, inputEl);
      if (plusBtn && box.contains(plusBtn) && box.contains(inputEl)) {
        if (!firstWithPlus) firstWithPlus = { box, plusBtn };
        const hasRight = this.findComposerMicButton(box, plusBtn)
          || this.getNativeComposerButtons(box).filter(
            (b) => b !== plusBtn && !b.contains?.(plusBtn)
          ).length >= 1;
        if (hasRight) return { box, plusBtn };
      }
      box = box.parentElement;
    }
    return firstWithPlus;
  }

  /** Monte les boutons rapides, teinte le compositeur et place la pastille. */
  mount(externalPill = null, explicitLevel = null) {
    document.querySelectorAll(".gmc-composer-quick-group").forEach((el) => {
      if (el !== this.groupEl) el.remove?.();
    });
    const pillEl = externalPill || this.tokenPillEl;
    if (!this.hasStartedConversation()) {
      this.groupEl.remove?.();
      pillEl?.remove?.();
      return;
    }
    this.groupEl.style.display = "inline-flex";
    const inputEl = this.chat.findChatInputElement();
    if (!this.isBottomComposer(inputEl)) {
      this.attachToFloatingBar();
      return;
    }
    const found = this.findFullComposerBox(inputEl);
    if (found?.plusBtn?.parentElement && found.box.contains(found.plusBtn)) {
      this.trackManualAttachments();
      const lvl = this.syncTokenPillDisplay(explicitLevel);
      if (externalPill && externalPill !== this.tokenPillEl) {
        externalPill.textContent = this.tokenPillEl.textContent;
        externalPill.title = this.tokenPillEl.title;
      }
      this.applyComposerTint(found.box, lvl);
      this.mountBudgetPillNearMic(found.box, pillEl, found.plusBtn);
      this.insertQuickGroupNearPlus(found.box, found.plusBtn, inputEl);
      return;
    }
    this.attachToFloatingBar();
  }
}
window.GmcComposerQuickButtonsManager = ComposerQuickButtonsManager;

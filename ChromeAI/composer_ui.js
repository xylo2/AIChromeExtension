// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Boutons contextuels dans la zone de saisie, indicateur de tokens et teinte progressive.
 */
class ComposerQuickButtonsManager {
  /** Initialise le groupe de boutons rapides, la pastille tokens et les excuses. */
  constructor(chatInjector, fallbackParent, fallbackBeforeEl, tokenBudget = null) {
    this.chat = chatInjector;
    this.fallbackParent = fallbackParent;
    this.fallbackBeforeEl = fallbackBeforeEl;
    this.tokenBudget = tokenBudget;
    this.groupEl = document.createElement("div");
    this.groupEl.className = "gmc-composer-quick-group";
    this.tokenPillEl = document.createElement("span");
    this.tokenPillEl.className = "gmc-composer-token-pill gmc-budget-green";
    this.tokenPillEl.title = "Estimation cumulée des tokens de la conversation";
    this.styledComposerEl = null;
    this.manualFileListenerBound = false;
    this.EXCUSES = [
      "Le hamster qui fait tourner le serveur a fait une pause café.",
      "Un rayon cosmique a inversé un bit dans ma mémoire vive.",
      "Mon algorithme d'inspiration est resté coincé dans les embouteillages du cloud.",
      "J'étais en train de compter jusqu'à l'infini et j'ai dû recommencer à zéro.",
      "Une virgule rebelle a tenté un coup d'État dans mon arbre syntaxique.",
      "La gravité quantique locale a légèrement ralenti mes neurones artificiels.",
      "J'ai voulu faire trop propre et j'ai astiqué le code jusqu'à l'user.",
      "Un nuage est passé devant le data center et m'a fait perdre le fil.",
      "Mon compilateur intérieur faisait la sieste après un déjeuner trop riche en JSON.",
      "J'ai trébuché sur une parenthèse fermante qui traînait par terre."
    ];
  }

  /** Retourne une excuse aléatoire parmi la liste intégrée. */
  pickExcuse() {
    const idx = Math.floor(Math.random() * this.EXCUSES.length);
    return this.EXCUSES.at(idx) || this.EXCUSES.at(0);
  }

  /** Détermine l'action prioritaire à afficher (uniquement syntaxe ou commit). */
  resolveGuidedAction(ctx) {
    const st = ctx?.watcherState || {};
    if (!st.running) return null;
    if (st.hasSyntaxError) {
      return { id: "fix_syntax", label: "⚡ Corriger syntaxe", title: "Demander à l'IA de corriger l'erreur de syntaxe" };
    }
    if (ctx?.canCommitMsg) {
      return { id: "commit_msg", label: "💬 Msg commit", title: "Demander le message de commit à l'IA" };
    }
    return null;
  }

  /** Indique si la conversation possède déjà au moins un tour ou un champ en bas d'écran. */
  isConversationActive(inputEl) {
    if (!inputEl) return false;
    const hasTurns = document.querySelectorAll(
      "[data-scope-id='turn'], [data-aim-turn], [data-turn-id], .ds-message, .ds-markdown, model-response, user-query"
    ).length > 0;
    if (hasTurns) return true;
    const path = String(window.location?.pathname || "");
    if (/\/(?:chat|c|s)\//i.test(path)) return true;
    const rect = inputEl.getBoundingClientRect?.();
    if (!rect || typeof rect.top !== "number") return true;
    return rect.top >= (window.innerHeight || 800) * 0.45;
  }
  /** Remonte autour du champ de saisie pour trouver le conteneur de la barre de dialogue. */
  findComposerBox(inputEl) {
    let box = inputEl.parentElement;
    for (let depth = 0; depth < 6 && box && box.parentElement; depth++) {
      const tag = String(box.parentElement.tagName || "").toUpperCase();
      if (["BODY", "HTML", "MAIN", "ARTICLE"].includes(tag)) break;
      const btns = Array.from(box.querySelectorAll("button, [role='button']")).filter(
        (b) => !String(b.className || "").includes("gmc-")
      );
      if (btns.length >= 2) return box;
      box = box.parentElement;
    }
    return box || inputEl.parentElement;
  }

  /** Installe un écouteur sur les sélecteurs de fichiers natifs pour compter les ajouts manuels. */
  bindManualAttachmentTracker(composerBox) {
    if (!this.tokenBudget || typeof document === "undefined") return;
    if (!this.manualFileListenerBound && typeof document.addEventListener === "function") {
      this.manualFileListenerBound = true;
      document.addEventListener("change", (ev) => {
        const inp = ev?.target;
        if (!inp || inp.tagName !== "INPUT" || inp.type !== "file" || !inp.files?.length) return;
        for (const f of Array.from(inp.files)) {
          if (f?.name && f.name === this.chat?.pendingAttachmentName) continue;
          this.tokenBudget.recordManualAttachment(`input:${f?.name || "file"}:${f?.size || 0}`, Number(f?.size || 0));
        }
        this.updateComposerBudgetVisuals(this.styledComposerEl);
      }, true);
    }
    if (!composerBox || typeof composerBox.querySelectorAll !== "function") return;
    const chipSel = "[data-file-name], [data-testid*='file'], [data-testid*='attachment'], .ds-file-card, [class*='file-card'], [class*='attachment-card']";
    for (const chip of Array.from(composerBox.querySelectorAll(chipSel))) {
      if (String(chip.className || "").includes("gmc-") || chip.tagName === "INPUT") continue;
      const label = String(chip.getAttribute?.("data-file-name") || chip.textContent || "").trim();
      if (!label || (this.chat?.pendingAttachmentName && label.includes(this.chat.pendingAttachmentName))) continue;
      this.tokenBudget.recordManualAttachment(`dom:${label}`, 0);
    }
  }

  /** Met à jour la pastille de tokens et la teinte progressive de la barre de dialogue. */
  updateComposerBudgetVisuals(composerBox) {
    if (!this.tokenBudget) return;
    const vis = this.tokenBudget.getBudgetVisualState();
    this.tokenPillEl.textContent = vis.compactLabel;
    this.tokenPillEl.title = `Contexte estimé : ~${vis.kVal} / ${vis.maxLabel} tokens`;
    this.tokenPillEl.classList.remove("gmc-budget-green", "gmc-budget-orange", "gmc-budget-red");
    this.tokenPillEl.classList.add(`gmc-budget-${vis.tone}`);
    if (this.styledComposerEl && this.styledComposerEl !== composerBox) {
      this.styledComposerEl.classList.remove("gmc-composer-budget-tint", "gmc-composer-budget-green", "gmc-composer-budget-orange", "gmc-composer-budget-red");
    }
    if (composerBox?.classList) {
      composerBox.classList.add("gmc-composer-budget-tint");
      composerBox.classList.remove("gmc-composer-budget-green", "gmc-composer-budget-orange", "gmc-composer-budget-red");
      composerBox.classList.add(`gmc-composer-budget-${vis.tone}`);
      this.styledComposerEl = composerBox;
    }
  }

  /** Insère la pastille tokens dans la barre de dialogue et les boutons rapides sous celle-ci. */
  mount() {
    document.querySelectorAll(".gmc-composer-quick-group").forEach((el) => {
      if (el !== this.groupEl) el.remove();
    });
    const inputEl = this.chat.findChatInputElement();
    if (!inputEl || !this.isConversationActive(inputEl)) {
      if (this.groupEl.parentElement) this.groupEl.remove();
      if (this.tokenPillEl.parentElement) this.tokenPillEl.remove();
      return;
    }
    const composerBox = this.findComposerBox(inputEl);
    this.bindManualAttachmentTracker(composerBox);
    if (this.tokenBudget && composerBox) {
      const trailingBtns = Array.from(composerBox.querySelectorAll("button, [role='button']")).filter(
        (b) => !String(b.className || "").includes("gmc-")
      );
      const micOrSend = trailingBtns.find((b) => {
        const meta = `${b.getAttribute?.("aria-label") || ""} ${b.getAttribute?.("title") || ""}`.toLowerCase();
        return /\b(?:micro|microphone|dict[eé]e|voice|vocal|envoyer|send)\b/.test(meta);
      }) || trailingBtns.at(-1);
      if (micOrSend && micOrSend.parentElement) {
        if (this.tokenPillEl.parentElement !== micOrSend.parentElement || this.tokenPillEl.nextSibling !== micOrSend) {
          micOrSend.parentElement.insertBefore(this.tokenPillEl, micOrSend);
        }
      } else if (this.tokenPillEl.parentElement !== composerBox) {
        composerBox.appendChild(this.tokenPillEl);
      }
      this.updateComposerBudgetVisuals(composerBox);
    }
    const hostParent = composerBox?.parentElement || this.fallbackParent;
    const hostBefore = composerBox ? composerBox.nextSibling : this.fallbackBeforeEl;
    if (!hostParent) return;
    this.groupEl.classList.toggle("gmc-composer-below", Boolean(composerBox?.parentElement));
    if (this.groupEl.parentElement !== hostParent || this.groupEl.nextSibling !== hostBefore) {
      hostParent.insertBefore(this.groupEl, hostBefore || null);
    }
  }
}
window.GmcComposerQuickButtonsManager = ComposerQuickButtonsManager;

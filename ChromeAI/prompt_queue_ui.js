// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * File d'attente interactive protégeant la saisie en cours contre
 * les insertions automatiques intempestives.
 */
class PromptQueueHelper {
  /** Initialise la file et installe le suivi de saisie. */
  constructor(injector) {
    this.injector = injector;
    this.queue = [];
    this.lastUserTypingAt = 0;
    this.TYPING_COOLDOWN_MS = 1800;
    this.pillEl = null;
    this.freePollTimer = null;
    this.bindTypingTracker();
  }

  /** Vérifie si un prompt attendu figure déjà dans l'historique. */
  static isPromptAlreadyInHistory(expectedPrompt, turnSelector) {
    const clean = String(expectedPrompt || "").trim();
    const canQuery = typeof document !== "undefined"
      && typeof document.querySelectorAll === "function";
    if (!clean || !canQuery) return false;
    const probe = clean.slice(0, 90);
    const all = Array.from(document.querySelectorAll(turnSelector));
    const turns = all.slice(-4);
    return turns.some((t) => String(t.textContent || "").includes(probe));
  }

  /** Construit un DataTransfer contenant un fichier texte UTF-8. */
  static buildFileDataTransfer(filename, textContent) {
    const dt = new DataTransfer();
    const file = new File([textContent], filename, {
      type: "text/plain;charset=utf-8"
    });
    dt.items.add(file);
    return dt;
  }

  /** Met en file ou en attente simple une pièce jointe. */
  stageOrEnqueueAttachment(attacher, filename, textContent, autoSubmit) {
    if (autoSubmit) {
      const bt = String.fromCharCode(96);
      this.enqueue({
        promptText: `Fichier joint (${bt}${filename}${bt}) :`,
        autoSubmit: {
          minDelayMs: 1000,
          maxWaitMs: 5000,
          waitForFile: filename
        },
        attachment: { filename, textContent }
      });
    } else {
      attacher.stagedAttachment = { filename, textContent };
    }
    return true;
  }
  /** Écoute les frappes clavier et saisies dans les champs du chat. */
  bindTypingTracker() {
    const noDoc = typeof document === "undefined"
      || typeof document.addEventListener !== "function";
    if (noDoc || document.__gmcTypingTrackerInstalled) return;
    document.__gmcTypingTrackerInstalled = true;
    const ownSel = [
      ".gmc-floating-bar", ".gmc-git-panel",
      ".gmc-todo-panel", ".gmc-prompt-queue-pill"
    ].join(", ");
    const onUserInput = (ev) => {
      if (!ev || ev.isTrusted === false) return;
      const target = ev.target;
      if (!target || target.closest?.(ownSel)) return;
      const isEditable = target.tagName === "TEXTAREA"
        || target.tagName === "INPUT"
        || target.isContentEditable
        || target.getAttribute?.("contenteditable") === "true";
      if (isEditable) this.lastUserTypingAt = Date.now();
    };
    for (const evtName of ["keydown", "input", "compositionstart"]) {
      document.addEventListener(evtName, onUserInput, true);
    }
  }

  /** Indique si l'utilisateur saisit ou vient de saisir du texte. */
  isUserBusyTyping(inputEl = null) {
    const target = inputEl || this.resolveDraftInput();
    const draft = this.injector?.getInputText?.(target) || "";
    if (draft.length > 0) return true;
    return (Date.now() - this.lastUserTypingAt) < this.TYPING_COOLDOWN_MS;
  }

  /** Ajoute un envoi automatique en file et affiche la pastille. */
  enqueue(entry) {
    if (!entry || !entry.promptText) return false;
    this.queue.push(entry);
    this.renderPill();
    this.startAutoReleasePoll();
    return true;
  }

  /** Vide la file d'attente et masque la pastille. */
  clearQueue() {
    this.queue = [];
    if (this.freePollTimer) {
      clearInterval(this.freePollTimer);
      this.freePollTimer = null;
    }
    if (this.pillEl) {
      this.pillEl.remove();
      this.pillEl = null;
    }
  }
  /** Surveille l'effacement du brouillon pour libérer la file. */
  startAutoReleasePoll() {
    if (this.freePollTimer || typeof setInterval !== "function") return;
    this.freePollTimer = setInterval(() => {
      if (this.queue.length === 0) {
        this.clearQueue();
        return;
      }
      if (!this.isUserBusyTyping()) this.flushNext(false);
    }, 500);
  }

  /** Résout le champ de saisie actif avec repli DOM direct. */
  resolveDraftInput() {
    const found = this.injector?.findChatInputElement?.();
    if (found) return found;
    if (typeof document !== "undefined" && document.querySelector) {
      return document.querySelector("#chat-input, textarea");
    }
    return null;
  }

  /** Dépile le prochain élément (envoi direct ou fusion brouillon). */
  flushNext(mergeWithDraft = false) {
    if (this.queue.length === 0) {
      this.clearQueue();
      return false;
    }
    const item = this.queue.shift();
    if (item.attachment && this.injector?.attacher) {
      this.injector.attacher.attachFileDirect(
        item.attachment.filename,
        item.attachment.textContent
      );
    }
    if (mergeWithDraft) {
      const inputEl = this.resolveDraftInput();
      const current = this.injector?.getRawInputText?.(inputEl)
        ?? String(inputEl?.value || "");
      const merged = current.trim()
        ? `${current.trim()}\n\n${item.promptText}`
        : item.promptText;
      this.injector?.focusWithoutScroll?.(inputEl);
      if (this.injector?.setRawInputText) {
        this.injector.setRawInputText(inputEl, merged);
      } else if (inputEl) {
        inputEl.value = merged;
      }
    } else {
      this.injector?.insertPromptImmediate?.(
        item.promptText,
        item.autoSubmit
      );
    }
    if (this.queue.length === 0) this.clearQueue();
    else this.renderPill();
    return true;
  }
  /** Positionne la pastille juste au-dessus du compositeur actif. */
  positionAboveComposer(pill) {
    const inputEl = this.resolveDraftInput();
    const box = inputEl && this.injector?.findComposerContainer
      ? this.injector.findComposerContainer(inputEl)
      : inputEl?.parentElement;
    const rect = box?.getBoundingClientRect?.();
    const viewH = typeof window !== "undefined"
      ? (window.innerHeight || 0)
      : 0;
    if (rect && rect.height > 0 && rect.top > 40 && viewH > 0) {
      const bVal = Math.max(70, Math.round(viewH - rect.top + 8));
      pill.style.bottom = `${bVal}px`;
      pill.style.left = `${Math.max(16, Math.round(rect.left || 24))}px`;
    } else {
      pill.style.bottom = "86px";
      pill.style.left = "24px";
    }
  }

  /** Crée un bouton d'action déclenché proprement au clic. */
  makePillBtn(label, title, cls, onClickFn) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `gmc-queue-btn ${cls}`;
    b.textContent = label;
    b.title = title;
    b.addEventListener("click", (ev) => {
      ev?.preventDefault?.();
      ev?.stopPropagation?.();
      onClickFn();
    });
    return b;
  }

  /** Affiche ou actualise la pastille sans recréer ses boutons. */
  renderPill() {
    if (this.queue.length === 0) {
      this.clearQueue();
      return;
    }
    if (typeof document !== "undefined" && document.querySelectorAll) {
      document.querySelectorAll(".gmc-prompt-queue-pill").forEach((n) => {
        if (n !== this.pillEl) n.remove();
      });
    }
    const cnt = this.queue.length;
    const plural = cnt > 1 ? "s" : "";
    const labelTxt = `📥 ${cnt} message${plural} en attente (brouillon actif)`;
    if (this.pillEl && this.pillEl.isConnected && this.pillEl.firstChild) {
      this.positionAboveComposer(this.pillEl);
      this.pillEl.firstChild.textContent = labelTxt;
      return;
    }
    if (!this.pillEl || !this.pillEl.isConnected) {
      const pill = document.createElement("div");
      pill.className = "gmc-prompt-queue-pill";
      if (typeof document !== "undefined" && document.body?.appendChild) {
        document.body.appendChild(pill);
      }
      this.pillEl = pill;
    }
    this.positionAboveComposer(this.pillEl);
    while (this.pillEl.firstChild) {
      this.pillEl.removeChild(this.pillEl.firstChild);
    }
    const lbl = document.createElement("span");
    lbl.textContent = labelTxt;
    const sendBtn = this.makePillBtn("▶️ Envoyer", "Envoyer maintenant", "gmc-queue-send", () => this.flushNext(false));
    const mergeBtn = this.makePillBtn("➕ Fusionner", "Ajouter au brouillon", "gmc-queue-merge", () => this.flushNext(true));
    const cancelBtn = this.makePillBtn("✕", "Annuler la file", "gmc-queue-cancel", () => this.clearQueue());
    this.pillEl.append(lbl, sendBtn, mergeBtn, cancelBtn);
  }
}
window.GmcPromptQueueHelper = PromptQueueHelper;

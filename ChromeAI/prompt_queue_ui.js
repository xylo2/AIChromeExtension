// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * File d'attente interactive protégeant la saisie en cours de l'utilisateur
 * contre les insertions ou soumissions automatiques intempestives.
 */
class PromptQueueHelper {
  /** Initialise la file d'attente et installe la détection de saisie utilisateur. */
  constructor(injector) {
    this.injector = injector;
    this.queue = [];
    this.lastUserTypingAt = 0;
    this.TYPING_COOLDOWN_MS = 1800;
    this.pillEl = null;
    this.freePollTimer = null;
    this.bindTypingTracker();
  }

  /** Vérifie si un prompt attendu figure déjà dans les derniers tours de l'historique. */
  static isPromptAlreadyInHistory(expectedPrompt, turnSelector) {
    const clean = String(expectedPrompt || "").trim();
    if (!clean || typeof document === "undefined" || typeof document.querySelectorAll !== "function") return false;
    const probe = clean.slice(0, 90);
    const turns = Array.from(document.querySelectorAll(turnSelector)).slice(-4);
    return turns.some((t) => String(t.textContent || "").includes(probe));
  }

  /** Construit un DataTransfer contenant un fichier texte UTF-8. */
  static buildFileDataTransfer(filename, textContent) {
    const dt = new DataTransfer();
    dt.items.add(new File([textContent], filename, { type: "text/plain;charset=utf-8" }));
    return dt;
  }

  /** Met en file d'attente ou met en attente simple une pièce jointe pendant la frappe. */
  stageOrEnqueueAttachment(attacher, filename, textContent, autoSubmit) {
    if (autoSubmit) {
      this.enqueue({
        promptText: `Fichier joint (\x60${filename}\x60) :`,
        autoSubmit: { minDelayMs: 1000, maxWaitMs: 5000, waitForFile: filename },
        attachment: { filename, textContent }
      });
    } else {
      attacher.stagedAttachment = { filename, textContent };
    }
    return true;
  }
  /** Écoute les frappes clavier et saisies réelles dans les champs du chat. */
  bindTypingTracker() {
    if (typeof document === "undefined" || document.__gmcTypingTrackerInstalled || typeof document.addEventListener !== "function") {
      return;
    }
    document.__gmcTypingTrackerInstalled = true;
    const onUserInput = (ev) => {
      if (!ev || ev.isTrusted === false) {
        return;
      }
      const target = ev.target;
      if (!target || target.closest?.(".gmc-floating-bar, .gmc-git-panel, .gmc-todo-panel, .gmc-prompt-queue-pill")) {
        return;
      }
      if (target.tagName === "TEXTAREA" || target.tagName === "INPUT" || target.isContentEditable || target.getAttribute?.("contenteditable") === "true") {
        this.lastUserTypingAt = Date.now();
      }
    };
    for (const evtName of ["keydown", "input", "compositionstart"]) {
      document.addEventListener(evtName, onUserInput, true);
    }
  }

  /** Indique si l'utilisateur a un brouillon en cours ou vient de taper au clavier. */
  isUserBusyTyping(inputEl = null) {
    const target = inputEl || this.injector?.findChatInputElement?.();
    const draft = this.injector?.getInputText?.(target) || "";
    if (draft.length > 0) {
      return true;
    }
    return (Date.now() - this.lastUserTypingAt) < this.TYPING_COOLDOWN_MS;
  }

  /** Ajoute un envoi automatique en file d'attente et affiche la pastille interactive. */
  enqueue(entry) {
    if (!entry || !entry.promptText) {
      return false;
    }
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

  /** Surveille l'effacement manuel du brouillon pour libérer automatiquement la file. */
  startAutoReleasePoll() {
    if (this.freePollTimer || typeof setInterval !== "function") {
      return;
    }
    this.freePollTimer = setInterval(() => {
      if (this.queue.length === 0) {
        this.clearQueue();
        return;
      }
      if (!this.isUserBusyTyping()) {
        this.flushNext(false);
      }
    }, 500);
  }
  /** Dépile et envoie le prochain élément de la file (seul ou fusionné au brouillon). */
  flushNext(mergeWithDraft = false) {
    if (this.queue.length === 0) {
      this.clearQueue();
      return false;
    }
    const item = this.queue.shift();
    if (item.attachment && this.injector?.attacher) {
      this.injector.attacher.attachFileDirect(item.attachment.filename, item.attachment.textContent);
    }
    if (mergeWithDraft) {
      const inputEl = this.injector?.findChatInputElement?.();
      const current = this.injector?.getRawInputText?.(inputEl) || "";
      const merged = current.trim() ? `${current.trim()}\n\n${item.promptText}` : item.promptText;
      this.injector?.setRawInputText?.(inputEl, merged);
      if (item.autoSubmit) {
        this.injector?.waitAndSubmit?.(inputEl, 600, 4500, item.attachment?.filename || "");
      }
    } else {
      this.injector?.insertPromptImmediate?.(item.promptText, item.autoSubmit);
    }
    if (this.queue.length === 0) {
      this.clearQueue();
    } else {
      this.renderPill();
    }
    return true;
  }

  /** Positionne la pastille juste au-dessus du compositeur actif. */
  positionAboveComposer(pill) {
    const inputEl = this.injector?.findChatInputElement?.();
    const box = inputEl && this.injector?.findComposerContainer ? this.injector.findComposerContainer(inputEl) : inputEl?.parentElement;
    const rect = box?.getBoundingClientRect?.();
    const viewH = typeof window !== "undefined" ? (window.innerHeight || 0) : 0;
    if (rect && rect.height > 0 && rect.top > 40 && viewH > 0) {
      pill.style.bottom = `${Math.max(70, Math.round(viewH - rect.top + 8))}px`;
      pill.style.left = `${Math.max(16, Math.round(rect.left || 24))}px`;
    } else {
      pill.style.bottom = "86px";
      pill.style.left = "24px";
    }
  }

  /** Crée un bouton d'action compact pour la pastille de file d'attente. */
  makePillBtn(label, title, cls, onClickFn) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `gmc-queue-btn ${cls}`;
    b.textContent = label;
    b.title = title;
    b.addEventListener("click", (ev) => {
      ev.stopPropagation?.();
      onClickFn();
    });
    return b;
  }

  /** Affiche ou met à jour la pastille de file d'attente au-dessus du compositeur. */
  renderPill() {
    if (this.queue.length === 0) {
      this.clearQueue();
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
    const cnt = this.queue.length;
    lbl.textContent = `📥 ${cnt} message${cnt > 1 ? "s" : ""} en attente (brouillon actif)`;
    const sendBtn = this.makePillBtn("▶️ Envoyer", "Envoyer maintenant (ignore le brouillon)", "gmc-queue-send", () => this.flushNext(false));
    const mergeBtn = this.makePillBtn("➕ Fusionner", "Ajouter à la suite de votre brouillon", "gmc-queue-merge", () => this.flushNext(true));
    const cancelBtn = this.makePillBtn("✕", "Annuler les messages en attente", "gmc-queue-cancel", () => this.clearQueue());
    this.pillEl.append(lbl, sendBtn, mergeBtn, cancelBtn);
  }
}
window.GmcPromptQueueHelper = PromptQueueHelper;

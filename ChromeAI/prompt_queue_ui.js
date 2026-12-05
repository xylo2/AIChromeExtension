// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Protection stricte de la saisie utilisateur et file d'attente interactive
 * pour les messages automatiques (sans persistance des brouillons).
 */
class PromptQueueHelper {
  /** Initialise la file d'attente mémoire et l'écouteur de frappe utilisateur. */
  constructor(injector) {
    this.injector = injector;
    this.queue = [];
    this.lastUserTypingAt = 0;
    this.TYPING_COOLDOWN_MS = 2500;
    this.pillEl = null;
    this.freePollTimer = null;
    this.bindTypingTracker();
  }

  /** Détecte toute saisie humaine dans le compositeur pour bloquer les envois auto. */
  bindTypingTracker() {
    if (typeof document === "undefined" || typeof document.addEventListener !== "function") return;
    if (document.__gmcPromptQueueTypingBound) return;
    document.__gmcPromptQueueTypingBound = true;
    const onUserInput = (ev) => {
      if (ev?.isTrusted === false) return;
      if (ev?.type === "keydown" && (ev.ctrlKey || ev.metaKey || ev.altKey)) return;
      const target = ev?.target;
      if (target?.closest?.(".gmc-floating-bar, .gmc-git-panel, .gmc-prompt-queue-pill")) return;
      this.lastUserTypingAt = Date.now();
    };
    ["keydown", "beforeinput", "input", "paste"].forEach((evt) => {
      document.addEventListener(evt, onUserInput, true);
    });
  }

  /** Indique si l'utilisateur a un brouillon actif ou vient de saisir du texte. */
  isUserBusyTyping(inputEl = null) {
    const target = inputEl || this.injector?.findChatInputElement?.();
    const draft = this.injector?.getInputText?.(target) || "";
    if (draft.length > 0) return true;
    return (Date.now() - this.lastUserTypingAt) < this.TYPING_COOLDOWN_MS;
  }

  /** Ajoute un message automatique en attente et affiche la pastille interactive. */
  enqueue(entry) {
    if (!entry || (!entry.promptText && !entry.attachment)) return false;
    this.queue.push({
      promptText: String(entry.promptText || ""),
      autoSubmit: entry.autoSubmit || true,
      attachment: entry.attachment || null,
      createdAt: Date.now()
    });
    this.renderPill();
    this.startAutoReleasePoll();
    return true;
  }

  /** Vide la file et retire la pastille du DOM. */
  clearQueue() {
    this.queue = [];
    if (this.freePollTimer) { clearInterval(this.freePollTimer); this.freePollTimer = null; }
    if (this.pillEl) { this.pillEl.remove(); this.pillEl = null; }
  }
  /** Surveille la libération du champ pour envoyer automatiquement dès qu'il est vide. */
  startAutoReleasePoll() {
    if (this.freePollTimer || typeof setInterval !== "function") return;
    this.freePollTimer = setInterval(() => {
      if (this.queue.length === 0) { this.clearQueue(); return; }
      if (!this.isUserBusyTyping()) this.flushNext(false);
    }, 600);
  }

  /** Dépile et envoie le prochain message en attente (ou le fusionne au brouillon). */
  flushNext(mergeWithDraft = false) {
    if (this.queue.length === 0) { this.clearQueue(); return false; }
    const item = this.queue.shift();
    if (this.queue.length === 0) this.clearQueue();
    else this.renderPill();
    if (item.attachment && this.injector?.attacher) {
      this.injector.attacher.attachFileDirect(item.attachment.filename, item.attachment.textContent);
    }
    if (mergeWithDraft) {
      const inputEl = this.injector?.findChatInputElement?.();
      const current = this.injector?.getRawInputText?.(inputEl) || "";
      const merged = current.trim() ? `${current.trim()}\n\n${item.promptText}` : item.promptText;
      this.injector?.setRawInputText?.(inputEl, merged);
      return true;
    }
    return Boolean(this.injector?.insertPromptImmediate?.(item.promptText, item.autoSubmit));
  }

  /** Positionne la pastille au-dessus du compositeur. */
  positionAboveComposer(pill) {
    const inputEl = this.injector?.findChatInputElement?.();
    const box = inputEl && this.injector?.findComposerContainer ? this.injector.findComposerContainer(inputEl) : inputEl?.parentElement;
    const rect = box?.getBoundingClientRect?.();
    const viewH = typeof window !== "undefined" ? (window.innerHeight || 0) : 0;
    if (rect && rect.height > 0 && rect.top > 40 && viewH > 0) {
      pill.style.bottom = Math.max(12, Math.round(viewH - rect.top + 8)) + "px";
      pill.style.left = Math.round(rect.left + (rect.width || 300) / 2) + "px";
      pill.style.transform = "translateX(-50%)";
    }
  }

  /** Crée un bouton d'action compact pour la pastille de file d'attente. */
  makePillBtn(label, title, cls, onClickFn) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = ("gmc-queue-btn " + cls).trim();
    b.textContent = label;
    b.title = title;
    b.addEventListener("click", (e) => { e?.stopPropagation?.(); onClickFn(); });
    return b;
  }

  /** Affiche ou met à jour la pastille « 📥 N message(s) en attente ». */
  renderPill() {
    if (this.queue.length === 0) { this.clearQueue(); return; }
    if (typeof document === "undefined" || !document.createElement || !document.body?.appendChild) return;
    if (!this.pillEl || !this.pillEl.isConnected) {
      const pill = document.createElement("div");
      pill.className = "gmc-prompt-queue-pill";
      document.body.appendChild(pill);
      this.pillEl = pill;
    }
    while (this.pillEl.firstChild) this.pillEl.removeChild(this.pillEl.firstChild);
    const lbl = document.createElement("span");
    lbl.className = "gmc-queue-label";
    const cnt = this.queue.length;
    lbl.textContent = `📥 ${cnt} message${cnt > 1 ? "s" : ""} en attente`;
    const sendBtn = this.makePillBtn("▶️ Envoyer", "Envoyer maintenant (ignore le brouillon)", "gmc-queue-send", () => this.flushNext(false));
    const mergeBtn = this.makePillBtn("➕ Fusionner", "Ajouter à la suite de votre brouillon", "gmc-queue-merge", () => this.flushNext(true));
    const cancelBtn = this.makePillBtn("✕", "Annuler les messages en attente", "gmc-queue-cancel", () => this.clearQueue());
    this.pillEl.append(lbl, sendBtn, mergeBtn, cancelBtn);
    this.positionAboveComposer(this.pillEl);
  }
}
window.GmcPromptQueueHelper = PromptQueueHelper;

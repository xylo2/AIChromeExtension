// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Pièce jointe texte mise en file d'attente. */
export interface QueuedAttachment {
  filename: string;
  textContent: string;
}

/** Entrée de la file d'attente de prompts automatiques. */
export interface QueuedPromptEntry {
  promptText: string;
  autoSubmit?: boolean | {
    minDelayMs?: number;
    maxWaitMs?: number;
    waitForFile?: string;
    expectedPrompt?: string;
  };
  attachment?: QueuedAttachment | null;
}

/** Contrat minimal attendu de l'injecteur de chat pour la file d'attente. */
export interface PromptQueueInjectorTarget {
  attacher?: {
    attachFileDirect(filename: string, textContent: string): boolean;
  } | null;
  findChatInputElement(): HTMLElement | null;
  findComposerContainer?(inputEl: HTMLElement): HTMLElement;
  getRawInputText?(inputEl: HTMLElement | null): string;
  getInputText?(inputEl: HTMLElement | null): string;
  focusWithoutScroll?(el: HTMLElement | null): void;
  setRawInputText?(inputEl: HTMLElement | null, text: string): void;
  insertPromptImmediate?(
    promptText: string,
    autoSubmit?: QueuedPromptEntry["autoSubmit"]
  ): boolean;
}

/** File d'attente interactive protégeant la saisie en cours. */
export class PromptQueueHelper {
  readonly injector: PromptQueueInjectorTarget;
  queue: QueuedPromptEntry[] = [];
  lastUserTypingAt = 0;
  readonly TYPING_COOLDOWN_MS = 1800;
  pillEl: HTMLDivElement | null = null;
  freePollTimer: ReturnType<typeof setInterval> | null = null;

  constructor(injector: PromptQueueInjectorTarget) {
    this.injector = injector;
    this.bindTypingTracker();
  }

  /** Vérifie si un prompt attendu figure déjà dans l'historique. */
  static isPromptAlreadyInHistory(
    expectedPrompt: string,
    turnSelector: string
  ): boolean {
    const clean = String(expectedPrompt || "").trim();
    if (!clean || typeof document?.querySelectorAll !== "function") {
      return false;
    }
    const probe = clean.slice(0, 90);
    const turns = Array.from(document.querySelectorAll(turnSelector)).slice(-4);
    return turns.some((t) => String(t.textContent || "").includes(probe));
  }

  /** Construit un DataTransfer contenant un fichier texte UTF-8. */
  static buildFileDataTransfer(
    filename: string,
    textContent: string
  ): DataTransfer {
    const dt = new DataTransfer();
    const opts = { type: "text/plain;charset=utf-8" };
    dt.items.add(new File([textContent], filename, opts));
    return dt;
  }

  /** Met en file ou en attente simple une pièce jointe. */
  stageOrEnqueueAttachment(
    attacher: { stagedAttachment: QueuedAttachment | null },
    filename: string,
    textContent: string,
    autoSubmit: boolean
  ): boolean {
    if (autoSubmit) {
      const bt = String.fromCharCode(96);
      this.enqueue({
        promptText: `Fichier joint (${bt}${filename}${bt}) :`,
        autoSubmit: { minDelayMs: 1000, maxWaitMs: 5000, waitForFile: filename },
        attachment: { filename, textContent },
      });
    } else {
      attacher.stagedAttachment = { filename, textContent };
    }
    return true;
  }
  /** Écoute les frappes clavier et saisies dans les champs du chat. */
  bindTypingTracker(): void {
    if (typeof document?.addEventListener !== "function") return;
    const docFlag = document as unknown as { __gmcTypingTrackerInstalled?: boolean };
    if (docFlag.__gmcTypingTrackerInstalled) return;
    docFlag.__gmcTypingTrackerInstalled = true;
    const ownSel = [
      ".gmc-floating-bar",
      ".gmc-git-panel",
      ".gmc-todo-panel",
      ".gmc-prompt-queue-pill",
    ].join(", ");
    /** Mémorise l'horodatage de frappe utilisateur dans le chat. */
    const onUserInput = (ev: Event) => {
      if (!ev || ev.isTrusted === false) return;
      const t = ev.target as HTMLElement | null;
      if (!t || t.closest?.(ownSel)) return;
      const editable = t.tagName === "TEXTAREA"
        || t.tagName === "INPUT"
        || t.isContentEditable
        || t.getAttribute?.("contenteditable") === "true";
      if (editable) this.lastUserTypingAt = Date.now();
    };
    for (const evtName of ["keydown", "input", "compositionstart"]) {
      document.addEventListener(evtName, onUserInput, true);
    }
  }

  /** Indique si l'utilisateur saisit ou vient de saisir du texte. */
  isUserBusyTyping(inputEl: HTMLElement | null = null): boolean {
    const target = inputEl || this.resolveDraftInput();
    if ((this.injector?.getInputText?.(target) || "").length > 0) return true;
    return Date.now() - this.lastUserTypingAt < this.TYPING_COOLDOWN_MS;
  }

  /** Calcule une clé de déduplication pour éviter les doublons en file. */
  computeEntryKey(entry: QueuedPromptEntry): string {
    const raw = String(entry?.promptText || "").trim();
    if (!raw) return "";
    if (/^Erreur de syntaxe détectée/i.test(raw)) return "auto_fix_syntax";
    if (/^Troncature IA bloquée/i.test(raw)) return "auto_fix_trunc";
    if (raw === "Continue" || raw.startsWith("Continue (et pour")) {
      return "cycle_continue";
    }
    const attach = String(entry?.attachment?.filename || "").trim();
    return `${attach}::${raw.slice(0, 120)}`;
  }

  /** Ajoute un envoi automatique en file (dédupliqué) et affiche la pastille. */
  enqueue(entry: QueuedPromptEntry): boolean {
    if (!entry || !entry.promptText) return false;
    const key = this.computeEntryKey(entry);
    const existingIdx = key
      ? this.queue.findIndex((q) => this.computeEntryKey(q) === key)
      : -1;
    if (existingIdx >= 0) {
      this.queue[existingIdx] = entry;
    } else {
      this.queue.push(entry);
    }
    this.renderPill();
    this.startAutoReleasePoll();
    return true;
  }

  /** Vide la file d'attente et masque la pastille. */
  clearQueue(): void {
    this.queue = [];
    if (this.freePollTimer) {
      clearInterval(this.freePollTimer);
      this.freePollTimer = null;
    }
    this.pillEl?.remove();
    this.pillEl = null;
  }

  /** Surveille l'effacement du brouillon pour libérer la file. */
  startAutoReleasePoll(): void {
    if (this.freePollTimer || typeof setInterval !== "function") return;
    this.freePollTimer = setInterval(() => {
      if (this.queue.length === 0) this.clearQueue();
      else if (!this.isUserBusyTyping()) this.flushNext(false);
    }, 500);
  }

  /** Résout le champ de saisie actif avec repli DOM direct. */
  resolveDraftInput(): HTMLElement | null {
    const found = this.injector?.findChatInputElement?.();
    if (found) return found;
    return document?.querySelector?.("#chat-input, textarea") || null;
  }
  /** Dépile le prochain élément (envoi direct ou fusion). */
  flushNext(mergeWithDraft = false): boolean {
    if (this.queue.length === 0) {
      this.clearQueue();
      return false;
    }
    const item = this.queue.shift()!;
    if (item.attachment && this.injector?.attacher) {
      this.injector.attacher.attachFileDirect(
        item.attachment.filename,
        item.attachment.textContent
      );
    }
    if (mergeWithDraft) {
      const inputEl = this.resolveDraftInput();
      const raw = this.injector?.getRawInputText?.(inputEl)
        ?? String((inputEl as HTMLTextAreaElement | null)?.value || "");
      const merged = raw.trim()
        ? `${raw.trim()}\n\n${item.promptText}`
        : item.promptText;
      this.injector?.focusWithoutScroll?.(inputEl);
      if (this.injector?.setRawInputText) {
        this.injector.setRawInputText(inputEl, merged);
      } else if (inputEl) {
        (inputEl as HTMLTextAreaElement).value = merged;
      }
    } else {
      this.injector?.insertPromptImmediate?.(item.promptText, item.autoSubmit);
    }
    if (this.queue.length === 0) this.clearQueue();
    else this.renderPill();
    return true;
  }

  /** Positionne la pastille juste au-dessus du compositeur actif. */
  positionAboveComposer(pill: HTMLDivElement): void {
    const inputEl = this.resolveDraftInput();
    const box = inputEl && this.injector?.findComposerContainer
      ? this.injector.findComposerContainer(inputEl)
      : inputEl?.parentElement;
    const rect = box?.getBoundingClientRect?.();
    const viewH = typeof window !== "undefined"
      ? window.innerHeight || 0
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
  makePillBtn(
    label: string,
    title: string,
    cls: string,
    onClickFn: () => void
  ): HTMLButtonElement {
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

  /** Attache la pastille au body si absente et nettoie les doublons. */
  private _ensurePillHost(): void {
    if (typeof document !== "undefined" && document.querySelectorAll) {
      document.querySelectorAll(".gmc-prompt-queue-pill").forEach((n) => {
        if (n !== this.pillEl) n.remove();
      });
    }
    if (!this.pillEl || !this.pillEl.isConnected) {
      const pill = document.createElement("div");
      pill.className = "gmc-prompt-queue-pill";
      if (typeof document !== "undefined" && document.body?.appendChild) {
        document.body.appendChild(pill);
      }
      this.pillEl = pill;
    }
  }

  /** Affiche ou actualise la pastille sans recréer ses boutons. */
  renderPill(): void {
    if (this.queue.length === 0) {
      this.clearQueue();
      return;
    }
    this._ensurePillHost();
    const pill = this.pillEl!;
    const cnt = this.queue.length;
    const plural = cnt > 1 ? "s" : "";
    const labelTxt = `📥 ${cnt} message${plural} en attente (brouillon actif)`;
    if (pill.firstChild) {
      this.positionAboveComposer(pill);
      pill.firstChild.textContent = labelTxt;
      return;
    }
    this.positionAboveComposer(pill);
    const lbl = document.createElement("span");
    lbl.textContent = labelTxt;
    const sendBtn = this.makePillBtn(
      "▶️ Envoyer",
      "Envoyer maintenant",
      "gmc-queue-send",
      () => this.flushNext(false)
    );
    const mergeBtn = this.makePillBtn(
      "➕ Fusionner",
      "Ajouter au brouillon",
      "gmc-queue-merge",
      () => this.flushNext(true)
    );
    const cancelBtn = this.makePillBtn(
      "✕",
      "Annuler la file",
      "gmc-queue-cancel",
      () => this.clearQueue()
    );
    pill.append(lbl, sendBtn, mergeBtn, cancelBtn);
  }
}

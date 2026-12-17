// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { NativeControlMeta } from "./file_attacher_shield";
import { FileAttacherShield } from "./file_attacher_shield";
import type { PromptQueueHelper, QueuedAttachment } from "./prompt_queue_ui";

/** Contrat minimal attendu de ChatInjector pour le dépôt de pièces jointes. */
export interface FileAttacherInjectorTarget {
  promptQueue?: PromptQueueHelper | null;
  queryDeepAll(selector: string, root?: ParentNode): HTMLElement[];
  isInsideHistoryTurn(el: Element | null): boolean;
  findChatInputElement(): HTMLElement | null;
  getInputText(inputEl: HTMLElement | null): string;
  insertPromptImmediate(promptText: string, autoSubmit?: boolean): boolean;
  waitAndSubmit(
    inputEl: HTMLElement | null,
    minDelayMs?: number,
    maxWaitMs?: number,
    waitForFile?: string,
    expectedPrompt?: string
  ): void;
  waitForAttachmentReady?(
    inputEl: HTMLElement | null,
    filename: string,
    maxWaitMs?: number
  ): Promise<boolean>;
}

/**
 * Dépôt de pièces jointes, mise en attente différée et délégation boucliers.
 */
export class ChatFileAttacher {
  readonly injector: FileAttacherInjectorTarget;
  readonly shield: FileAttacherShield;
  pendingAttachmentName = "";
  baselineAttachmentCount = 0;
  stagedAttachment: QueuedAttachment | null = null;
  allowProgrammaticPlusClick = false;

  constructor(injector: FileAttacherInjectorTarget) {
    this.injector = injector;
    this.shield = new FileAttacherShield();
  }

  /** Extrait le bouton natif et ses attributs hors UI de l'extension. */
  readNativeControlMeta(el: EventTarget | null): NativeControlMeta | null {
    return this.shield.readNativeControlMeta(el);
  }

  /** Indique si le contrôle correspond au micro natif à bloquer. */
  isVoiceOrMicButton(el: EventTarget | null): boolean {
    return this.shield.isVoiceOrMicButton(el);
  }

  /** Indique si le contrôle correspond au bouton + natif du compositeur. */
  isAttachOrPlusButton(el: EventTarget | null): boolean {
    return this.shield.isAttachOrPlusButton(el);
  }

  /** Indique si le contrôle édite un ancien prompt de l'historique. */
  isEditPromptButton(el: EventTarget | null): boolean {
    return this.shield.isEditPromptButton(el);
  }

  /** Active les boucliers anti-micro, anti-menu + et anti-édition. */
  armShield(durationMs = 2500): void {
    this.shield.armShield(durationMs);
  }

  /** Installe la capture globale des contrôles natifs parasites. */
  installGlobalShield(): void {
    this.shield.installGlobalShield();
  }
  /** Remonte le DOM pour localiser le conteneur du compositeur. */
  findComposerContainer(inputEl: HTMLElement | null): HTMLElement {
    let container: HTMLElement | null = inputEl ? inputEl.parentElement : document.body;
    const stopTags = ["BODY", "HTML", "MAIN", "ARTICLE"];
    const turnSel = "[data-aim-turn], [data-turn-id], .ds-message, .ds-markdown";
    for (let depth = 0; depth < 7 && container?.parentElement; depth++) {
      const parent = container.parentElement;
      const tag = String(parent.tagName || "").toUpperCase();
      if (stopTags.includes(tag) || parent.querySelector?.(turnSel)) break;
      container = parent;
    }
    return container || document.body;
  }

  /** Compte les puces de fichiers affichées dans le compositeur. */
  countAttachmentChips(container: HTMLElement | null): number {
    if (!container) return 0;
    const sel = [
      "[data-file-name]",
      "[data-testid*='file']",
      "[data-testid*='attachment']",
      ".ds-file-card",
      "[class*='file-card']",
      "[class*='attachment-card']",
      "button[aria-label*='supprimer' i]",
      "button[aria-label*='retirer' i]",
      "button[aria-label*='remove' i]",
      "button[aria-label*='delete' i]",
    ].join(", ");
    return this.injector.queryDeepAll(sel, container).filter(
      (n) => !String(n.className || "").includes("gmc-") && n.tagName !== "INPUT"
    ).length;
  }

  /** Vérifie que la pièce jointe est chargée et visible dans l'interface. */
  isAttachmentReady(inputEl: HTMLElement | null, filename: string): boolean {
    if (!filename) return true;
    const container = this.findComposerContainer(inputEl);
    const busy = '[role="progressbar"], [aria-busy="true"], .loading, .spinner, .ds-loading';
    if (container.querySelector(busy)) return false;
    const stem = filename.replace(/\.[^.]+$/, "").toLowerCase();
    const low = filename.toLowerCase();
    const match = this.injector.queryDeepAll("*", container).some((n) => {
      if (String(n.className || "").includes("gmc-")) return false;
      const blob = [
        n.getAttribute?.("data-file-name") || "",
        n.getAttribute?.("aria-label") || "",
        n.getAttribute?.("title") || "",
        n.textContent || "",
      ].join(" ").toLowerCase();
      return blob.includes(low) || (stem.length >= 4 && blob.includes(stem));
    });
    const more = this.countAttachmentChips(container) > this.baselineAttachmentCount;
    return match || more;
  }

  /** Sélectionne un champ input[type="file"] acceptant le texte. */
  selectCompatibleFileInput(fileInputs: HTMLElement[]): HTMLInputElement | null {
    for (let idx = fileInputs.length - 1; idx >= 0; idx--) {
      const inp = fileInputs[idx] as HTMLInputElement | undefined;
      const accept = String(inp?.getAttribute?.("accept") || "").toLowerCase();
      const imgOnly = accept.includes("image/")
        && !accept.includes("text/")
        && !accept.includes(".txt")
        && !accept.includes("*/*");
      if (inp && !imgOnly) return inp;
    }
    return null;
  }

  /** Synchronise le drapeau de clic programmatique avec le bouclier. */
  setProgrammaticPlusClick(active: boolean): void {
    this.allowProgrammaticPlusClick = Boolean(active);
    this.shield.allowProgrammaticPlusClick = Boolean(active);
  }

  /** Referme le menu déroulant natif + s'il a été ouvert. */
  dismissPlusMenu(plusBtn: HTMLElement | null): void {
    const esc = {
      key: "Escape",
      code: "Escape",
      keyCode: 27,
      which: 27,
      bubbles: true,
      cancelable: true,
    };
    if (typeof KeyboardEvent === "function") {
      try { plusBtn?.dispatchEvent?.(new KeyboardEvent("keydown", esc)); } catch {}
      try { document?.dispatchEvent?.(new KeyboardEvent("keydown", esc)); } catch {}
    }
    const isExpanded = plusBtn?.getAttribute?.("aria-expanded") === "true";
    if (isExpanded && typeof plusBtn?.click === "function") {
      this.setProgrammaticPlusClick(true);
      try { plusBtn.click(); } catch {} finally {
        this.setProgrammaticPlusClick(false);
      }
    }
  }
  /** Indique si une pièce jointe progresse ou est déjà prête. */
  hasAttachmentProgress(
    inputEl: HTMLElement | null,
    composerEl: HTMLElement | null,
    filename: string
  ): boolean {
    if (this.isAttachmentReady(inputEl, filename)) return true;
    const box = composerEl || this.findComposerContainer(inputEl);
    const busy = '[role="progressbar"], [aria-busy="true"], .loading, .spinner, .ds-loading';
    return this.countAttachmentChips(box) > this.baselineAttachmentCount
      || Boolean(box?.querySelector?.(busy));
  }

  /** Déclenche brièvement le bouton + natif pour monter l'input caché. */
  revealLazyFileInput(composerEl: HTMLElement | null): {
    input: HTMLInputElement | null;
    plusClicked: boolean;
  } {
    const btns = this.injector.queryDeepAll(
      "button, [role='button']",
      composerEl || document.body
    );
    const plusBtn = btns.find(
      (b) => !this.injector.isInsideHistoryTurn(b)
        && this.isAttachOrPlusButton(b)
    );
    if (!plusBtn || typeof plusBtn.click !== "function") {
      return { input: null, plusClicked: false };
    }
    this.setProgrammaticPlusClick(true);
    try { plusBtn.click(); } catch {} finally {
      this.setProgrammaticPlusClick(false);
    }
    const allFileInputs = this.injector.queryDeepAll('input[type="file"]');
    const input = this.selectCompatibleFileInput(allFileInputs);
    this.dismissPlusMenu(plusBtn);
    return { input, plusClicked: true };
  }

  /** Tente un dépôt glisser-déposer ou collage sur le compositeur. */
  dispatchFallbackDropOrPaste(
    inputEl: HTMLElement | null,
    composerEl: HTMLElement | null,
    dt: DataTransfer,
    filename = ""
  ): void {
    const targets = [inputEl, composerEl, document.body].filter(
      (t): t is HTMLElement => Boolean(t)
    );
    for (const target of targets) {
      for (const evtName of ["dragenter", "dragover", "drop"]) {
        const evt = new DragEvent(evtName, {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
        });
        const handled = !target.dispatchEvent(evt)
          || this.hasAttachmentProgress(inputEl, composerEl, filename);
        if (evtName === "drop" && handled) return;
      }
    }
    const canPaste = typeof ClipboardEvent === "function"
      && !this.hasAttachmentProgress(inputEl, composerEl, filename);
    if (!canPaste) return;
    for (const target of [inputEl, composerEl].filter((t): t is HTMLElement => Boolean(t))) {
      try {
        const ev = new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData: dt,
        });
        const handled = !target.dispatchEvent(ev)
          || this.hasAttachmentProgress(inputEl, composerEl, filename);
        if (handled) return;
      } catch {}
    }
  }

  /** Injecte le DataTransfer dans un input[type="file"] compatible. */
  applyDataTransferToInput(
    compatibleInput: HTMLInputElement | null,
    dt: DataTransfer
  ): boolean {
    if (!compatibleInput) return false;
    try {
      compatibleInput.files = dt.files;
      compatibleInput.dispatchEvent(new Event("input", { bubbles: true }));
      compatibleInput.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    } catch {
      return false;
    }
  }

  /** Effectue le dépôt physique d'un fichier texte dans le compositeur. */
  attachFileDirect(filename: string, textContent: string): boolean {
    const dt = new DataTransfer();
    const fileOpts = { type: "text/plain;charset=utf-8" };
    dt.items.add(new File([textContent], filename, fileOpts));
    const inputEl = this.injector.findChatInputElement();
    const composerEl = this.findComposerContainer(inputEl);
    this.pendingAttachmentName = filename || "";
    this.baselineAttachmentCount = this.countAttachmentChips(composerEl);
    const allInputs = this.injector.queryDeepAll('input[type="file"]');
    const existing = this.selectCompatibleFileInput(allInputs);
    const lazyRes = existing
      ? { input: existing, plusClicked: false }
      : this.revealLazyFileInput(composerEl);
    if (!this.applyDataTransferToInput(lazyRes.input, dt)) {
      if (!lazyRes.plusClicked) {
        this.dispatchFallbackDropOrPaste(inputEl, composerEl, dt, filename);
      }
      if (typeof setTimeout === "function") {
        setTimeout(() => {
          if (this.hasAttachmentProgress(inputEl, composerEl, filename)) return;
          const retryInputs = this.injector.queryDeepAll('input[type="file"]');
          const lazy = this.selectCompatibleFileInput(retryInputs);
          if (!this.applyDataTransferToInput(lazy, dt) && lazyRes.plusClicked) {
            this.dispatchFallbackDropOrPaste(inputEl, composerEl, dt, filename);
          }
        }, 60);
      }
    }
    return this.isAttachmentReady(inputEl, filename);
  }

  /** Attache un fichier texte ou le met en attente si brouillon actif. */
  dropFile(filename: string, textContent: string, autoSubmit = true): boolean {
    const inputEl = this.injector.findChatInputElement();
    if (this.injector.promptQueue?.isUserBusyTyping(inputEl)) {
      return this.injector.promptQueue.stageOrEnqueueAttachment(
        this,
        filename,
        textContent,
        autoSubmit
      );
    }
    this.stagedAttachment = null;
    this.attachFileDirect(filename, textContent);
    if (autoSubmit) {
      const bt = "\x60";
      if (!this.injector.getInputText(inputEl)) {
        this.injector.insertPromptImmediate(
          `Fichier joint (${bt}${filename}${bt}) :`,
          false
        );
      }
      this.injector.waitAndSubmit(inputEl, 1000, 5000, filename);
    }
    return true;
  }

  /** Dépose un fichier sans envoi et vérifie la présence de sa vignette. */
  async dropFileVerified(
    filename: string,
    textContent: string
  ): Promise<boolean> {
    const inputEl = this.injector.findChatInputElement();
    this.dropFile(filename, textContent, false);
    if (this.stagedAttachment) return true;
    if (typeof this.injector.waitForAttachmentReady === "function") {
      return this.injector.waitForAttachmentReady(inputEl, filename, 2000);
    }
    return this.isAttachmentReady(inputEl, filename);
  }
}

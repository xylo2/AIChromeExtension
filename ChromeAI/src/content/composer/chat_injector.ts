// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { SiteAdapter } from "../adapters/index";
import { resolveSiteAdapter } from "../adapters/index";
import type { FileAttacherInjectorTarget } from "./file_attacher";
import { ChatFileAttacher } from "./file_attacher";
import type { PromptQueueInjectorTarget, QueuedPromptEntry } from "./prompt_queue_ui";
import { PromptQueueHelper } from "./prompt_queue_ui";

/** Injection de prompts, file d'attente, pièces jointes et boucliers UI. */
export class ChatInjector implements FileAttacherInjectorTarget, PromptQueueInjectorTarget {
  readonly TRIPLE_BACKTICK = "\x60\x60\x60";
  readonly attacher: ChatFileAttacher;
  readonly promptQueue: PromptQueueHelper;
  _cachedInputEl: HTMLElement | null = null;
  _cachedInputAt = 0;

  constructor() {
    this.attacher = new ChatFileAttacher(this);
    this.promptQueue = new PromptQueueHelper(this);
    this.installGlobalMicShield();
  }

  /** Résout l'adaptateur de plateforme IA pour l'hôte actif. */
  getSiteAdapter(): SiteAdapter {
    const h = typeof window !== "undefined"
      ? String(window.location?.hostname || "").toLowerCase()
      : "";
    return resolveSiteAdapter(h);
  }

  /** Retourne le sélecteur CSS des tours passés de l'historique. */
  get HISTORY_TURN_SELECTOR(): string {
    return this.getSiteAdapter().historyTurnSelector;
  }

  /** Retourne ou définit le nom de la pièce jointe en attente. */
  get pendingAttachmentName(): string {
    return this.attacher.pendingAttachmentName;
  }
  set pendingAttachmentName(v: string) {
    this.attacher.pendingAttachmentName = v;
  }

  /** Retourne ou définit le compteur initial de puces de fichiers. */
  get baselineAttachmentCount(): number {
    return this.attacher.baselineAttachmentCount;
  }
  set baselineAttachmentCount(v: number) {
    this.attacher.baselineAttachmentCount = v;
  }

  /** Vérifie qu'un élément DOM est connecté, visible et non nul. */
  isElementVisible(el: HTMLElement | null): boolean {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  }

  /** Délègue la détection des boutons natifs parasites et boucliers. */
  isVoiceOrMicButton(el: EventTarget | null): boolean {
    return this.attacher.isVoiceOrMicButton(el);
  }
  isAttachOrPlusButton(el: EventTarget | null): boolean {
    return this.attacher.isAttachOrPlusButton(el);
  }
  isEditPromptButton(el: EventTarget | null): boolean {
    return this.attacher.isEditPromptButton(el);
  }
  armMicShield(durationMs = 2500): void {
    this.attacher.armShield(durationMs);
  }
  installGlobalMicShield(): void {
    this.attacher.installGlobalShield();
  }
  /** Recherche tous les nœuds correspondant au sélecteur (y compris Shadow). */
  queryDeepAll(selector: string, root: ParentNode = document): HTMLElement[] {
    const results = Array.from(root.querySelectorAll<HTMLElement>(selector));
    for (const host of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
      if (host.shadowRoot) {
        results.push(...this.queryDeepAll(selector, host.shadowRoot));
      }
    }
    return results;
  }

  /** Indique si un nœud est situé dans un tour passé de l'historique. */
  isInsideHistoryTurn(el: Element | null): boolean {
    return Boolean(el?.closest?.(this.HISTORY_TURN_SELECTOR));
  }

  /** Localise la zone de saisie active avec cache court anti-CPU. */
  findChatInputElement(): HTMLElement | null {
    const now = Date.now();
    const cached = this._cachedInputEl as (HTMLElement & { disabled?: boolean; readOnly?: boolean }) | null;
    const okCache = cached && (now - this._cachedInputAt) < 350
      && cached.isConnected && !cached.disabled
      && !cached.readOnly && this.isElementVisible(cached);
    if (okCache) return cached;
    let fallbackEl: HTMLElement | null = null;
    for (const sel of this.getSiteAdapter().inputSelectors) {
      const matches = this.queryDeepAll(sel);
      for (let idx = matches.length - 1; idx >= 0; idx--) {
        const el = matches[idx] as (HTMLElement & { disabled?: boolean; readOnly?: boolean }) | undefined;
        if (!el || el.disabled || el.readOnly) continue;
        const skip = el.closest?.(".gmc-floating-bar, .gmc-git-panel")
          || this.isInsideHistoryTurn(el);
        if (skip || !this.isElementVisible(el)) continue;
        if (el.getBoundingClientRect().top >= window.innerHeight * 0.25) {
          this._cachedInputEl = el;
          this._cachedInputAt = now;
          return el;
        }
        if (!fallbackEl) fallbackEl = el;
      }
    }
    this._cachedInputEl = fallbackEl;
    this._cachedInputAt = now;
    return fallbackEl;
  }

  /** Indique si un bouton natif doit être ignoré lors de l'envoi. */
  isBlockedNativeControl(btn: Element | null): boolean {
    return this.isVoiceOrMicButton(btn)
      || this.isAttachOrPlusButton(btn)
      || this.isEditPromptButton(btn);
  }

  /** Vérifie si un bouton correspond au déclencheur d'envoi actif. */
  private _matchesSubmitTrigger(btn: HTMLElement | null, keywords: string[]): boolean {
    const htmlBtn = btn as (HTMLElement & { disabled?: boolean }) | null;
    if (!htmlBtn || String(htmlBtn.className || "").includes("gmc-")) return false;
    if (this.isBlockedNativeControl(htmlBtn) || this.isInsideHistoryTurn(htmlBtn)) return false;
    if (htmlBtn.disabled || htmlBtn.getAttribute("aria-disabled") === "true") return false;
    if (!this.isElementVisible(htmlBtn)) return false;
    if (htmlBtn.getAttribute("type") === "submit") return true;
    const meta = [
      htmlBtn.getAttribute("aria-label") || "",
      htmlBtn.getAttribute("title") || "",
      htmlBtn.getAttribute("data-testid") || "",
      htmlBtn.textContent || "",
    ].join(" ").toLowerCase();
    return keywords.some((kw) => meta.includes(kw));
  }
  /** Recherche un bouton d'envoi par icône SVG dans le compositeur. */
  private _findComposerIconSubmit(inputEl: HTMLElement | null): HTMLElement | null {
    const composerBox = this.findComposerContainer(inputEl);
    if (!composerBox) return null;
    const iconSel = "div[role='button'], button.ds-icon-button, button";
    const iconBtns = this.queryDeepAll(iconSel, composerBox).filter((b) => {
      const btn = b as HTMLElement & { disabled?: boolean };
      return !String(btn.className || "").includes("gmc-")
        && !this.isBlockedNativeControl(btn)
        && !this.isInsideHistoryTurn(btn)
        && !btn.disabled
        && btn.getAttribute("aria-disabled") !== "true"
        && this.isElementVisible(btn)
        && Boolean(btn.querySelector?.("svg"));
    });
    return iconBtns.length > 0 ? (iconBtns.at(-1) || null) : null;
  }

  /** Recherche le bouton d'envoi actif associé à la zone de saisie. */
  findSubmitButton(inputEl: HTMLElement | null): HTMLElement | null {
    const keywords = [
      "envoyer", "send", "submit", "valider", "ask",
      "poser", "rechercher", "mode ia", "ai mode",
    ];
    let container: HTMLElement | null = inputEl ? inputEl.parentElement : document.body;
    for (let depth = 0; depth < 8 && container; depth++) {
      for (const btn of this.queryDeepAll("button, [role='button']", container)) {
        if (this._matchesSubmitTrigger(btn, keywords)) return btn;
      }
      container = container.parentElement;
    }
    const iconBtn = this._findComposerIconSubmit(inputEl);
    if (iconBtn) return iconBtn;
    const allButtons = this.queryDeepAll("button, [role='button']");
    for (let idx = allButtons.length - 1; idx >= 0; idx--) {
      if (this._matchesSubmitTrigger(allButtons[idx] || null, keywords)) {
        return allButtons[idx] || null;
      }
    }
    return null;
  }

  /** Délègue les opérations de pièces jointes à ChatFileAttacher. */
  findComposerContainer(inputEl: HTMLElement | null): HTMLElement {
    return this.attacher.findComposerContainer(inputEl);
  }
  countAttachmentChips(container: HTMLElement | null): number {
    return this.attacher.countAttachmentChips(container);
  }
  isAttachmentReady(inputEl: HTMLElement | null, filename: string): boolean {
    return this.attacher.isAttachmentReady(inputEl, filename);
  }
  selectCompatibleFileInput(fileInputs: HTMLElement[]): HTMLInputElement | null {
    return this.attacher.selectCompatibleFileInput(fileInputs);
  }
  dropFile(filename: string, textContent: string, autoSubmit = true): boolean {
    this.armMicShield(3500);
    return this.attacher.dropFile(filename, textContent, autoSubmit);
  }

  /** Attend la confirmation visuelle d'une pièce jointe. */
  async waitForAttachmentReady(
    inputEl: HTMLElement | null,
    filename: string,
    maxWaitMs = 550
  ): Promise<boolean> {
    const deadline = Date.now() + maxWaitMs;
    while (!this.isAttachmentReady(inputEl, filename) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 90));
    }
    const ready = this.isAttachmentReady(inputEl, filename);
    if (!ready) this.pendingAttachmentName = "";
    return ready;
  }

  /** Lit, nettoie ou remplace le texte dans le champ de saisie. */
  getRawInputText(inputEl: HTMLElement | null): string {
    if (!inputEl) return "";
    return inputEl.tagName === "TEXTAREA"
      ? String((inputEl as HTMLTextAreaElement).value || "")
      : String(inputEl.textContent || "");
  }
  getInputText(inputEl: HTMLElement | null): string {
    return this.getRawInputText(inputEl).trim();
  }
  focusWithoutScroll(el: HTMLElement | null): void {
    if (el && typeof el.focus === "function") {
      try { el.focus({ preventScroll: true }); } catch { el.focus(); }
    }
  }
  setRawInputText(inputEl: HTMLElement | null, text: string): void {
    if (!inputEl) return;
    const val = String(text || "");
    if (inputEl.tagName === "TEXTAREA") {
      const area = inputEl as HTMLTextAreaElement;
      area.value = val;
      area.selectionStart = area.selectionEnd = val.length;
      area.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    inputEl.textContent = val;
    const ev = typeof InputEvent === "function"
      ? new InputEvent("input", { bubbles: true, inputType: "insertText", data: val })
      : new Event("input", { bubbles: true });
    inputEl.dispatchEvent(ev);
  }
  /** Soumet le message via le bouton d'envoi ou la touche Entrée. */
  submitChatBox(inputEl?: HTMLElement | null): boolean {
    this.armMicShield(2500);
    const targetInput = inputEl || this.findChatInputElement();
    if (!targetInput) return false;
    const submitBtn = this.findSubmitButton(targetInput);
    if (submitBtn && !this.isBlockedNativeControl(submitBtn)) {
      submitBtn.click();
      return true;
    }
    if (this.getInputText(targetInput) === "") return false;
    this.focusWithoutScroll(targetInput);
    const enterInit = {
      key: "Enter",
      code: "Enter",
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
    };
    targetInput.dispatchEvent(new KeyboardEvent("keydown", enterInit));
    targetInput.dispatchEvent(new KeyboardEvent("keypress", enterInit));
    targetInput.dispatchEvent(new KeyboardEvent("keyup", enterInit));
    return true;
  }

  /** Ré-injecte le texte attendu si une transition SPA a vidé le champ. */
  restoreClearedPromptIfNeeded(
    targetInput: HTMLElement | null,
    expectedPrompt: string
  ): boolean {
    if (!targetInput || !expectedPrompt || this.getInputText(targetInput) !== "") {
      return false;
    }
    const inHist = PromptQueueHelper.isPromptAlreadyInHistory(
      expectedPrompt,
      this.HISTORY_TURN_SELECTOR
    );
    if (inHist) return true;
    this.focusWithoutScroll(targetInput);
    this.setRawInputText(targetInput, expectedPrompt);
    return false;
  }

  /** Attend l'activation du bouton d'envoi et la pièce jointe. */
  waitAndSubmit(
    inputEl: HTMLElement | null,
    minDelayMs = 600,
    maxWaitMs = 4000,
    waitForFile = "",
    expectedPrompt = ""
  ): void {
    this.armMicShield(maxWaitMs + 1500);
    const startedAt = Date.now();
    const expectedFile = waitForFile || this.pendingAttachmentName;
    const promptBackup = String(expectedPrompt || this.getInputText(inputEl) || "").trim();
    let clickedOnce = false;
    /** Tente la soumission dès que le bouton et la pièce jointe sont prêts. */
    const trySubmit = () => {
      const targetInput = inputEl?.isConnected ? inputEl : this.findChatInputElement();
      if (clickedOnce) { this.pendingAttachmentName = ""; return; }
      if (this.restoreClearedPromptIfNeeded(targetInput, promptBackup)) {
        clickedOnce = true;
        this.pendingAttachmentName = "";
        return;
      }
      const readyBtn = this.findSubmitButton(targetInput);
      const fileOk = !expectedFile || this.isAttachmentReady(targetInput, expectedFile);
      if (readyBtn && !this.isBlockedNativeControl(readyBtn) && Date.now() - startedAt >= minDelayMs && fileOk) {
        clickedOnce = true;
        this.pendingAttachmentName = "";
        this.armMicShield(2000);
        readyBtn.click();
        return;
      }
      if (Date.now() - startedAt < maxWaitMs) { setTimeout(trySubmit, 220); return; }
      this.pendingAttachmentName = "";
      if (!expectedFile || fileOk) this.submitChatBox(targetInput);
    };
    setTimeout(trySubmit, Math.min(minDelayMs, 250));
  }

  /** Insère directement le prompt sans passer par la file d'attente. */
  insertPromptImmediate(
    promptText: string,
    autoSubmit: QueuedPromptEntry["autoSubmit"] = false
  ): boolean {
    const inputEl = this.findChatInputElement();
    if (!inputEl || !promptText) return false;
    this.armMicShield(2500);
    this.focusWithoutScroll(inputEl);
    const isArea = inputEl.tagName === "TEXTAREA";
    const area = inputEl as HTMLTextAreaElement;
    const hasExisting = isArea ? area.value.trim() : (inputEl.textContent || "").trim();
    const payload = (hasExisting ? "\n\n" : "") + promptText;
    if (isArea) {
      const start = area.selectionStart ?? area.value.length;
      const end = area.selectionEnd ?? area.value.length;
      area.value = area.value.slice(0, start) + payload + area.value.slice(end);
      area.selectionStart = area.selectionEnd = area.value.length;
      area.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      const okCmd = document.execCommand && document.execCommand("insertText", false, payload);
      if (!okCmd) inputEl.textContent = (inputEl.textContent || "") + payload;
      inputEl.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: payload }));
    }
    if (autoSubmit) {
      const cfg = typeof autoSubmit === "object" ? autoSubmit : {};
      this.waitAndSubmit(
        inputEl,
        cfg.minDelayMs ?? 400,
        cfg.maxWaitMs ?? 3500,
        cfg.waitForFile ?? "",
        cfg.expectedPrompt ?? promptText
      );
    }
    return true;
  }

  /** Insère un texte ou le met en file d'attente si saisie active. */
  insertPrompt(
    promptText: string,
    autoSubmit: QueuedPromptEntry["autoSubmit"] = false
  ): boolean {
    const inputEl = this.findChatInputElement();
    if (!inputEl || !promptText) return false;
    if (autoSubmit && this.promptQueue.isUserBusyTyping(inputEl)) {
      const attachment = this.attacher.stagedAttachment || null;
      this.attacher.stagedAttachment = null;
      return this.promptQueue.enqueue({ promptText, autoSubmit, attachment });
    }
    return this.insertPromptImmediate(promptText, autoSubmit);
  }

  /** Encapsule un rapport de tests dans un bloc Markdown. */
  insertTestResults(
    textToInsert: string,
    autoSubmit: QueuedPromptEntry["autoSubmit"] = false
  ): boolean {
    const header = "Résultats des tests :\n" + this.TRIPLE_BACKTICK + "text\n";
    const footer = "\n" + this.TRIPLE_BACKTICK + "\n";
    return this.insertPrompt(header + textToInsert + footer, autoSubmit);
  }
}

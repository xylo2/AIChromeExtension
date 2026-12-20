// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { SiteAdapter } from "../adapters/index";
import { resolveSiteAdapter } from "../adapters/index";

/** Injection et envoi de prompts dans le champ actif Google AI ou DeepSeek. */
export class ChatInjector {
  private cachedInputEl: HTMLElement | null = null;
  private cachedInputAt = 0;

  /** Résout l'adaptateur de plateforme IA pour l'hôte actif. */
  getSiteAdapter(): SiteAdapter {
    const host = typeof window !== "undefined"
      ? String(window.location?.hostname || "").toLowerCase()
      : "";
    return resolveSiteAdapter(host);
  }

  /** Vérifie qu'un élément DOM est connecté et visible à l'écran. */
  isElementVisible(el: HTMLElement | null): boolean {
    if (!el || !el.isConnected) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return false;
    }
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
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

  /** Indique si un nœud appartient à un tour passé de l'historique. */
  isInsideHistoryTurn(el: Element | null): boolean {
    return Boolean(el?.closest?.(this.getSiteAdapter().historyTurnSelector));
  }

  /** Localise la zone de saisie active avec cache court anti-CPU. */
  findChatInputElement(): HTMLElement | null {
    const now = Date.now();
    const cached = this.cachedInputEl as (HTMLElement & {
      disabled?: boolean;
      readOnly?: boolean;
    }) | null;
    if (
      cached
      && now - this.cachedInputAt < 350
      && cached.isConnected
      && !cached.disabled
      && !cached.readOnly
      && this.isElementVisible(cached)
    ) {
      return cached;
    }
    let fallback: HTMLElement | null = null;
    for (const sel of this.getSiteAdapter().inputSelectors) {
      const matches = this.queryDeepAll(sel);
      for (let i = matches.length - 1; i >= 0; i--) {
        const el = matches[i] as HTMLElement & {
          disabled?: boolean;
          readOnly?: boolean;
        };
        if (!el || el.disabled || el.readOnly) continue;
        if (this.isInsideHistoryTurn(el) || !this.isElementVisible(el)) continue;
        if (el.getBoundingClientRect().top >= window.innerHeight * 0.25) {
          this.cachedInputEl = el;
          this.cachedInputAt = now;
          return el;
        }
        if (!fallback) fallback = el;
      }
    }
    this.cachedInputEl = fallback;
    this.cachedInputAt = now;
    return fallback;
  }
  /** Vérifie si un bouton correspond au déclencheur d'envoi du chat. */
  private isSubmitButton(btn: HTMLElement | null): boolean {
    const el = btn as (HTMLElement & { disabled?: boolean }) | null;
    if (!el || String(el.className || "").includes("gmc-")) {
      return false;
    }
    if (this.isInsideHistoryTurn(el) || !this.isElementVisible(el)) {
      return false;
    }
    if (el.disabled || el.getAttribute("aria-disabled") === "true") {
      return false;
    }
    if (el.getAttribute("type") === "submit") {
      return true;
    }
    const meta = [
      el.getAttribute("aria-label") || "",
      el.getAttribute("title") || "",
      el.textContent || "",
    ].join(" ").toLowerCase();
    const kws = ["envoyer", "send", "submit", "valider", "ask", "poser"];
    return kws.some((kw) => meta.includes(kw));
  }

  /** Recherche le bouton d'envoi associé au champ de saisie actif. */
  findSubmitButton(inputEl: HTMLElement | null): HTMLElement | null {
    let box: HTMLElement | null = inputEl ? inputEl.parentElement : document.body;
    for (let depth = 0; depth < 8 && box; depth++) {
      for (const btn of this.queryDeepAll("button, [role='button']", box)) {
        if (this.isSubmitButton(btn)) {
          return btn;
        }
      }
      box = box.parentElement;
    }
    return null;
  }

  /** Donne le focus au champ sans provoquer de défilement parasite. */
  focusWithoutScroll(el: HTMLElement | null): void {
    if (!el || typeof el.focus !== "function") {
      return;
    }
    try {
      el.focus({ preventScroll: true });
    } catch {
      el.focus();
    }
  }

  /** Écrit le texte dans un textarea ou un bloc contenteditable. */
  private appendToInput(inputEl: HTMLElement, text: string): void {
    if (inputEl.tagName === "TEXTAREA") {
      const area = inputEl as HTMLTextAreaElement;
      const prefix = area.value.trim() ? "\n\n" : "";
      const pos = area.selectionEnd ?? area.value.length;
      area.value = area.value.slice(0, pos) + prefix + text + area.value.slice(pos);
      area.selectionStart = area.selectionEnd = area.value.length;
      area.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    const prefix = (inputEl.textContent || "").trim() ? "\n\n" : "";
    const payload = prefix + text;
    const ok = document.execCommand && document.execCommand("insertText", false, payload);
    if (!ok) {
      inputEl.textContent = (inputEl.textContent || "") + payload;
    }
    inputEl.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: "insertText", data: payload })
    );
  }

  /** Insère un prompt dans le champ actif et le soumet si demandé. */
  insertPrompt(promptText: string, autoSubmit = false): boolean {
    const inputEl = this.findChatInputElement();
    if (!inputEl || !promptText) {
      return false;
    }
    this.focusWithoutScroll(inputEl);
    this.appendToInput(inputEl, promptText);
    if (autoSubmit) {
      setTimeout(() => {
        const submitBtn = this.findSubmitButton(inputEl);
        if (submitBtn) {
          submitBtn.click();
        }
      }, 250);
    }
    return true;
  }
}

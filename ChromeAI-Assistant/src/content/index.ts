// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { resolveSiteAdapter } from "./adapters/index";
import { SpillDetector } from "./parser/spill_detector";

interface BlockEntry {
  pre: HTMLPreElement;
  header: string;
  code: string;
  collapsed: boolean;
  toggleBtn: HTMLButtonElement;
}

/** Regroupe et replie les blocs FILE d'un même tour sans watch_clipboard. */
class AssistantBlockGrouper {
  private readonly spill = new SpillDetector();
  private readonly finalized = new WeakSet<HTMLPreElement>();
  private readonly turnCards = new WeakMap<Element, HTMLDivElement>();
  private readonly preEntries = new Map<HTMLPreElement, BlockEntry[]>();
  private settleTimer: ReturnType<typeof setTimeout> | null = null;

  /** Extrait l'en-tête FILE / FILE_PART / DELETE_FILE d'un bloc <pre>. */
  private extractHeader(raw: string): string | null {
    const first = this.spill.findFirstNonEmptyLine(raw);
    const m = first.match(this.spill.FILE_TAG_REGEX);
    return m && m[1] ? m[1].trim() : null;
  }

  /** Indique si le bloc a atteint === END_FILE === ou est une suppression. */
  private isCompleteBlock(raw: string, afterText: string): boolean {
    const first = this.spill.findFirstNonEmptyLine(raw);
    if (this.spill.DELETE_FILE_REGEX.test(first)) return true;
    return this.spill.END_FILE_REGEX.test(raw.split("\n").at(-1)?.trim() || "")
      || /===\s*END_FILE\s*===/.test(`${raw}\n${afterText}`);
  }

  /** Localise le conteneur du tour parent sur Google AI ou DeepSeek. */
  private findTurn(el: Element): Element {
    const sel = resolveSiteAdapter().turnSelector;
    return el.closest(sel) || el.parentElement || document.body;
  }

  /** Synchronise le repliage du <pre> partagé et de tous ses boutons. */
  private setPreCollapsed(pre: HTMLPreElement, collapsed: boolean): void {
    pre.classList.toggle("gmc-assistant-collapsed", collapsed);
    for (const item of this.preEntries.get(pre) || []) {
      item.collapsed = collapsed;
      item.toggleBtn.textContent = collapsed ? "Afficher" : "Masquer";
    }
  }
  /** Construit une ligne de carte avec Afficher/Masquer et Copier brut. */
  private buildRow(entry: Omit<BlockEntry, "toggleBtn">): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "gmc-assistant-row";
    const lines = entry.code.split("\n").length;
    const lbl = document.createElement("span");
    lbl.textContent = `📄 ${entry.header} (${lines} lignes)`;
    const actions = document.createElement("div");
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "gmc-assistant-btn";
    toggleBtn.textContent = "Afficher";
    const fullEntry: BlockEntry = { ...entry, toggleBtn };
    toggleBtn.addEventListener("click", (e) => {
      e?.stopPropagation?.();
      this.setPreCollapsed(fullEntry.pre, !fullEntry.collapsed);
    });
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "gmc-assistant-btn";
    copyBtn.textContent = "📋 Copier";
    copyBtn.addEventListener("click", async (e) => {
      e?.stopPropagation?.();
      await navigator.clipboard?.writeText?.(fullEntry.code);
      copyBtn.textContent = "✅ Copié";
      setTimeout(() => { copyBtn.textContent = "📋 Copier"; }, 1200);
    });
    const list = this.preEntries.get(fullEntry.pre) || [];
    list.push(fullEntry);
    this.preEntries.set(fullEntry.pre, list);
    actions.append(toggleBtn, copyBtn);
    row.append(lbl, actions);
    return row;
  }

  /** Rattache une entrée à la carte unique de son tour parent. */
  private attachEntryToTurn(entry: Omit<BlockEntry, "toggleBtn">): void {
    const turn = this.findTurn(entry.pre);
    let card = this.turnCards.get(turn);
    if (!card || !card.isConnected) {
      card = document.createElement("div");
      card.className = "gmc-assistant-card";
      this.turnCards.set(turn, card);
      entry.pre.parentNode?.insertBefore(card, entry.pre);
    }
    card.appendChild(this.buildRow(entry));
  }

  /** Parcourt le DOM et regroupe les blocs complets (ou stabilisés). */
  scan(forceSettle = false): void {
    let hasPending = false;
    for (const pre of Array.from(document.querySelectorAll("pre"))) {
      if (this.finalized.has(pre)) continue;
      const raw = this.spill.extractRawCode(pre);
      if (!this.extractHeader(raw)) continue;
      const sp = this.spill.collect(pre);
      if (!forceSettle && !this.isCompleteBlock(raw, sp.afterText)) {
        hasPending = true;
        continue;
      }
      this.finalized.add(pre);
      sp.nodes.forEach((n) => n.classList.add("gmc-assistant-hidden"));
      pre.classList.add("gmc-assistant-collapsed");
      const segments = this.spill.splitMergedBlocks(raw);
      segments.forEach((seg, idx) => {
        const prefix = idx === 0 ? sp.beforeText : "";
        const suffix = idx === segments.length - 1 ? sp.afterText : "";
        const code = [prefix, seg.code, suffix].filter(Boolean).join("\n");
        this.attachEntryToTurn({ pre, header: seg.headerName, code, collapsed: true });
      });
    }
    if (this.settleTimer) clearTimeout(this.settleTimer);
    if (hasPending) {
      this.settleTimer = setTimeout(() => this.scan(true), 1200);
    }
  }

  /** Restaure le DOM natif lorsque l'extension est désactivée à chaud. */
  restoreAll(): void {
    if (this.settleTimer) clearTimeout(this.settleTimer);
    document.querySelectorAll(".gmc-assistant-card").forEach((c) => c.remove());
    document.querySelectorAll(".gmc-assistant-collapsed").forEach((el) => {
      el.classList.remove("gmc-assistant-collapsed");
    });
    document.querySelectorAll(".gmc-assistant-hidden").forEach((el) => {
      el.classList.remove("gmc-assistant-hidden");
    });
  }
}

(() => {
  const win = window as unknown as { __gmcAssistantInit?: boolean };
  if (win.__gmcAssistantInit) return;
  win.__gmcAssistantInit = true;
  const grouper = new AssistantBlockGrouper();
  let enabled = true;
  const run = () => { if (enabled) grouper.scan(false); };
  chrome.storage?.local?.get(["gmcAssistantEnabled"], (r) => {
    enabled = r?.gmcAssistantEnabled !== false;
    run();
  });
  chrome.storage?.onChanged?.addListener((changes) => {
    if (!changes?.gmcAssistantEnabled) return;
    enabled = changes.gmcAssistantEnabled.newValue !== false;
    if (enabled) grouper.scan(true);
    else grouper.restoreAll();
  });
  new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
})();

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { resolveSiteAdapter } from "./adapters/index";
import type { TokenBudgetManager } from "./budget/token_budget";
import { SpillDetector } from "./parser/spill_detector";
import { AssistantSvgHelper } from "./svg_block_helper";

export interface BlockEntry {
  pre: HTMLPreElement;
  wrapper: Element | null;
  header: string;
  code: string;
  collapsed: boolean;
  toggleBtn: HTMLButtonElement;
}

/** Regroupe et replie les blocs FILE, gère l'aperçu SVG et le budget. */
export class AssistantBlockGrouper {
  private readonly spill = new SpillDetector();
  private readonly svg = new AssistantSvgHelper(this.spill);
  private readonly budget: TokenBudgetManager | null;
  private finalized = new WeakSet();
  private turnCards = new WeakMap();
  private preEntries = new Map();
  private settleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(budget: TokenBudgetManager | null = null) {
    this.budget = budget;
  }

  /** Extrait l'en-tête FILE / FILE_PART / DELETE_FILE d'un bloc <pre>. */
  private extractHeader(raw: string): string | null {
    const first = this.spill.findFirstNonEmptyLine(raw);
    const m = first.match(this.spill.FILE_TAG_REGEX);
    const header = m?.at(1);
    return header ? header.trim() : null;
  }

  /** Indique si le bloc est masqué par la page (clones cachés Google AI). */
  private isHiddenInPage(el: Element | null): boolean {
    let cur: Element | null = el;
    while (cur && cur !== document.body) {
      if (cur.getAttribute?.("aria-hidden") === "true" || cur.hasAttribute?.("hidden")) return true;
      if (typeof window?.getComputedStyle === "function") {
        const st = window.getComputedStyle(cur);
        if (st.display === "none" || st.visibility === "hidden") return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  /** Indique si le bloc a atteint === END_FILE === ou est une suppression. */
  private isCompleteBlock(raw: string, afterText: string): boolean {
    const first = this.spill.findFirstNonEmptyLine(raw);
    if (this.spill.DELETE_FILE_REGEX.test(first)) return true;
    const lastLine = raw.split("\n").at(-1)?.trim() || "";
    return this.spill.END_FILE_REGEX.test(lastLine)
      || /===\s*END_FILE\s*===/.test([raw, afterText].join("\n"));
  }

  /** Localise le conteneur racine le plus haut du tour parent. */
  private findTurn(el: Element): Element {
    const sel = resolveSiteAdapter().turnSelector;
    let cur: Element | null = el;
    let outermost: Element | null = null;
    while (cur && cur !== document.body) {
      if (cur.matches?.(sel)) outermost = cur;
      cur = cur.parentElement;
    }
    return outermost || el.closest("main, article") || document.body;
  }

  /** Sépare le code jusqu'au dernier END_FILE du texte avalé qui suit. */
  private splitTrailingProse(raw: string): { cleanCode: string; trailing: string } {
    const lines = raw.split("\n");
    let lastEndIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (this.spill.END_FILE_REGEX.test(String(lines.at(i) || "").trim())) lastEndIdx = i;
    }
    if (lastEndIdx < 0 || lastEndIdx === lines.length - 1) return { cleanCode: raw, trailing: "" };
    const cleanCode = lines.slice(0, lastEndIdx + 1).join("\n");
    const trailing = lines.slice(lastEndIdx + 1).join("\n").replace(/<\/?FollowUp>/gi, "").trim();
    return { cleanCode, trailing };
  }

  /** Réaffiche le texte extrait après END_FILE à sa place sous le bloc. */
  private renderTrailingProse(pre: HTMLPreElement, wrapper: Element | null, text: string): void {
    const anchor = wrapper || pre;
    if (!text || !anchor.parentNode) return;
    const box = document.createElement("div");
    box.className = "gmc-assistant-trailing";
    box.style.margin = "8px 0";
    box.style.whiteSpace = "pre-wrap";
    box.textContent = text;
    anchor.parentNode.insertBefore(box, anchor.nextSibling);
  }
  /** Synchronise le repliage du conteneur natif et de tous ses boutons. */
  private setPreCollapsed(pre: HTMLPreElement, collapsed: boolean): void {
    pre.classList.toggle("gmc-assistant-collapsed", collapsed);
    for (const item of this.preEntries.get(pre) || new Array()) {
      item.wrapper?.classList.toggle("gmc-assistant-collapsed", collapsed);
      item.collapsed = collapsed;
      item.toggleBtn.textContent = collapsed ? "Afficher" : "Masquer";
    }
  }

  /** Crée le bouton de copie avec confirmation visuelle temporaire. */
  private createCopyButton(code: string): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-assistant-btn";
    btn.textContent = "📋 Copier";
    btn.addEventListener("click", async (e) => {
      e?.stopPropagation?.();
      await navigator.clipboard?.writeText?.(code);
      btn.textContent = "✅ Copié";
      setTimeout(() => { btn.textContent = "📋 Copier"; }, 1200);
    });
    return btn;
  }

  /** Construit une ligne de carte avec aperçu/téléchargement SVG éventuel. */
  private buildRow(entry: Omit<BlockEntry, "toggleBtn">): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "gmc-assistant-row";
    const lines = entry.code.split("\n").length;
    const hasSvg = this.svg.hasSvg(entry.code);
    const lbl = document.createElement("span");
    const svgTag = hasSvg ? " [SVG — survoler pour aperçu]" : "";
    lbl.textContent = (hasSvg ? "🖼️ " : "📄 ") + entry.header + svgTag + " (" + String(lines) + " lignes)";
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "gmc-assistant-btn";
    toggleBtn.textContent = "Afficher";
    const fullEntry: BlockEntry = { ...entry, toggleBtn };
    toggleBtn.addEventListener("click", (e) => {
      e?.stopPropagation?.();
      this.setPreCollapsed(fullEntry.pre, !fullEntry.collapsed);
    });
    const list = this.preEntries.get(fullEntry.pre) || new Array();
    list.push(fullEntry);
    this.preEntries.set(fullEntry.pre, list);
    const actions = document.createElement("div");
    actions.style.display = "inline-flex";
    actions.style.gap = "4px";
    actions.appendChild(toggleBtn);
    if (hasSvg) this.svg.attachSvgControls(row, fullEntry.pre, actions, fullEntry.code, fullEntry.header);
    actions.appendChild(this.createCopyButton(fullEntry.code));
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
      const anchor = entry.wrapper && turn.contains(entry.wrapper) ? entry.wrapper : entry.pre;
      anchor.parentNode?.insertBefore(card, anchor);
    }
    card.appendChild(this.buildRow(entry));
  }

  /** Masque les nœuds débordés et toutes les balises END_FILE feuilles résiduelles. */
  private hideSpilledNodes(pre: HTMLPreElement, nodes: Array<Element>): void {
    nodes.forEach((n) => {
      if (!n.querySelector(".gmc-assistant-card, pre")) n.classList.add("gmc-assistant-hidden");
      n.querySelectorAll("pre").forEach((innerPre) => this.finalized.add(innerPre as HTMLPreElement));
    });
    const turn = this.findTurn(pre);
    for (const el of Array.from(turn.querySelectorAll("p, span, div"))) {
      if (el.children.length > 0 || el.closest(".gmc-assistant-card, pre")) continue;
      if (this.spill.END_TAG_REGEX.test(String(el.textContent || "").trim())) el.classList.add("gmc-assistant-hidden");
    }
  }

  /** Localise le cadre natif immédiat d'un <pre> sans englober d'autres blocs. */
  private resolveSafeWrapper(pre: HTMLPreElement): Element | null {
    const raw = this.spill.findCodeBlockWrapper(pre);
    if (!raw || raw.querySelectorAll("pre").length !== 1 || raw.querySelector(".gmc-assistant-card")) return null;
    return raw;
  }

  /** Parcourt le DOM, regroupe les blocs et scanne les SVG autonomes. */
  scan(forceSettle = false): void {
    let hasPending = false;
    for (const pre of Array.from(document.querySelectorAll("pre"))) {
      if (this.finalized.has(pre) || this.isHiddenInPage(pre)) continue;
      const raw = this.spill.extractRawCode(pre);
      if (!this.extractHeader(raw)) continue;
      const sp = this.spill.collect(pre);
      if (!forceSettle && !this.isCompleteBlock(raw, sp.afterText)) { hasPending = true; continue; }
      this.finalized.add(pre);
      const wrapper = this.resolveSafeWrapper(pre);
      const { cleanCode, trailing } = this.splitTrailingProse(raw);
      const safeAfter = trailing ? "" : sp.afterText;
      this.hideSpilledNodes(pre, sp.nodes);
      pre.classList.add("gmc-assistant-collapsed");
      wrapper?.classList.add("gmc-assistant-collapsed");
      this.renderTrailingProse(pre, wrapper, trailing);
      const segments = this.spill.splitMergedBlocks(cleanCode);
      segments.forEach((seg, idx) => {
        const prefix = idx === 0 ? sp.beforeText : "";
        const suffix = idx === segments.length - 1 ? safeAfter : "";
        const code = [prefix, seg.code, suffix].filter(Boolean).join("\n");
        this.budget?.recordPurgedBlock(seg.headerName + "|" + String(code.length), code.length);
        this.attachEntryToTurn({ pre, wrapper, header: seg.headerName, code, collapsed: true });
      });
    }
    this.svg.scanStandaloneBlocks();
    if (this.settleTimer) clearTimeout(this.settleTimer);
    if (hasPending) this.settleTimer = setTimeout(() => this.scan(true), 1200);
  }

  /** Restaure le DOM natif, masque l'infobulle SVG et vide le cache. */
  restoreAll(): void {
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.svg.hide();
    document.querySelectorAll(".gmc-assistant-card, .gmc-assistant-trailing").forEach((c) => c.remove());
    document.querySelectorAll(".gmc-assistant-collapsed, .gmc-assistant-hidden").forEach((el) => {
      el.classList.remove("gmc-assistant-collapsed", "gmc-assistant-hidden");
    });
    this.finalized = new WeakSet();
    this.turnCards = new WeakMap();
    this.preEntries = new Map();
  }
}

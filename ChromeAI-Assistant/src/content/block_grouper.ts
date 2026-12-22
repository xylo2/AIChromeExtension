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
  hasIssue: boolean;
  issueReason: string;
  isOversized: boolean;
}

/** Regroupe et replie les blocs FILE immédiatement et les actualise en direct. */
export class AssistantBlockGrouper {
  private readonly MAX_SAFE_LINES = 75;
  private readonly spill = new SpillDetector();
  private readonly svg = new AssistantSvgHelper(this.spill);
  private readonly budget: TokenBudgetManager | null;
  private readonly onRequestFix: ((promptText: string) => void) | null;
  private preSignatures = new Map<HTMLPreElement, string>();
  private preRows = new Map<HTMLPreElement, Array<HTMLDivElement>>();
  private turnCards = new WeakMap<Element, HTMLDivElement>();
  private turnIds = new WeakMap<Element, number>();
  private nextTurnSeq = 1;
  private preEntries = new Map<HTMLPreElement, Array<BlockEntry>>();
  private hiddenBySpill = new WeakSet<HTMLPreElement>();
  private copiedHeaders = new Set<string>();

  constructor(
    budget: TokenBudgetManager | null = null,
    onRequestFix: ((promptText: string) => void) | null = null
  ) {
    this.budget = budget;
    this.onRequestFix = onRequestFix;
  }

  /** Attribue un identifiant numérique stable au conteneur du tour. */
  private getTurnNumericId(turn: Element): number {
    let id = this.turnIds.get(turn);
    if (!id) {
      id = this.nextTurnSeq++;
      this.turnIds.set(turn, id);
    }
    return id;
  }

  /** Extrait l'en-tête FILE et indique si une ligne parasite le précède. */
  private parseHeaderInfo(raw: string): {
    header: string;
    hasLeadingNoise: boolean;
  } | null {
    const info = this.spill.extractLeadingFileHeader(raw);
    if (!info) return null;
    return { header: info.headerName, hasLeadingNoise: info.hasLeadingNoise };
  }
  /** Indique si le bloc est un clone réellement masqué (display/visibility/hidden). */
  private isHiddenInPage(el: Element | null): boolean {
    let cur: Element | null = el;
    while (cur && cur !== document.body) {
      if (cur.hasAttribute?.("hidden")) return true;
      if (typeof window?.getComputedStyle === "function") {
        const st = window.getComputedStyle(cur);
        if (st.display === "none" || st.visibility === "hidden") return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  /** Indique si le bloc est fermé par END_FILE (dans le bloc, après ou au niveau du tour). */
  private isCompleteBlock(pre: HTMLPreElement, raw: string, afterText: string): boolean {
    const hdr = this.parseHeaderInfo(raw)?.header || "";
    const first = this.spill.findFirstNonEmptyLine(raw);
    if (this.spill.DELETE_FILE_REGEX.test(first) || hdr.startsWith("DELETE_FILE")) {
      return true;
    }
    const localBlob = [raw, afterText].join("\n");
    if (/===\s*END_(?:FILE|PART)\s*===/.test(localBlob)) {
      return true;
    }
    const turn = this.findTurn(pre);
    const turnTxt = String(turn.textContent || "");
    const endMatches = turnTxt.match(/===\s*END_(?:FILE|PART)\s*===/g) || new Array();
    if (endMatches.length === 0) {
      return false;
    }
    const openMatches = turnTxt.match(/===\s*(?:FILE(?:_PART)?|DELETE_FILE):/g) || new Array();
    return endMatches.length >= Math.max(1, openMatches.length);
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
      if (this.spill.END_FILE_REGEX.test(String(lines.at(i) || "").trim())) {
        lastEndIdx = i;
      }
    }
    if (lastEndIdx < 0 || lastEndIdx === lines.length - 1) {
      return { cleanCode: raw, trailing: "" };
    }
    const cleanCode = lines.slice(0, lastEndIdx + 1).join("\n");
    const trailing = lines
      .slice(lastEndIdx + 1)
      .join("\n")
      .replace(/<\/?FollowUp>/gi, "")
      .trim();
    return { cleanCode, trailing };
  }
  /** Réaffiche le texte extrait après END_FILE à sa place sous le bloc. */
  private renderTrailingProse(
    pre: HTMLPreElement,
    wrapper: Element | null,
    text: string
  ): void {
    const anchor = wrapper || pre;
    if (!text || !anchor.parentNode) return;
    const prevBox = anchor.nextElementSibling;
    if (prevBox?.classList?.contains("gmc-assistant-trailing")) {
      prevBox.textContent = text;
      return;
    }
    const box = document.createElement("div");
    box.className = "gmc-assistant-trailing";
    box.style.margin = "8px 0";
    box.style.whiteSpace = "pre-wrap";
    box.textContent = text;
    anchor.parentNode.insertBefore(box, anchor.nextSibling);
  }

  /** Synchronise le repliage sans déclencher de boucle d'observation. */
  private setPreCollapsed(pre: HTMLPreElement, collapsed: boolean): void {
    const entries = this.preEntries.get(pre) || new Array();
    const shouldSyncText = !collapsed
      && entries.length === 1
      && Boolean(entries[0]?.code)
      && pre.getAttribute("data-gmc-merged") !== "true";
    if (shouldSyncText) {
      pre.setAttribute("data-gmc-merged", "true");
      const codeNode = pre.querySelector("code") || pre;
      codeNode.textContent = entries[0].code;
    }
    pre.classList.toggle("gmc-assistant-collapsed", collapsed);
    for (const item of entries) {
      item.wrapper?.classList.toggle("gmc-assistant-collapsed", collapsed);
      item.collapsed = collapsed;
      item.toggleBtn.textContent = collapsed ? "Afficher" : "Masquer";
    }
  }

  /** Construit le prompt demandant à l'IA de réémettre un bloc cassé. */
  private buildFixPrompt(header: string, reason: string): string {
    const bt = String.fromCharCode(96);
    return `Le bloc ${bt}${header}${bt} présente une anomalie (${reason}). `
      + "Peux-tu le renvoyer intégralement en fragments "
      + `${bt}=== FILE_PART: ${header} | k/N ===${bt} `
      + "de 65 lignes maximum avec la balise FILE en 1re ligne et "
      + `${bt}=== END_FILE ===${bt} en fin de bloc ?`;
  }

  /** Crée le bouton Corriger en 1 clic sur une ligne en erreur. */
  private createFixButton(header: string, reason: string): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-assistant-btn gmc-assistant-fix-btn";
    btn.textContent = "🔧 Corriger";
    btn.title = `Demander à l'IA de corriger (${reason})`;
    btn.addEventListener("click", (e) => {
      e?.stopPropagation?.();
      this.onRequestFix?.(this.buildFixPrompt(header, reason));
    });
    return btn;
  }
  /** Crée le bouton de copie restant vert après usage et recliquable. */
  private createCopyButton(copyKey: string, code: string): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-assistant-btn";
    btn.title = "Copier ce bloc dans le presse-papiers";
    if (this.copiedHeaders.has(copyKey)) {
      btn.textContent = "✅ Copié";
      btn.classList.add("gmc-copied-btn");
    } else {
      btn.textContent = "📋 Copier";
    }
    btn.addEventListener("click", async (e) => {
      e?.stopPropagation?.();
      const wasAlreadyCopied = this.copiedHeaders.has(copyKey);
      await navigator.clipboard?.writeText?.(code);
      this.copiedHeaders.add(copyKey);
      btn.classList.add("gmc-copied-btn");
      if (wasAlreadyCopied) {
        btn.textContent = "📋 Recopié !";
        setTimeout(() => { btn.textContent = "✅ Copié"; }, 700);
      } else {
        btn.textContent = "✅ Copié";
      }
    });
    return btn;
  }

  /** Formate le libellé de ligne selon l'état sain, long ou en erreur. */
  private formatRowLabel(
    entry: Omit<BlockEntry, "toggleBtn">,
    lines: number,
    hasSvg: boolean
  ): string {
    const svgTag = hasSvg ? " [SVG — survoler pour aperçu]" : "";
    if (entry.hasIssue) {
      return `🚨 ${entry.header}${svgTag} (${lines} lignes — ${entry.issueReason})`;
    }
    if (entry.isOversized) {
      return `⚠️ ${entry.header}${svgTag} (${lines} lignes — bloc long > 75)`;
    }
    return `${hasSvg ? "🖼️" : "📄"} ${entry.header}${svgTag} (${lines} lignes)`;
  }

  /** Construit une ligne de carte avec alerte, bouton Corriger et SVG. */
  private buildRow(
    entry: Omit<BlockEntry, "toggleBtn">,
    copyKey: string
  ): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "gmc-assistant-row";
    if (entry.hasIssue) row.classList.add("gmc-row-spilled");
    else if (entry.isOversized) row.classList.add("gmc-row-oversized");
    const lines = entry.code.split("\n").length;
    const hasSvg = this.svg.hasSvg(entry.code);
    const lbl = document.createElement("span");
    lbl.textContent = this.formatRowLabel(entry, lines, hasSvg);
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "gmc-assistant-btn";
    toggleBtn.textContent = entry.collapsed ? "Afficher" : "Masquer";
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
    if (entry.hasIssue && this.onRequestFix) {
      actions.appendChild(this.createFixButton(entry.header, entry.issueReason));
    }
    if (hasSvg) {
      this.svg.attachSvgControls(row, fullEntry.pre, actions, fullEntry.code, fullEntry.header);
    }
    actions.appendChild(this.createCopyButton(copyKey, fullEntry.code));
    row.append(lbl, actions);
    return row;
  }
  /** Actualise la couleur globale de la carte d'un tour. */
  private refreshCardStatus(card: HTMLDivElement): void {
    const hasSpill = Boolean(card.querySelector(".gmc-row-spilled"));
    const hasOver = Boolean(card.querySelector(".gmc-row-oversized"));
    card.classList.toggle("gmc-spilled", hasSpill);
    card.classList.toggle("gmc-oversized", !hasSpill && hasOver);
  }

  /** Rattache ou remplace la ligne d'un bloc dans la carte unique du tour. */
  private attachEntryToTurn(
    entry: Omit<BlockEntry, "toggleBtn">,
    copyKey: string
  ): HTMLDivElement {
    const turn = this.findTurn(entry.pre);
    let card = this.turnCards.get(turn);
    if (!card || !card.isConnected) {
      card = document.createElement("div");
      card.className = "gmc-assistant-card";
      this.turnCards.set(turn, card);
      const anchor = entry.wrapper && turn.contains(entry.wrapper) ? entry.wrapper : entry.pre;
      anchor.parentNode?.insertBefore(card, anchor);
    }
    const row = this.buildRow(entry, copyKey);
    card.appendChild(row);
    this.refreshCardStatus(card);
    return row;
  }

  /** Masque les nœuds débordés et toutes les balises END_FILE résiduelles du tour. */
  private hideSpilledNodes(pre: HTMLPreElement, nodes: Array<Element>): void {
    nodes.forEach((n) => {
      if (!n.querySelector(".gmc-assistant-card, pre")) n.classList.add("gmc-assistant-hi" +
        "dden");
      n.querySelectorAll("pre").forEach((inner) => this.hiddenBySpill.add(inner as HTMLPreElement));
    });
    const turn = this.findTurn(pre);
    for (const el of Array.from(turn.querySelectorAll("p, span, div"))) {
      if (el.closest(".gmc-assistant-card, pre")) continue;
      const lines = String(el.textContent || "").split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.length > 0 && lines.every((l) => this.spill.END_TAG_REGEX.test(l))) {
        el.classList.add("gmc-assistant-hidden");
      }
    }
  }

  /** Localise le cadre natif immédiat d'un <pre> sans englober d'autres blocs. */
  private resolveSafeWrapper(pre: HTMLPreElement): Element | null {
    const raw = this.spill.findCodeBlockWrapper(pre);
    if (!raw || raw.querySelectorAll("pre").length !== 1 || raw.querySelector(".gmc-assistant-c" +
      "ard")) {
      return null;
    }
    return raw;
  }

  /** Indique si la collecte comporte de vraies lignes de code débordées (hors END_FILE). */
  private hasRealCodeSpill(nodes: Array<Element>): boolean {
    return nodes.some((n) => {
      const lines = String(n.textContent || "").split("\n").map((l) => l.trim()).filter(Boolean);
      return lines.some((l) => !this.spill.END_TAG_REGEX.test(l));
    });
  }
  /** Parcourt le DOM, replie immédiatement et actualise les blocs en direct. */
  scan(forceSettle = false): void {
    void forceSettle;
    for (const pre of Array.from(document.querySelectorAll("pre"))) {
      if (this.hiddenBySpill.has(pre) || this.isHiddenInPage(pre)) continue;
      const raw = this.spill.extractRawCode(pre);
      const hdrInfo = this.parseHeaderInfo(raw);
      if (!hdrInfo) continue;
      const sp = this.spill.collect(pre);
      const turnTxt = String(this.findTurn(pre).textContent || "");
      const turnEnds = (turnTxt.match(/===\s*END_(?:FILE|PART)\s*===/g) || new Array()).length;
      const sig = `${raw}\x00${sp.beforeText}\x00${sp.afterText}\x00${turnEnds}`;
      if (this.preSignatures.get(pre) === sig) continue;
      this.preSignatures.set(pre, sig);

      const wasExpanded = (this.preEntries.get(pre) || new Array()).some((e) => !e.collapsed);
      (this.preRows.get(pre) || new Array()).forEach((r) => r.remove());
      this.preRows.set(pre, new Array());
      this.preEntries.set(pre, new Array());

      const turnId = this.getTurnNumericId(this.findTurn(pre));
      const complete = this.isCompleteBlock(pre, raw, sp.afterText);
      const wrapper = this.resolveSafeWrapper(pre);
      const { cleanCode, trailing } = this.splitTrailingProse(raw);
      const safeAfter = trailing ? "" : sp.afterText;
      this.hideSpilledNodes(pre, sp.nodes);
      pre.classList.toggle("gmc-assistant-collapsed", !wasExpanded);
      wrapper?.classList.toggle("gmc-assistant-collapsed", !wasExpanded);
      this.renderTrailingProse(pre, wrapper, trailing);

      const segments = this.spill.splitMergedBlocks(cleanCode);
      const hasSpill = this.hasRealCodeSpill(sp.nodes);
      const createdRows: Array<HTMLDivElement> = new Array();
      segments.forEach((seg, idx) => {
        const prefix = idx === 0 ? sp.beforeText : "";
        const suffix = idx === segments.length - 1 ? safeAfter : "";
        const code = [prefix, seg.code, suffix].filter(Boolean).join("\n");
        const isLast = idx === segments.length - 1;
        const issueReason = !complete && isLast
          ? "bloc coupé sans END_FILE"
          : hdrInfo.hasLeadingNoise && idx === 0
            ? "en-tête FILE décalé"
            : hasSpill && isLast
              ? "débordement hors bloc récupéré"
              : "";
        const lineCount = code.split("\n").length;
        const isOversized = !issueReason && lineCount > this.MAX_SAFE_LINES;
        const copyKey = `turn_${turnId}:${seg.headerName}`;
        this.budget?.recordPurgedBlock(copyKey, code.length);
        const row = this.attachEntryToTurn(
          {
            pre, wrapper, header: seg.headerName, code, collapsed: !wasExpanded,
            hasIssue: Boolean(issueReason), issueReason, isOversized,
          },
          copyKey
        );
        createdRows.push(row);
      });
      this.preRows.set(pre, createdRows);
    }
    this.svg.scanStandaloneBlocks();
  }

  /** Restaure le DOM natif, masque l'infobulle SVG et vide le cache. */
  restoreAll(): void {
    this.svg.hide();
    document.querySelectorAll(".gmc-assistant-card, .gmc-assistant-trailing").forEach((c) => c.remove());
    document.querySelectorAll(".gmc-assistant-collapsed, .gmc-assistant-hidden").forEach((el) => {
      el.classList.remove("gmc-assistant-collapsed", "gmc-assistant-hidden");
    });
    this.preSignatures = new Map();
    this.preRows = new Map();
    this.turnCards = new WeakMap();
    this.turnIds = new WeakMap();
    this.nextTurnSeq = 1;
    this.preEntries = new Map();
    this.hiddenBySpill = new WeakSet();
    this.copiedHeaders.clear();
  }
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { SiteAdapter } from "../adapters/index";
import { resolveSiteAdapter } from "../adapters/index";
import { SuiteBannerHelper } from "./suite_banner";
import { SuitePromptDetectorHelper } from "./suite_prompt_detector";

/** Élément de bloc suivi manipulé par BlockVerificationHelper. */
export interface VerifiableBlockItem {
  el: Element | null;
  headerName: string;
  verifyBtn?: HTMLButtonElement | null;
  isVerifyingSpill?: boolean;
  groupItems?: VerifiableBlockItem[] | null;
}

/** Contrat minimal de l'injecteur de chat pour la vérification des blocs. */
export interface VerifierChatTarget {
  dropFile(filename: string, content: string, autoSubmit: boolean): boolean;
  insertPrompt(
    prompt: string,
    opts: { minDelayMs?: number; maxWaitMs?: number; waitForFile?: string }
  ): boolean;
}

/** Vérification de récupération des blocs et détection du tour parent. */
export class BlockVerificationHelper {
  readonly chat: VerifierChatTarget | null;
  readonly spill: unknown;
  readonly banner: SuiteBannerHelper;
  readonly suiteDetector: SuitePromptDetectorHelper;

  constructor(chatInjector: VerifierChatTarget | null, spillDetector: unknown = null) {
    this.chat = chatInjector;
    this.spill = spillDetector;
    this.banner = new SuiteBannerHelper(chatInjector as never);
    this.suiteDetector = new SuitePromptDetectorHelper();
  }

  /** Résout l'adaptateur de plateforme IA pour l'hôte actif. */
  getSiteAdapter(): SiteAdapter {
    const h = typeof window !== "undefined"
      ? String(window.location?.hostname || "")
      : "";
    return resolveSiteAdapter(h);
  }

  /** Construit l'icône SVG de coche verte après vérification. */
  createDoneSvg(): Element {
    const ns = ["http://www", "w3", "org/2000/svg"].join(".");
    /** Crée un élément SVG avec espace de noms XML si disponible. */
    const mk = (t: string): Element => (
      typeof document.createElementNS === "function"
        ? document.createElementNS(ns, t)
        : document.createElement(t)
    );
    const svg = mk("svg");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.2");
    const poly = mk("polyline");
    poly.setAttribute("points", "20 6 9 17 4 12");
    svg.appendChild(poly);
    return svg;
  }

  /** Construit un nom de pièce jointe de repli depuis l'en-tête. */
  buildFallbackAttachmentName(headerName: string): string {
    const parts = String(headerName || "bloc.txt").split("|");
    const segs = (parts[0] || "bloc.txt").trim().split(/[\\/]/).filter(Boolean);
    const baseName = segs.pop() || "bloc.txt";
    const partIdx = parts.length > 1
      ? (parts[1] || "").split("/")[0]?.trim() || ""
      : "";
    return partIdx ? `${baseName}.part${partIdx}.txt` : `${baseName}.txt`;
  }
  /** Demande au service worker le contenu assemblé sur disque. */
  requestSavedFile(
    headerName: string,
    timeoutMs = 1400
  ): Promise<{ ok?: boolean; filename?: string; content?: string } | null> {
    return new Promise((resolve) => {
      const noRuntime = typeof chrome === "undefined"
        || !chrome.runtime?.id
        || typeof chrome.runtime.sendMessage !== "function";
      if (noRuntime) {
        resolve(null);
        return;
      }
      let settled = false;
      /** Clôture la promesse une seule fois en annulant le délai. */
      const done = (val: { ok?: boolean; filename?: string; content?: string } | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(val);
      };
      const timer = setTimeout(() => done(null), timeoutMs);
      try {
        chrome.runtime.sendMessage(
          { type: "READ_SAVED_FILE", header: headerName },
          (res) => done(chrome.runtime?.lastError ? null : (res || null))
        );
      } catch {
        done(null);
      }
    });
  }

  /** Résout le fichier assemblé sur disque ou le code combiné. */
  async resolveItemPayload(
    item: VerifiableBlockItem,
    getSingleCodeFn: (it: VerifiableBlockItem) => string
  ): Promise<{ attachName: string; attachContent: string }> {
    const combinedText = getSingleCodeFn(item);
    let attachName = this.buildFallbackAttachmentName(item.headerName);
    let attachContent = combinedText;
    const res = await this.requestSavedFile(item.headerName, 1400);
    if (res?.ok && typeof res.content === "string") {
      attachName = res.filename || attachName;
      attachContent = res.content;
    }
    return { attachName, attachContent };
  }

  /** Regroupe les blocs du tour dans verification_tour.txt. */
  async verifyGroupWithAi(
    leadItem: VerifiableBlockItem,
    members: VerifiableBlockItem[],
    getSingleCodeFn: (it: VerifiableBlockItem) => string
  ): Promise<void> {
    void leadItem;
    const sections: string[] = [];
    const headersList: string[] = [];
    const targetPaths = new Set<string>();
    for (const m of members) {
      headersList.push(m.headerName);
      targetPaths.add(String(m.headerName || "").split("|")[0]?.trim() || "");
      const resolved = await this.resolveItemPayload(m, getSingleCodeFn);
      sections.push(`=== BLOC : ${m.headerName} ===\n${resolved.attachContent}`);
    }
    const singleTarget = targetPaths.size === 1
      ? Array.from(targetPaths)[0] || ""
      : "";
    const bundleName = singleTarget
      ? `${singleTarget.replace(/[\\/]+/g, "_")}.complet.txt`
      : "verification_tour.txt";
    const bt = String.fromCharCode(96);
    const hdrJoined = headersList.join(`${bt}, ${bt}`);
    const scope = singleTarget
      ? `l'intégralité des ${members.length} parties assemblées pour `
        + `${bt}${singleTarget}${bt} (${bt}${hdrJoined}${bt})`
      : `l'ensemble des ${members.length} blocs représentés dans cette `
        + `carte (${bt}${hdrJoined}${bt})`;
    this.chat?.dropFile(bundleName, sections.join("\n\n"), false);
    const msg = `Vérification complète de récupération pour ${scope} : `
      + "voici exactement l'intégralité du contenu récupéré dans la pièce "
      + `jointe ${bt}${bundleName}${bt}. Confirme simplement si chaque `
      + "partie et l'ensemble du contenu correspondent bien à ce que tu "
      + "voulais produire.";
    this.chat?.insertPrompt(msg, {
      minDelayMs: 900,
      maxWaitMs: 4500,
      waitForFile: bundleName,
    });
  }
  /** Transmet un bloc unique ou groupé à l'IA pour contrôle. */
  async verifyWithAi(
    item: VerifiableBlockItem,
    getSingleCodeFn: (it: VerifiableBlockItem) => string
  ): Promise<void> {
    if (!item || !item.headerName || item.isVerifyingSpill) return;
    item.isVerifyingSpill = true;
    const btn = item.verifyBtn;
    if (btn) btn.disabled = true;
    try {
      const members = Array.isArray(item.groupItems) && item.groupItems.length > 1
        ? item.groupItems
        : [item];
      if (members.length > 1) {
        await this.verifyGroupWithAi(item, members, getSingleCodeFn);
      } else {
        const res = await this.resolveItemPayload(item, getSingleCodeFn);
        const bt = String.fromCharCode(96);
        this.chat?.dropFile(res.attachName, res.attachContent, false);
        const msg = `Vérification de récupération pour `
          + `${bt}${item.headerName}${bt} : voici le contenu récupéré dans `
          + `${bt}${res.attachName}${bt}. Confirme s'il correspond à ce que `
          + "tu voulais produire.";
        this.chat?.insertPrompt(msg, {
          minDelayMs: 900,
          maxWaitMs: 4500,
          waitForFile: res.attachName,
        });
      }
      if (btn) {
        btn.textContent = "";
        btn.appendChild(this.createDoneSvg());
        btn.classList.add("gmc-verified-btn");
        btn.disabled = true;
      }
    } finally {
      item.isVerifyingSpill = false;
    }
  }

  /** Remonte le DOM pour identifier le conteneur du tour parent. */
  findTurnContainer(el: Element | null): Element | null {
    if (!el) return null;
    const directSel = '.mZJni, .pWvJNd, [data-scope-id="turn"], '
      + '[data-aim-turn], model-response, .ds-markdown, .ds-message';
    const subSel = '[data-scope-id="turn"], .mZJni, .ds-markdown';
    const direct = el.closest?.(directSel);
    if (direct && direct.querySelectorAll?.(subSel).length <= 1) {
      return direct;
    }
    let curr: Element | null = el;
    let bestTurn: Element | null = null;
    let bestMulti: Element | null = null;
    const msgSel = '.mZJni, .pWvJNd, [data-container-id="main-col"], '
      + 'model-response, .conversation-container, .ds-markdown, .ds-message';
    const outerSel = `[data-scope-id="turn"], [data-aim-turn], ${msgSel}`;
    for (let depth = 0; depth < 90 && curr; depth++) {
      const tag = String(curr.tagName || "").toUpperCase();
      const stopTag = ["BODY", "HTML", "MAIN"].includes(tag);
      if (stopTag || curr.querySelector?.("rich-textarea, textarea")) break;
      if (typeof curr.querySelectorAll === "function") {
        const msgCnt = curr.querySelectorAll(msgSel).length;
        const userCnt = curr.querySelectorAll("user-query").length;
        if (msgCnt > 1 || userCnt > 1) break;
        const preCnt = curr.querySelectorAll("pre").length;
        if (preCnt > 1) bestMulti = curr;
        if (curr.matches?.(msgSel)) {
          if (preCnt > 1 || msgCnt === 0) return curr;
          bestTurn = curr;
        } else if (curr.matches?.(outerSel) && !bestTurn) {
          bestTurn = curr;
        }
        if (userCnt === 1 && preCnt > 1) return curr;
      }
      curr = curr.parentElement;
    }
    return bestTurn || bestMulti || el.parentElement || null;
  }

  /** Indique si un prompt Suite suit déjà le bloc dans le tour. */
  hasSuitePromptAfterBlock(item: { el?: Element | null } | null | undefined): boolean {
    return this.suiteDetector.hasSuitePromptAfterBlock(
      item,
      this.findTurnContainer(item?.el || null)
    );
  }

  /** Masque la bannière d'auto-envoi Suite. */
  hideSuiteBanner(): void {
    this.banner.hide();
  }

  /** Affiche la bannière temporisée d'auto-envoi Suite. */
  showSuiteBanner(delayMs: number, onCancel: () => void): void {
    this.banner.show(delayMs, onCancel);
  }
}

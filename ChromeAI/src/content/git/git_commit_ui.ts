// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { GitPushPanelTarget, GitPushReply, GitPushUiTarget } from "./git_push_ui_helper";
import { GitPushUiHelper } from "./git_push_ui_helper";

/** Instantané des coordonnées de scroll fenêtre et conteneurs. */
export interface ScrollStateSnapshot {
  winX: number;
  winY: number;
  scrollers: Array<[HTMLElement, number, number]>;
}

/** Contrat minimal de l'injecteur de chat pour l'envoi d'erreurs Git. */
export interface GitUiChatTarget {
  insertPrompt(promptText: string, autoSubmit?: boolean): boolean;
}

/** Rendu des erreurs Git, maintien de scroll et boutons post-commit. */
export class GitCommitUiHelper implements GitPushUiTarget {
  readonly chat: GitUiChatTarget | null;

  constructor(chatInjector: GitUiChatTarget | null) {
    this.chat = chatInjector;
  }

  /** Capture la position courante de scroll fenêtre et conteneurs. */
  captureScrollState(anchorEl: Element | null): ScrollStateSnapshot {
    const winX = typeof window !== "undefined" ? window.scrollX || 0 : 0;
    const winY = typeof window !== "undefined" ? window.scrollY || 0 : 0;
    const scrollers: Array<[HTMLElement, number, number]> = [];
    let curr = anchorEl as HTMLElement | null;
    while (curr && curr !== document.body && curr !== document.documentElement) {
      const scrollable = typeof curr.scrollTop === "number"
        && curr.scrollHeight > curr.clientHeight;
      if (scrollable) {
        scrollers.push([curr, curr.scrollTop, curr.scrollLeft || 0]);
      }
      curr = curr.parentElement;
    }
    return { winX, winY, scrollers };
  }

  /** Restaure immédiatement et à la frame suivante le scroll capturé. */
  restoreScrollState(snapshot: ScrollStateSnapshot | null): void {
    if (!snapshot) return;
    /** Applique les coordonnées de scroll capturées. */
    const apply = () => {
      for (const [el, top, left] of snapshot.scrollers) {
        el.scrollTop = top;
        el.scrollLeft = left;
      }
      const moved = typeof window !== "undefined"
        && typeof window.scrollTo === "function"
        && (window.scrollY !== snapshot.winY || window.scrollX !== snapshot.winX);
      if (moved) window.scrollTo(snapshot.winX, snapshot.winY);
    };
    apply();
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(apply);
  }

  /** Exécute une mutation DOM en figeant la position de scroll. */
  preserveScroll<T>(
    anchorEl: Element | null,
    mutatorFn: () => T,
    existingSnapshot: ScrollStateSnapshot | null = null
  ): T {
    const snap = existingSnapshot || this.captureScrollState(anchorEl);
    const res = mutatorFn();
    this.restoreScrollState(snap);
    return res;
  }
  /** Crée un bouton d'action pour l'encadré d'erreur Git. */
  private _makeErrorBtn(label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-git-error-btn";
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    return btn;
  }

  /** Construit le contenu interne commun aux bandeaux d'erreur Git. */
  private _populateErrorContent(
    box: HTMLElement,
    titleText: string,
    fullErrorText: string,
    onClose: (() => void) | null = null
  ): void {
    box.innerHTML = "";
    const topRow = document.createElement("div");
    topRow.className = "gmc-git-error-header";
    const titleSpan = document.createElement("span");
    titleSpan.textContent = "❌ " + titleText;
    const btnGroup = document.createElement("div");
    btnGroup.className = "gmc-git-error-actions";
    const copyBtn = this._makeErrorBtn("📋 Copier l'erreur", async () => {
      try {
        await navigator.clipboard.writeText(fullErrorText);
      } catch {}
      copyBtn.textContent = "✅ Copié !";
      setTimeout(() => {
        copyBtn.textContent = "📋 Copier l'erreur";
      }, 1400);
    });
    const askAiBtn = this._makeErrorBtn("→ Envoyer à l'IA", () => {
      const t = String.fromCharCode(96).repeat(3);
      const body = `Erreur Git (${titleText}) :\n${t}text\n${fullErrorText}\n${t}\n`;
      if (this.chat) this.chat.insertPrompt(body, true);
    });
    btnGroup.append(copyBtn, askAiBtn);
    if (typeof onClose === "function") {
      btnGroup.appendChild(this._makeErrorBtn("Fermer", onClose));
    }
    topRow.append(titleSpan, btnGroup);
    const pre = document.createElement("pre");
    pre.className = "gmc-git-error-detail";
    pre.textContent = String(fullErrorText || "Erreur inconnue.");
    box.append(topRow, pre);
  }

  /** Affiche un bandeau d'erreur Git en tête du conteneur avec copie et IA. */
  renderErrorBox(
    bar: HTMLElement,
    titleText: string,
    fullErrorText: string,
    existingSnapshot: ScrollStateSnapshot | null = null
  ): void {
    this.preserveScroll(
      bar,
      () => {
        let box = bar.querySelector<HTMLElement>(".gmc-git-error-box");
        if (!box) {
          box = document.createElement("div");
          box.className = "gmc-git-error-box";
          if (typeof bar.insertBefore === "function" && bar.firstChild) {
            bar.insertBefore(box, bar.firstChild);
          } else {
            bar.appendChild(box);
          }
        }
        this._populateErrorContent(box, titleText, fullErrorText);
      },
      existingSnapshot
    );
  }

  /** Ferme la bannière haute d'erreur Git si elle est affichée. */
  removeTopErrorBanner(): void {
    if (typeof document !== "undefined") {
      document.querySelectorAll?.(".gmc-git-top-banner")?.forEach?.((el) => el.remove?.());
    }
  }

  /** Affiche une bannière d'erreur Git fixe tout en haut de l'écran. */
  showTopErrorBanner(titleText: string, fullErrorText: string): void {
    if (typeof document === "undefined" || !document.body?.appendChild) return;
    this.removeTopErrorBanner();
    const banner = document.createElement("div");
    banner.className = "gmc-git-error-box gmc-git-top-banner";
    this._populateErrorContent(banner, titleText, fullErrorText, () => banner.remove());
    document.body.appendChild(banner);
  }
  /** Envoie un message au service worker avec timeout et garde. */
  sendRuntimeSafe<T = GitPushReply>(
    payload: Record<string, unknown>,
    onDone: (res: T) => void,
    timeoutMs = 20000
  ): void {
    if (!chrome.runtime?.id) {
      onDone({ ok: false, error: "Extension rechargée : actualisez (F5)." } as T);
      return;
    }
    let settled = false;
    /** Termine la requête une seule fois et annule le minuteur. */
    const finish = (res: T) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      onDone(res);
    };
    const secs = Math.round(timeoutMs / 1000);
    const timer = setTimeout(() => {
      finish({ ok: false, error: `Délai (${secs}s).` } as T);
    }, timeoutMs);
    try {
      chrome.runtime.sendMessage(payload, (res) => {
        const err = chrome.runtime?.lastError?.message;
        const fallback = (res || { ok: false, error: "Vide." }) as T;
        finish(err ? ({ ok: false, error: err } as T) : fallback);
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Contexte invalidé (F5).";
      finish({ ok: false, error: msg } as T);
    }
  }

  /** Construit l'URL d'une nouvelle conversation vierge. */
  buildFreshChatUrl(currentHref: string): string {
    const url = new URL(currentHref);
    url.hash = "";
    const dsRoot = ["deepseek", "com"].join(".");
    const isGoogleSearch = !url.hostname.includes(dsRoot)
      && url.pathname.startsWith("/search");
    if (isGoogleSearch) {
      const udm = url.searchParams.get("udm") || "50";
      const hl = url.searchParams.get("hl");
      url.search = `?udm=${encodeURIComponent(udm)}`
        + (hl ? `&hl=${encodeURIComponent(hl)}` : "");
      return url.toString();
    }
    url.pathname = "/";
    url.search = "";
    return url.toString();
  }

  /** Formate la date locale au format AAAA-MM-JJ HH:MM. */
  formatSessionTimestamp(dateObj = new Date()): string {
    /** Formate un entier sur deux chiffres. */
    const pad = (n: number) => String(n).padStart(2, "0");
    const day = `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}`
      + `-${pad(dateObj.getDate())}`;
    return `${day} ${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
  }

  /** Construit le prompt demandant la mise à jour du journal IA. */
  buildAiJournalPrompt(): string {
    const stamp = this.formatSessionTimestamp(new Date());
    const host = typeof window !== "undefined"
      ? String(window.location?.hostname || "web")
      : "web";
    const bt = String.fromCharCode(96);
    return [
      `Mets à jour ${bt}JOURNAL_REORIENTATIONS_IA.md${bt} `
        + `pour la session **${stamp}** (interface : ${host}).`,
      "1. Respecte strictement le gabarit de JOURNAL_INSTRUCTIONS_IA.md.",
      "2. Utilise uniquement les 8 étiquettes d'écarts autorisées.",
      "3. Place la session tout en haut sous l'en-tête (sans tableau).",
    ].join("\n");
  }

  /** Envoie automatiquement la demande de mise à jour du journal. */
  triggerAiJournalUpdate(): boolean {
    if (!this.chat?.insertPrompt) return false;
    return Boolean(this.chat.insertPrompt(this.buildAiJournalPrompt(), true));
  }

  /** Crée le bouton ouvrant un nouveau chat vierge avec export. */
  createFreshExportButton(): HTMLButtonElement {
    return GitPushUiHelper.createFreshExportButton(this);
  }

  /** Traite le résultat de la requête GIT_PUSH et met à jour la barre. */
  _handlePushResult(
    bar: HTMLElement,
    pushBtn: HTMLButtonElement,
    manager: GitPushPanelTarget,
    res: GitPushReply | undefined
  ): Promise<void> {
    return GitPushUiHelper.handlePushResult(this, bar, pushBtn, manager, res);
  }

  /** Crée le bouton d'envoi de la branche courante vers origin. */
  createPushButton(
    bar: HTMLElement,
    manager: GitPushPanelTarget
  ): HTMLButtonElement {
    return GitPushUiHelper.createPushButton(this, bar, manager);
  }
}

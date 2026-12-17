// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { ExportChunk } from "./export_prompt_helper";
import type { ExportMenuManager } from "./export_menu";

/** Lot d'export enrichi du mode et des sous-dossiers demandés. */
export interface PendingExportChunk extends ExportChunk {
  mode: string;
  subpaths: string[];
}

/** Options d'injection de dépendances de ExportChunkSenderManager. */
export interface ExportChunkSenderOptions {
  chatInjector: {
    dropFile: (filename: string, content: string, autoSubmit: boolean) => boolean;
    insertPrompt: (
      prompt: string,
      opts: {
        minDelayMs?: number;
        maxWaitMs?: number;
        waitForFile?: string;
        expectedPrompt?: string;
      } | boolean
    ) => boolean;
    findChatInputElement?: () => Element | null;
  };
  exportMenu: ExportMenuManager | null;
  tokenBudget: {
    recordPayload: (text: string, explicitTokens?: number) => void;
  } | null;
  sendBgMessage: (
    msg: Record<string, unknown>,
    cb: (res?: ExportProjectReply) => void
  ) => void;
  setBtnState: (
    btn: HTMLButtonElement | null,
    state: string | null,
    label: string
  ) => void;
  exportBtn: HTMLButtonElement | null;
  getWatcherState: () => {
    running?: boolean;
    hasExporter?: boolean;
    activeProject?: string;
  } | null;
  isRuntimeAlive: () => boolean;
  onUpdate: () => void;
}

/** Réponse HTTP/SW retournée par EXPORT_PROJECT. */
export interface ExportProjectReply {
  ok?: boolean;
  error?: string;
  filename?: string;
  content?: string;
  file_count?: number;
  estimated_tokens?: number;
}

/**
 * Découpage, file d'envoi séquentiel et déclenchement différé des exports.
 */
export class ExportChunkSenderManager {
  readonly chat: ExportChunkSenderOptions["chatInjector"];
  readonly exportMenu: ExportMenuManager | null;
  readonly tokenBudget: ExportChunkSenderOptions["tokenBudget"];
  readonly sendBgMessage: ExportChunkSenderOptions["sendBgMessage"];
  readonly setBtnState: ExportChunkSenderOptions["setBtnState"];
  readonly exportBtn: HTMLButtonElement | null;
  readonly getWatcherState: ExportChunkSenderOptions["getWatcherState"];
  readonly isRuntimeAlive: ExportChunkSenderOptions["isRuntimeAlive"];
  readonly onUpdate: () => void;

  pendingChunks: PendingExportChunk[] = [];
  lastAckedPart = 0;
  autoChunkTimer: ReturnType<typeof setTimeout> | null = null;
  badgeTimer: ReturnType<typeof setTimeout> | null = null;
  isTriggeringFresh = false;

  constructor(options: ExportChunkSenderOptions) {
    this.chat = options.chatInjector;
    this.exportMenu = options.exportMenu;
    this.tokenBudget = options.tokenBudget;
    this.sendBgMessage = options.sendBgMessage;
    this.setBtnState = options.setBtnState;
    this.exportBtn = options.exportBtn;
    this.getWatcherState = options.getWatcherState;
    this.isRuntimeAlive = options.isRuntimeAlive;
    this.onUpdate = options.onUpdate;
  }

  /** Annule les minuteurs actifs en cas d'invalidation. */
  dispose(): void {
    if (this.autoChunkTimer) {
      clearTimeout(this.autoChunkTimer);
      this.autoChunkTimer = null;
    }
    if (this.badgeTimer) {
      clearTimeout(this.badgeTimer);
      this.badgeTimer = null;
    }
  }

  /** Retourne le prochain lot en attente d'envoi ou null. */
  peekNextChunk(): PendingExportChunk | null {
    return this.pendingChunks.length === 0 ? null : (this.pendingChunks[0] || null);
  }
  /** Envoie immédiatement le prochain lot d'export dans le chat. */
  sendNextChunk(): boolean {
    if (this.autoChunkTimer) {
      clearTimeout(this.autoChunkTimer);
      this.autoChunkTimer = null;
    }
    if (!this.isRuntimeAlive() || this.pendingChunks.length === 0) return false;
    const item = this.pendingChunks.shift()!;
    const prompt = this.exportMenu
      ? this.exportMenu.buildExportPrompt(
        item.mode,
        item.filename,
        item.fileCount,
        item.tokens,
        item.subpaths,
        item
      )
      : "Fichier joint (" + item.filename + ") :";
    this.tokenBudget?.recordPayload(
      item.content + "\n" + prompt,
      Number(item.tokens || 0)
    );
    this.chat.dropFile(item.filename, item.content, false);
    this.chat.insertPrompt(prompt, {
      minDelayMs: 1600,
      maxWaitMs: 12000,
      waitForFile: item.filename,
      expectedPrompt: prompt,
    });
    this.onUpdate();
    return true;
  }

  /** Détecte la confirmation « Lot k/N reçu » de l'IA. */
  checkAutoNextChunk(): void {
    const idle = !this.isRuntimeAlive()
      || this.pendingChunks.length === 0
      || Boolean(this.autoChunkTimer);
    if (idle) return;
    const nextItem = this.pendingChunks[0]!;
    const expectedAckPart = nextItem.part - 1;
    if (expectedAckPart < 1 || this.lastAckedPart >= expectedAckPart) return;
    const ackRe = new RegExp(
      "Lot\\s+" + expectedAckPart + "\\s*/\\s*" + nextItem.totalParts + "\\s+re[çc]u",
      "i"
    );
    const turnSel = ".ds-markdown, .ds-message, model-response, message-content";
    const turns = Array.from(document.querySelectorAll(turnSel)).slice(-3);
    const hasAck = turns.some((node) => {
      const txt = String(node.textContent || "");
      return ackRe.test(txt) && !txt.includes("Réponds simplement");
    });
    if (!hasAck) return;
    this.lastAckedPart = expectedAckPart;
    this.autoChunkTimer = setTimeout(() => {
      this.autoChunkTimer = null;
      this.sendNextChunk();
    }, 900);
  }

  /** Affiche temporairement un badge de statut sur le bouton Exporter. */
  flashExportBadge(
    state: string,
    label: string,
    delayMs: number,
    detailTitle = ""
  ): void {
    this.setBtnState(this.exportBtn, state, label);
    if (this.exportBtn && detailTitle) this.exportBtn.title = detailTitle;
    this.badgeTimer = setTimeout(() => {
      this.badgeTimer = null;
      this.setBtnState(this.exportBtn, null, "📦 Exporter le projet");
      if (this.exportBtn) {
        this.exportBtn.title = "Exporter le projet vers le chat";
      }
    }, delayMs);
  }

  /** Construit les boutons d'action de la popin d'erreur d'export. */
  private _buildExportErrorActions(
    panel: HTMLDivElement,
    detailText: string
  ): HTMLDivElement {
    const actions = document.createElement("div");
    actions.className = "gmc-git-panel-actions";
    const copyBtn = Object.assign(document.createElement("button"), {
      type: "button",
      className: "gmc-git-btn-verify",
      textContent: "📋 Copier l'erreur",
    });
    copyBtn.addEventListener("click", async (e) => {
      e?.stopPropagation?.();
      try {
        await navigator.clipboard.writeText(detailText);
      } catch {}
      copyBtn.textContent = "✅ Copié !";
    });
    const askBtn = Object.assign(document.createElement("button"), {
      type: "button",
      className: "gmc-git-btn-validate",
      textContent: "→ Envoyer à l'IA",
    });
    askBtn.addEventListener("click", (e) => {
      e?.stopPropagation?.();
      const ticks = String.fromCharCode(96).repeat(3);
      const prompt = [
        "Erreur lors de l'export du projet :",
        `${ticks}text`,
        detailText,
        ticks,
        "Peux-tu analyser et corriger ce problème ?",
      ].join("\n");
      this.tokenBudget?.recordPayload?.(prompt);
      this.chat?.insertPrompt?.(prompt, true);
      panel.remove();
    });
    const closeBtn = Object.assign(document.createElement("button"), {
      type: "button",
      className: "gmc-git-btn-close",
      textContent: "Fermer",
    });
    closeBtn.addEventListener("click", (e) => {
      e?.stopPropagation?.();
      panel.remove();
    });
    actions.append(copyBtn, askBtn, closeBtn);
    return actions;
  }
  /** Affiche une fenêtre mobile détaillant l'échec d'export. */
  showExportErrorDialog(detailText: string): void {
    if (typeof document === "undefined" || !document.body?.appendChild) return;
    document.querySelector?.(".gmc-export-error-panel")?.remove?.();
    const panel = document.createElement("div");
    panel.className = "gmc-git-panel gmc-start-error-panel gmc-export-error-panel";
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    header.textContent = "❌ Échec de l'export du projet";
    const body = document.createElement("div");
    body.className = "gmc-git-panel-list";
    const pre = document.createElement("pre");
    pre.className = "gmc-test-output-pre";
    pre.textContent = detailText;
    body.appendChild(pre);
    panel.append(header, body, this._buildExportErrorActions(panel, detailText));
    document.body.appendChild(panel);
    const drag = (window as unknown as {
      GmcPanelDragHelper?: { attach?: (p: HTMLElement, h: HTMLElement, k: string) => void };
    }).GmcPanelDragHelper;
    drag?.attach?.(panel, header, "export_error_panel");
  }

  /** Traite la réponse de EXPORT_PROJECT et planifie l'envoi des lots. */
  handleExportResponse(
    res: ExportProjectReply | undefined,
    mode: string,
    subpaths: string[]
  ): void {
    if (!this.isRuntimeAlive()) return;
    if (this.exportBtn) this.exportBtn.disabled = false;
    if (!res?.ok || !res.content) {
      const fallbackErr = !res?.ok
        ? "Erreur export inconnue."
        : "Archive d'export vide (0 fichier exporté).";
      const detail = String(res?.error || fallbackErr).trim();
      console.error("[ChromeAI] Échec export :", detail);
      this.flashExportBadge("fail", "❌ Erreur export", 5000, detail);
      this.showExportErrorDialog(detail);
      return;
    }
    const fname = res.filename || "project_export.txt";
    const chunks: ExportChunk[] = this.exportMenu
      ? this.exportMenu.splitExportIntoChunks(res.content, fname)
      : [{
        filename: fname,
        content: res.content,
        tokens: Number(res.estimated_tokens || 0),
        fileCount: Number(res.file_count || 0),
        part: 1,
        totalParts: 1,
      }];
    this.lastAckedPart = 0;
    this.pendingChunks = chunks.map((c) => ({ ...c, mode, subpaths }));
    this.sendNextChunk();
    const badgeTxt = chunks.length > 1
      ? "✅ Lot 1/" + chunks.length
      : "✅ Exporté";
    this.flashExportBadge("pass", badgeTxt, 2400);
    this.onUpdate();
  }

  /** Déclenche l'export du projet actif et découpe le résultat en lots. */
  triggerProjectExport(
    mode = "full",
    subpaths: string[] = [],
    extras?: string[]
  ): void {
    if (!this.isRuntimeAlive() || !this.exportBtn || this.exportBtn.disabled) {
      return;
    }
    this.exportBtn.disabled = true;
    this.setBtnState(this.exportBtn, "running", "⏳ Export...");
    if (this.badgeTimer) {
      clearTimeout(this.badgeTimer);
      this.badgeTimer = null;
    }
    const activeProj = String(this.getWatcherState?.()?.activeProject || "").trim();
    const extraObj = Array.isArray(extras) ? { extras } : {};
    this.sendBgMessage(
      { type: "EXPORT_PROJECT", project: activeProj, mode, subpaths, ...extraObj },
      (res) => this.handleExportResponse(res, mode, subpaths)
    );
  }

  /** Déclenche un export complet après ouverture d'un nouveau chat. */
  checkPendingFreshExport(): void {
    const state = this.getWatcherState();
    const blocked = !this.isRuntimeAlive()
      || this.isTriggeringFresh
      || !state?.running
      || !state?.hasExporter
      || !chrome.storage?.local?.get;
    if (blocked) return;
    try {
      chrome.storage.local.get("pendingFreshExportAt", (res) => {
        if (!this.isRuntimeAlive() || chrome.runtime?.lastError) return;
        const ts = Number(res?.pendingFreshExportAt || 0);
        const expired = !ts || Date.now() - ts > 120000;
        if (expired || !this.chat.findChatInputElement?.()) return;
        this.isTriggeringFresh = true;
        chrome.storage.local.remove?.("pendingFreshExportAt");
        setTimeout(() => {
          this.isTriggeringFresh = false;
          this.triggerProjectExport("full", []);
        }, 450);
      });
    } catch {}
  }
}

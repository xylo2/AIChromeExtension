// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Découpage, file d'envoi séquentiel et déclenchement différé des exports projet.
 */
class ExportChunkSenderManager {
  /** Initialise les dépendances d'injection, de budget et d'état du watcher. */
  constructor(options) {
    this.chat = options.chatInjector;
    this.exportMenu = options.exportMenu;
    this.tokenBudget = options.tokenBudget;
    this.sendBgMessage = options.sendBgMessage;
    this.setBtnState = options.setBtnState;
    this.exportBtn = options.exportBtn;
    this.getWatcherState = options.getWatcherState;
    this.isRuntimeAlive = options.isRuntimeAlive;
    this.onUpdate = options.onUpdate;
    this.pendingChunks = [];
    this.lastAckedPart = 0;
    this.autoChunkTimer = null;
    this.badgeTimer = null;
    this.isTriggeringFresh = false;
  }

  /** Annule les minuteurs actifs en cas d'invalidation de l'extension. */
  dispose() {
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
  peekNextChunk() {
    if (this.pendingChunks.length === 0) {
      return null;
    }
    return this.pendingChunks.at(0);
  }
  /** Envoie immédiatement le prochain lot d'export dans le chat. */
  sendNextChunk() {
    if (this.autoChunkTimer) {
      clearTimeout(this.autoChunkTimer);
      this.autoChunkTimer = null;
    }
    if (!this.isRuntimeAlive() || this.pendingChunks.length === 0) {
      return false;
    }
    const item = this.pendingChunks.shift();
    const prompt = this.exportMenu
      ? this.exportMenu.buildExportPrompt(
          item.mode, item.filename, item.fileCount, item.tokens, item.subpaths, item
        )
      : "Fichier joint (" + item.filename + ") :";
    this.tokenBudget?.recordPayload(item.content + "\n" + prompt, Number(item.tokens || 0));
    this.chat.dropFile(item.filename, item.content, false);
    this.chat.insertPrompt(prompt, {
      minDelayMs: 1600,
      maxWaitMs: 7000,
      waitForFile: item.filename
    });
    this.onUpdate();
    return true;
  }

  /** Détecte la confirmation « Lot k/N reçu » de l'IA et planifie l'envoi suivant. */
  checkAutoNextChunk() {
    if (!this.isRuntimeAlive() || this.pendingChunks.length === 0 || this.autoChunkTimer) {
      return;
    }
    const nextItem = this.pendingChunks.at(0);
    const expectedAckPart = nextItem.part - 1;
    if (expectedAckPart < 1 || this.lastAckedPart >= expectedAckPart) {
      return;
    }
    const ackRe = new RegExp("Lot\\s+" + expectedAckPart + "\\s*/\\s*" + nextItem.totalParts + "\\s+re[çc]u", "i");
    const turns = Array.from(document.querySelectorAll(".ds-markdown, .ds-message, model-response, message-content")).slice(-3);
    const hasAck = turns.some((node) => {
      const txt = String(node.textContent || "");
      return ackRe.test(txt) && !txt.includes("Réponds simplement");
    });
    if (!hasAck) {
      return;
    }
    this.lastAckedPart = expectedAckPart;
    this.autoChunkTimer = setTimeout(() => {
      this.autoChunkTimer = null;
      this.sendNextChunk();
    }, 900);
  }

  /** Déclenche l'export du projet et découpe le résultat en lots si nécessaire. */
  triggerProjectExport(mode = "full", subpaths = []) {
    if (!this.isRuntimeAlive() || !this.exportBtn || this.exportBtn.disabled) {
      return;
    }
    this.exportBtn.disabled = true;
    this.setBtnState(this.exportBtn, "running", "⏳ Export...");
    if (this.badgeTimer) {
      clearTimeout(this.badgeTimer);
      this.badgeTimer = null;
    }
    this.sendBgMessage({ type: "EXPORT_PROJECT", mode, subpaths }, (res) => {
      if (!this.isRuntimeAlive()) {
        return;
      }
      this.exportBtn.disabled = false;
      if (!res?.ok || !res.content) {
        this.setBtnState(this.exportBtn, "fail", "❌ Erreur export");
        this.badgeTimer = setTimeout(() => {
          this.badgeTimer = null;
          this.setBtnState(this.exportBtn, null, "📦 Exporter");
        }, 2500);
        return;
      }
      const fname = res.filename || "project_export.txt";
      const chunks = (this.exportMenu && this.exportMenu.isDeepSeekHost())
        ? this.exportMenu.splitExportIntoChunks(res.content, fname)
        : [{ filename: fname, content: res.content, tokens: Number(res.estimated_tokens || 0), fileCount: res.file_count, part: 1, totalParts: 1 }];
      this.lastAckedPart = 0;
      this.pendingChunks = chunks.map((c) => ({ ...c, mode, subpaths }));
      this.sendNextChunk();
      this.setBtnState(this.exportBtn, "pass", chunks.length > 1 ? "✅ Lot 1/" + chunks.length : "✅ Exporté");
      this.badgeTimer = setTimeout(() => {
        this.badgeTimer = null;
        this.setBtnState(this.exportBtn, null, "📦 Exporter");
      }, 2400);
      this.onUpdate();
    });
  }

  /** Déclenche automatiquement un export complet après ouverture d'un nouveau chat. */
  checkPendingFreshExport() {
    const state = this.getWatcherState();
    if (!this.isRuntimeAlive() || this.isTriggeringFresh || !state?.running || !state?.hasExporter) {
      return;
    }
    if (!chrome.storage?.local?.get) {
      return;
    }
    try {
      chrome.storage.local.get("pendingFreshExportAt", (res) => {
        if (!this.isRuntimeAlive() || chrome.runtime?.lastError) {
          return;
        }
        const ts = Number(res?.pendingFreshExportAt || 0);
        if (!ts || (Date.now() - ts) > 120000 || !this.chat.findChatInputElement()) {
          return;
        }
        this.isTriggeringFresh = true;
        chrome.storage.local.remove?.("pendingFreshExportAt");
        setTimeout(() => {
          this.isTriggeringFresh = false;
          this.triggerProjectExport("full", []);
        }, 450);
      });
    } catch (_err) {}
  }
}
window.GmcExportChunkSenderManager = ExportChunkSenderManager;

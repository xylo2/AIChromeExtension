// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { resolveSiteAdapter } from "../adapters/index";
import type { BudgetStorageTarget } from "./token_budget_storage";
import { TokenBudgetStorageHelper } from "./token_budget_storage";

/** État persisté du budget de tokens d'une conversation. */
export interface TokenBudgetState {
  promptTokens: number;
  purgedTokens: number;
  turnCount: number;
  purgedBlockIds: string[];
  manualAttachmentIds: string[];
  updatedAt: number;
}

/** Présentation visuelle de la pastille de consommation de tokens. */
export interface TokenBadgeState {
  level: "pass" | "warn" | "fail";
  label: string;
  title: string;
}

/** Suivi monotone de la consommation de contexte par conversation. */
export class TokenBudgetManager implements BudgetStorageTarget {
  readonly STORAGE_KEY = "gmcTokenBudgetsByConv";
  readonly PENDING_EXPORT_KEY = "gmcPendingExportTokens";
  readonly WARN_RATIO = 0.4;
  readonly DANGER_RATIO = 0.7;
  readonly CHARS_PER_TOKEN = 3.5;
  readonly BASE_SYSTEM_OVERHEAD = 1800;

  sessionStartTs = Date.now();
  currentKey = "";
  lastDomScanAt = 0;
  cachedDomTokens = 0;
  readonly storageHelper: TokenBudgetStorageHelper;
  state: TokenBudgetState = {
    promptTokens: 0,
    purgedTokens: 0,
    turnCount: 0,
    purgedBlockIds: [],
    manualAttachmentIds: [],
    updatedAt: Date.now(),
  };

  constructor() {
    this.storageHelper = new TokenBudgetStorageHelper(
      this.STORAGE_KEY,
      this.PENDING_EXPORT_KEY
    );
  }

  /** Résout dynamiquement l'adaptateur de plateforme pour l'hôte actif. */
  getSiteAdapter() {
    const host = typeof window !== "undefined"
      ? String(window.location?.hostname || "").toLowerCase()
      : "";
    return resolveSiteAdapter(host);
  }
  /** Indique si la page active est hébergée sur DeepSeek (contexte 128k). */
  isDeepSeekContext(): boolean {
    return this.getSiteAdapter().id === "deepseek";
  }

  /** Retourne le plafond maximal de contexte selon l'hôte actif. */
  getMaxContextTokens(): number {
    return this.getSiteAdapter().maxContextTokens;
  }

  /** Extrait un identifiant stable pour la conversation courante. */
  getConversationKey(): string {
    if (typeof window === "undefined" || !window.location) return "default";
    const href = String(window.location.href || "");
    const dsRoot = ["deepseek", "com"].join(".");
    const dsRe = new RegExp(`chat\\.${dsRoot.replace(".", "\\.")}/a/chat/s/([^/?#]+)`, "i");
    const mDs = href.match(dsRe);
    if (mDs) return `deepseek:${mDs[1]}`;
    const mId = href.match(/[?&#](?:t|thread|cid|id)=([^&#]+)/i);
    if (mId) return `conv:${mId[1]}`;
    const path = String(window.location.pathname || "/").replace(/\/+$/, "") || "/";
    if (path !== "/" && path !== "/search") {
      return `path:${window.location.host}${path}`;
    }
    return `session:${window.location.host}${path}#session_${this.sessionStartTs}`;
  }

  /** Estime le nombre de tokens d'un texte ou d'un payload. */
  estimateTokens(text: string): number {
    const clean = String(text || "");
    return clean ? Math.max(1, Math.ceil(clean.length / this.CHARS_PER_TOKEN)) : 0;
  }

  /** Compte le nombre de messages visibles dans le fil de discussion. */
  getConversationTurnCount(): number {
    if (typeof document?.querySelectorAll !== "function") return 0;
    return document.querySelectorAll(this.getSiteAdapter().turnSelector).length;
  }

  /** Estime les tokens des messages présents dans le DOM (throttlé). */
  estimateConversationDomTokens(force = false): number {
    if (typeof document?.querySelectorAll !== "function") return 0;
    const now = Date.now();
    const isFresh = !force
      && this.cachedDomTokens > 0
      && now - this.lastDomScanAt < 1500;
    if (isFresh) return this.cachedDomTokens;
    this.lastDomScanAt = now;
    const nodes = document.querySelectorAll(this.getSiteAdapter().turnSelector);
    if (!nodes || nodes.length === 0) {
      this.cachedDomTokens = 0;
      return 0;
    }
    let totalChars = 0;
    for (const node of Array.from(nodes)) {
      totalChars += String(node.textContent || "").length;
    }
    this.cachedDomTokens = totalChars > 0 ? Math.ceil(totalChars / 4) : 0;
    return this.cachedDomTokens;
  }
  /** Retourne le total estimé de tokens consommés dans la conversation. */
  getTotalTokens(): number {
    const effectiveTurns = Math.max(
      this.state.turnCount,
      this.getConversationTurnCount()
    );
    const tracked = this.state.promptTokens
      + this.state.purgedTokens
      + effectiveTurns * 420;
    const dynamic = Math.max(tracked, this.estimateConversationDomTokens());
    return dynamic > 0 ? this.BASE_SYSTEM_OVERHEAD + dynamic : 0;
  }

  /** Retourne l'estimation DOM directe ou le total cumulé. */
  getTotalEstimatedTokens(): number {
    return this.estimateConversationDomTokens() || this.getTotalTokens();
  }

  /** Retourne le ratio d'utilisation du contexte entre 0 et 1+. */
  getUsageRatio(): number {
    return this.getTotalTokens() / this.getMaxContextTokens();
  }

  /** Conseille le mode d'export optimal selon la saturation du contexte. */
  getRecommendedExportMode(): "skeleton" | "full" {
    return this.getUsageRatio() >= this.WARN_RATIO ? "skeleton" : "full";
  }

  /** Indique si un export volumineux nécessite une confirmation. */
  shouldConfirmHeavyExport(estimatedTokens: number): boolean {
    const est = Number(estimatedTokens || 0);
    const maxTok = this.getMaxContextTokens();
    if (est <= 0 || maxTok <= 0 || est < maxTok * 0.1) return false;
    return (this.getTotalTokens() + est) / maxTok >= this.DANGER_RATIO;
  }

  /** Formate un compteur de tokens lisible (ex: 42.5k, 1.0M). */
  formatCompactNumber(n: number): string {
    if (n >= 1000000) return `${(n / 1000000).toFixed(2).replace(/\.00$/, "")}M`;
    if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
    return String(Math.round(n));
  }

  /** Construit l'info-bulle détaillée de la pastille de budget. */
  formatTooltip(usedStr: string, maxStr: string, pct: number): string {
    const promptStr = this.formatCompactNumber(this.state.promptTokens);
    const purgedStr = this.formatCompactNumber(this.state.purgedTokens);
    return [
      `Contexte estimé : ~${usedStr} / ${maxStr} tok (${pct}%)`,
      `• Prompts / exports : ~${promptStr}`,
      `• Réponses / blocs : ~${purgedStr}`,
      "Cliquer pour demander à l'IA si cette estimation est correcte.",
    ].join("\n");
  }
  /** Produit l'état visuel de la pastille de budget. */
  formatBadgeState(): TokenBadgeState {
    const maxTok = this.getMaxContextTokens();
    const total = this.getTotalTokens();
    const ratio = this.getUsageRatio();
    const pct = Math.min(999, Math.round(ratio * 100));
    const usedStr = this.formatCompactNumber(total);
    const maxStr = this.formatCompactNumber(maxTok);
    const detail = this.formatTooltip(usedStr, maxStr, pct);
    if (ratio >= this.DANGER_RATIO) {
      return {
        level: "fail",
        label: `🔴 ~${usedStr} / ${maxStr} tok (${pct}%)`,
        title: `${detail}\n⚠️ Seuil critique atteint : ouvre un Nouveau chat !`,
      };
    }
    if (ratio >= this.WARN_RATIO) {
      return {
        level: "warn",
        label: `🟠 ~${usedStr} / ${maxStr} tok (${pct}%)`,
        title: `${detail}\n⚠️ Contexte élevé : pense à ouvrir un Nouveau chat bientôt.`,
      };
    }
    return { level: "pass", label: `📊 ~${usedStr} / ${maxStr} tok`, title: detail };
  }

  /** Construit le message envoyé à l'IA pour vérifier l'estimation. */
  buildVerificationPrompt(): string {
    const maxTok = this.getMaxContextTokens();
    const total = this.getTotalTokens();
    const pct = Math.min(999, Math.round(this.getUsageRatio() * 100));
    const totStr = this.formatCompactNumber(total);
    const maxStr = this.formatCompactNumber(maxTok);
    const pStr = this.formatCompactNumber(this.state.promptTokens);
    const rStr = this.formatCompactNumber(this.state.purgedTokens);
    return "Vérification de la jauge de contexte de notre discussion : "
      + `mon extension estime actuellement la consommation à **~${totStr} / `
      + `${maxStr} tokens (${pct}%)** (dont ~${pStr} pour mes prompts/exports `
      + `et ~${rStr} pour tes réponses/blocs de code).\n`
      + "Peux-tu me confirmer si cette estimation te semble cohérente "
      + "avec la taille réelle de notre contexte actuel ?";
  }

  /** Synchronise l'état de la conversation depuis chrome.storage.local. */
  syncFromStorage(onDone: (st: TokenBudgetState) => void = () => {}): void {
    this.storageHelper.syncFromStorage(this, onDone);
  }

  /** Enregistre l'état de la conversation courante dans storage. */
  persist(obsoleteKeyToDelete = ""): void {
    this.storageHelper.persist(this, obsoleteKeyToDelete);
  }
  /** Enregistre un envoi utilisateur (prompt, export, diff ou rapport). */
  recordPayload(text: string): void {
    const est = this.estimateTokens(text);
    if (est > 0) {
      this.state.promptTokens += est;
      this.state.turnCount += 1;
      this.persist();
    }
  }

  /** Enregistre une pièce jointe ajoutée manuellement (dédupliquée). */
  recordManualAttachment(attachId: string, byteSize = 0): void {
    const key = String(attachId || "").trim();
    if (!key) return;
    if (!Array.isArray(this.state.manualAttachmentIds)) {
      this.state.manualAttachmentIds = [];
    }
    if (this.state.manualAttachmentIds.includes(key)) return;
    this.state.manualAttachmentIds.push(key);
    const added = byteSize > 0
      ? Math.max(1, Math.ceil(Number(byteSize) / this.CHARS_PER_TOKEN))
      : 450;
    this.state.promptTokens += added;
    this.persist();
  }

  /** Enregistre un export juste avant l'ouverture d'un nouveau chat. */
  recordPendingFreshExport(text: string): void {
    const est = this.estimateTokens(text);
    if (est > 0 && chrome?.storage?.local?.set) {
      chrome.storage.local.set({
        [this.PENDING_EXPORT_KEY]: { tokens: est, ts: Date.now() },
      });
    }
  }

  /** Enregistre la taille d'un bloc de réponse purgé (dédupliqué). */
  recordPurgedBlock(blockId: string, charLength: number): void {
    const est = Math.max(1, Math.ceil(Number(charLength || 0) / this.CHARS_PER_TOKEN));
    if (est <= 0 || (blockId && this.state.purgedBlockIds.includes(blockId))) {
      return;
    }
    if (blockId) this.state.purgedBlockIds.push(blockId);
    this.state.purgedTokens += est;
    this.persist();
  }

  /** Réinitialise explicitement le compteur de la conversation active. */
  reset(): void {
    this.state = {
      promptTokens: 0,
      purgedTokens: 0,
      turnCount: 0,
      purgedBlockIds: [],
      manualAttachmentIds: [],
      updatedAt: Date.now(),
    };
    if (!chrome?.storage?.local?.get) return;
    const key = this.currentKey || this.getConversationKey();
    chrome.storage.local.get(this.STORAGE_KEY, (res) => {
      const existing = (res?.[this.STORAGE_KEY] as Record<string, TokenBudgetState>) || {};
      const nextMap = { ...existing, [key]: this.state };
      chrome.storage.local.set({ [this.STORAGE_KEY]: nextMap });
    });
  }
}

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

/** Suivi fidèle de la consommation de contexte par discussion. */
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
  private blockLengthsByKey = new Map<string, number>();
  state: TokenBudgetState = {
    promptTokens: 0,
    purgedTokens: 0,
    turnCount: 0,
    purgedBlockIds: new Array<string>(),
    manualAttachmentIds: new Array<string>(),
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

  /** Extrait un identifiant isolé pour chaque discussion active. */
  getConversationKey(): string {
    if (typeof window === "undefined" || !window.location) return "default";
    const href = String(window.location.href || "");
    const dsRoot = ["deepseek", "com"].join(".");
    const dsHost = `chat\\.${dsRoot.replace(".", "\\.")}`;
    const mDs = href.match(new RegExp(`${dsHost}/a/chat/s/([^/?#]+)`, "i"));
    if (mDs) return `deepseek:${mDs.at(1)}`;
    const idParams = "t|thread|cid|id|ved|ei|gs_lcrp|q";
    const mId = href.match(new RegExp(`[?&#](?:${idParams})=([^&#]+)`, "i"));
    if (mId) return `conv:${window.location.host}:${mId.at(1)}`;
    const rawPath = String(window.location.pathname || "/");
    const path = rawPath.replace(/\/+$/, "") || "/";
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
  /** Estime les tokens du texte affiché hors blocs déjà comptabilisés. */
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
    const skipSel = "pre, .gmc-assistant-card, .gmc-composer-quick-group";
    let totalChars = 0;
    for (const node of Array.from(nodes)) {
      let text = String(node.textContent || "");
      const ignoredList = Array.from(
        node.querySelectorAll?.(skipSel) || new Array()
      );
      for (const ignored of ignoredList) {
        const sub = String(ignored.textContent || "");
        if (sub && text.includes(sub)) {
          text = text.replace(sub, " ");
        }
      }
      totalChars += text.trim().length;
    }
    this.cachedDomTokens = totalChars > 0 ? Math.ceil(totalChars / 4) : 0;
    return this.cachedDomTokens;
  }

  /** Retourne le total estimé de tokens sans double comptage. */
  getTotalTokens(): number {
    const effectiveTurns = Math.max(
      this.state.turnCount,
      this.getConversationTurnCount()
    );
    const tracked = this.state.promptTokens
      + this.state.purgedTokens
      + effectiveTurns * 320;
    const domProse = this.estimateConversationDomTokens();
    const extraProse = Math.max(0, domProse - this.state.promptTokens);
    const total = tracked + extraProse;
    return total > 0 ? this.BASE_SYSTEM_OVERHEAD + total : 0;
  }
  /** Retourne l'estimation totale de la conversation. */
  getTotalEstimatedTokens(): number {
    return this.getTotalTokens();
  }

  /** Retourne le ratio d'utilisation du contexte entre 0 et 1+. */
  getUsageRatio(): number {
    return this.getTotalTokens() / this.getMaxContextTokens();
  }

  /** Conseille le mode d'export optimal selon la saturation du contexte. */
  getRecommendedExportMode(): "skeleton" | "full" {
    return this.getUsageRatio() >= this.WARN_RATIO ? "skeleton" : "full";
  }

  /** Formate un compteur de tokens lisible (ex: 42.5k, 1.0M). */
  formatCompactNumber(n: number): string {
    if (n >= 1000000) {
      return `${(n / 1000000).toFixed(2).replace(/\.00$/, "")}M`;
    }
    if (n >= 1000) {
      return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
    }
    return String(Math.round(n));
  }

  /** Produit l'état visuel de la pastille de budget. */
  formatBadgeState(): TokenBadgeState {
    const maxTok = this.getMaxContextTokens();
    const total = this.getTotalTokens();
    const ratio = this.getUsageRatio();
    const pct = Math.min(999, Math.round(ratio * 100));
    const usedStr = this.formatCompactNumber(total);
    const maxStr = this.formatCompactNumber(maxTok);
    const promptStr = this.formatCompactNumber(this.state.promptTokens);
    const purgedStr = this.formatCompactNumber(this.state.purgedTokens);
    const detail = [
      `Contexte estimé : ~${usedStr} / ${maxStr} tok (${pct}%)`,
      `• Prompts / exports : ~${promptStr}`,
      `• Réponses / blocs : ~${purgedStr}`,
      "Cliquer pour demander à l'IA si cette estimation est correcte.",
    ].join("\n");
    if (ratio >= this.DANGER_RATIO) {
      return { level: "fail", label: `🔴 ~${usedStr} / ${maxStr} tok (${pct}%)`, title: detail };
    }
    if (ratio >= this.WARN_RATIO) {
      return { level: "warn", label: `🟠 ~${usedStr} / ${maxStr} tok (${pct}%)`, title: detail };
    }
    return { level: "pass", label: `📊 ~${usedStr} / ${maxStr} tok`, title: detail };
  }
  /** Construit le message envoyé à l'IA pour vérifier l'estimation. */
  buildVerificationPrompt(): string {
    const maxStr = this.formatCompactNumber(this.getMaxContextTokens());
    const totStr = this.formatCompactNumber(this.getTotalTokens());
    const pct = Math.min(999, Math.round(this.getUsageRatio() * 100));
    return `Vérification de la jauge : estimation actuelle **~${totStr} / `
      + `${maxStr} tokens (${pct}%)**. `
      + "Cette estimation te semble-t-elle cohérente avec la taille "
      + "réelle de notre discussion ?";
  }

  /** Synchronise l'état de la conversation depuis chrome.storage.local. */
  syncFromStorage(onDone: (st: TokenBudgetState) => void = () => {}): void {
    this.storageHelper.syncFromStorage(this, onDone);
  }

  /** Enregistre l'état de la conversation courante dans storage. */
  persist(obsoleteKeyToDelete = ""): void {
    this.storageHelper.persist(this, obsoleteKeyToDelete);
  }

  /** Enregistre un envoi utilisateur (prompt, export ou pièce jointe). */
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
    if (!key || this.state.manualAttachmentIds.includes(key)) return;
    this.state.manualAttachmentIds.push(key);
    this.state.promptTokens += byteSize > 0
      ? Math.max(1, Math.ceil(Number(byteSize) / this.CHARS_PER_TOKEN))
      : 450;
    this.persist();
  }
  /** Met à jour un bloc par clé unique sans cumuler les tailles intermédiaires. */
  recordPurgedBlock(blockKey: string, charLength: number): void {
    const key = String(blockKey || "").trim();
    const nextEst = Math.max(
      1,
      Math.ceil(Number(charLength || 0) / this.CHARS_PER_TOKEN)
    );
    if (!key || nextEst <= 0) return;
    const prevEst = this.blockLengthsByKey.get(key) || 0;
    if (nextEst === prevEst) return;
    this.blockLengthsByKey.set(key, nextEst);
    this.state.purgedTokens = Math.max(
      0,
      this.state.purgedTokens - prevEst + nextEst
    );
    if (!this.state.purgedBlockIds.includes(key)) {
      this.state.purgedBlockIds.push(key);
    }
    this.persist();
  }

  /** Vide les compteurs en mémoire sans écraser le stockage existant. */
  clearMemoryCounters(): void {
    this.blockLengthsByKey.clear();
    this.lastDomScanAt = 0;
    this.cachedDomTokens = 0;
    this.state = {
      promptTokens: 0,
      purgedTokens: 0,
      turnCount: 0,
      purgedBlockIds: new Array<string>(),
      manualAttachmentIds: new Array<string>(),
      updatedAt: Date.now(),
    };
  }

  /** Réinitialise explicitement le compteur de la conversation active. */
  reset(): void {
    this.clearMemoryCounters();
    this.persist();
  }
}

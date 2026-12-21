// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { TokenBudgetState } from "./token_budget";

/** Contrat minimal attendu du gestionnaire de budget pour la persistance. */
export interface BudgetStorageTarget {
  STORAGE_KEY: string;
  PENDING_EXPORT_KEY: string;
  currentKey: string;
  state: TokenBudgetState;
  getConversationKey(): string;
}

/** Vérifie que le contexte runtime de l'extension est encore valide. */
function isRuntimeAlive(): boolean {
  try {
    return typeof chrome !== "undefined" && Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
}

/** Persistance monotone de la jauge de contexte dans chrome.storage.local. */
export class TokenBudgetStorageHelper {
  readonly STORAGE_KEY: string;
  readonly PENDING_EXPORT_KEY: string;

  constructor(storageKey: string, pendingExportKey: string) {
    this.STORAGE_KEY = storageKey;
    this.PENDING_EXPORT_KEY = pendingExportKey;
  }

  /** Indique si le contexte runtime Chrome est valide. */
  isRuntimeValid(): boolean {
    if (typeof chrome === "undefined" || !chrome.storage?.local?.get) {
      return false;
    }
    return isRuntimeAlive();
  }

  /** Fusionne les compteurs persistés de façon monotone. */
  mergeMonotonicState(
    mgr: BudgetStorageTarget,
    saved: Partial<TokenBudgetState>
  ): void {
    const savedIds = Array.isArray(saved.purgedBlockIds)
      ? saved.purgedBlockIds
      : new Array<string>();
    const curIds = mgr.state.purgedBlockIds || new Array<string>();
    mgr.state.purgedBlockIds = Array.from(new Set([...curIds, ...savedIds]));
    mgr.state.promptTokens = Math.max(
      mgr.state.promptTokens,
      Number(saved.promptTokens || 0)
    );
    mgr.state.purgedTokens = Math.max(
      mgr.state.purgedTokens,
      Number(saved.purgedTokens || 0)
    );
    mgr.state.turnCount = Math.max(
      mgr.state.turnCount,
      Number(saved.turnCount || 0)
    );
  }

  /** Synchronise l'état de la conversation depuis chrome.storage.local. */
  syncFromStorage(
    mgr: BudgetStorageTarget,
    onDone: (st: TokenBudgetState) => void = () => {}
  ): void {
    const nextKey = mgr.getConversationKey();
    const prevKey = mgr.currentKey;
    if (!this.isRuntimeValid()) {
      onDone(mgr.state);
      return;
    }
    const keys = [this.STORAGE_KEY, this.PENDING_EXPORT_KEY];
    try {
      chrome.storage.local.get(keys, (res) => {
        if (!this.isRuntimeValid() || chrome.runtime?.lastError) {
          onDone(mgr.state);
          return;
        }
        const rawMap = res?.[this.STORAGE_KEY] as
          | Record<string, Partial<TokenBudgetState>>
          | undefined;
        const map = rawMap && typeof rawMap === "object" ? { ...rawMap } : {};
        const pending = res?.[this.PENDING_EXPORT_KEY] as
          | { tokens?: number; ts?: number }
          | undefined;
        const pendToks = Number(pending?.tokens || 0);
        const pendAge = Date.now() - Number(pending?.ts || 0);
        if (pending && pendToks > 0 && pendAge < 120000) {
          mgr.state.promptTokens += pendToks;
          mgr.state.turnCount += 1;
          try {
            chrome.storage.local.remove?.(this.PENDING_EXPORT_KEY);
          } catch {}
        }
        if (prevKey && prevKey !== nextKey && map[prevKey] && !map[nextKey]) {
          this.mergeMonotonicState(mgr, map[prevKey]);
          mgr.currentKey = nextKey;
          this.persist(mgr, prevKey);
          onDone(mgr.state);
          return;
        }
        mgr.currentKey = nextKey;
        if (map[nextKey]) this.mergeMonotonicState(mgr, map[nextKey]);
        this.persist(mgr);
        onDone(mgr.state);
      });
    } catch {
      onDone(mgr.state);
    }
  }

  /** Sauvegarde l'état courant dans chrome.storage.local. */
  persist(mgr: BudgetStorageTarget, obsoleteKeyToDelete = ""): void {
    if (!this.isRuntimeValid()) return;
    const key = mgr.currentKey || mgr.getConversationKey();
    mgr.currentKey = key;
    try {
      chrome.storage.local.get(this.STORAGE_KEY, (res) => {
        if (!this.isRuntimeValid() || chrome.runtime?.lastError) return;
        const rawMap = res?.[this.STORAGE_KEY] as
          | Record<string, TokenBudgetState>
          | undefined;
        const map = rawMap && typeof rawMap === "object" ? { ...rawMap } : {};
        if (obsoleteKeyToDelete && obsoleteKeyToDelete !== key) {
          delete map[obsoleteKeyToDelete];
        }
        map[key] = { ...mgr.state, updatedAt: Date.now() };
        try {
          chrome.storage.local.set?.({ [this.STORAGE_KEY]: map });
        } catch {}
      });
    } catch {}
  }
}

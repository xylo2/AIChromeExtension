// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Persistance monotone de la jauge de tokens dans chrome.storage.local
 * (y compris transitions SPA et exports préalables à un nouveau chat).
 */
class TokenBudgetStorageHelper {
  /** Initialise les clés de stockage utilisées par TokenBudgetManager. */
  constructor(storageKey, pendingExportKey) {
    this.STORAGE_KEY = storageKey;
    this.PENDING_EXPORT_KEY = pendingExportKey;
  }

  /** Fusionne les compteurs stockés en préservant la croissance monotone. */
  mergeMonotonicState(mgr, saved) {
    if (!saved || typeof saved !== "object") return;
    mgr.state.promptTokens = Math.max(mgr.state.promptTokens, Number(saved.promptTokens || 0));
    mgr.state.purgedTokens = Math.max(mgr.state.purgedTokens, Number(saved.purgedTokens || 0));
    mgr.state.turnCount = Math.max(mgr.state.turnCount, Number(saved.turnCount || 0));
    const mergedIds = new Set([...(mgr.state.purgedBlockIds || []), ...(Array.isArray(saved.purgedBlockIds) ? saved.purgedBlockIds : [])]);
    mgr.state.purgedBlockIds = Array.from(mergedIds);
  }

  /** Synchronise l'état de la conversation courante et absorbe un éventuel export en attente. */
  syncFromStorage(mgr, onDone = () => {}) {
    const nextKey = mgr.getConversationKey();
    const prevKey = mgr.currentKey;
    mgr.currentKey = nextKey;
    if (typeof chrome === "undefined" || !chrome.storage?.local?.get) { onDone(mgr.state); return; }
    chrome.storage.local.get([this.STORAGE_KEY, this.PENDING_EXPORT_KEY], (res) => {
      const map = res?.[this.STORAGE_KEY] && typeof res[this.STORAGE_KEY] === "object" ? { ...res[this.STORAGE_KEY] } : {};
      if (prevKey && prevKey !== nextKey && map[prevKey]) this.mergeMonotonicState(mgr, map[prevKey]);
      if (map[nextKey]) this.mergeMonotonicState(mgr, map[nextKey]);
      const pending = res?.[this.PENDING_EXPORT_KEY];
      if (pending && Number(pending.tokens || 0) > 0 && (Date.now() - Number(pending.ts || 0)) < 120000) {
        mgr.state.promptTokens += Number(pending.tokens || 0);
        mgr.state.turnCount += 1;
        chrome.storage.local.remove?.(this.PENDING_EXPORT_KEY);
      }
      mgr.state.updatedAt = Date.now();
      this.persist(mgr, prevKey && prevKey !== nextKey ? prevKey : "");
      onDone(mgr.state);
    });
  }

  /** Enregistre l'état courant dans chrome.storage.local et purge une éventuelle clé SPA obsolète. */
  persist(mgr, obsoleteKeyToDelete = "") {
    if (typeof chrome === "undefined" || !chrome.storage?.local?.get) return;
    const key = mgr.currentKey || mgr.getConversationKey();
    mgr.currentKey = key;
    chrome.storage.local.get(this.STORAGE_KEY, (res) => {
      const map = res?.[this.STORAGE_KEY] && typeof res[this.STORAGE_KEY] === "object" ? { ...res[this.STORAGE_KEY] } : {};
      if (obsoleteKeyToDelete && obsoleteKeyToDelete !== key) delete map[obsoleteKeyToDelete];
      map[key] = { ...mgr.state, updatedAt: Date.now() };
      chrome.storage.local.set?.({ [this.STORAGE_KEY]: map });
    });
  }
}
window.GmcTokenBudgetStorageHelper = TokenBudgetStorageHelper;

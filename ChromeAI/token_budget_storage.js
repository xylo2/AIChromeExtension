// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Persistance monotone de la jauge de contexte dans chrome.storage.local.
 */
class TokenBudgetStorageHelper {
  /** Initialise les clés de stockage Chrome. */
  constructor(storageKey, pendingExportKey) {
    this.STORAGE_KEY = storageKey;
    this.PENDING_EXPORT_KEY = pendingExportKey;
  }

  /** Indique si le contexte runtime Chrome est valide (ou simulé en test). */
  isRuntimeValid() {
    if (typeof chrome === "undefined" || !chrome.storage?.local?.get) return false;
    return !chrome.runtime || Boolean(chrome.runtime.id);
  }

  /** Fusionne les compteurs persistés avec l'état courant sans jamais les faire décroître. */
  mergeMonotonicState(mgr, saved) {
    const mergedIds = new Set([...(mgr.state.purgedBlockIds || []), ...(Array.isArray(saved.purgedBlockIds) ? saved.purgedBlockIds : [])]);
    mgr.state.purgedBlockIds = Array.from(mergedIds);
    mgr.state.promptTokens = Math.max(mgr.state.promptTokens, Number(saved.promptTokens || 0));
    mgr.state.purgedTokens = Math.max(mgr.state.purgedTokens, Number(saved.purgedTokens || 0));
    mgr.state.turnCount = Math.max(mgr.state.turnCount, Number(saved.turnCount || 0));
  }

  /** Synchronise l'état de la conversation courante avec chrome.storage.local. */
  syncFromStorage(mgr, onDone = () => {}) {
    const nextKey = mgr.getConversationKey();
    const prevKey = mgr.currentKey;
    if (!this.isRuntimeValid()) { onDone(mgr.state); return; }
    try {
      chrome.storage.local.get([this.STORAGE_KEY, this.PENDING_EXPORT_KEY], (res) => {
        if (!this.isRuntimeValid() || chrome.runtime?.lastError) { onDone(mgr.state); return; }
        const map = res?.[this.STORAGE_KEY] && typeof res[this.STORAGE_KEY] === "object" ? { ...res[this.STORAGE_KEY] } : {};
        const pending = res?.[this.PENDING_EXPORT_KEY];
        if (pending && Number(pending.tokens || 0) > 0 && (Date.now() - Number(pending.ts || 0)) < 120000) {
          mgr.state.promptTokens += Number(pending.tokens);
          mgr.state.turnCount += 1;
          try { chrome.storage.local.remove?.(this.PENDING_EXPORT_KEY); } catch (_e) {}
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
    } catch (_err) { onDone(mgr.state); }
  }

  /** Sauvegarde l'état courant de la conversation dans chrome.storage.local. */
  persist(mgr, obsoleteKeyToDelete = "") {
    if (!this.isRuntimeValid()) return;
    const key = mgr.currentKey || mgr.getConversationKey();
    mgr.currentKey = key;
    try {
      chrome.storage.local.get(this.STORAGE_KEY, (res) => {
        if (!this.isRuntimeValid() || chrome.runtime?.lastError) return;
        const map = res?.[this.STORAGE_KEY] && typeof res[this.STORAGE_KEY] === "object" ? { ...res[this.STORAGE_KEY] } : {};
        if (obsoleteKeyToDelete && obsoleteKeyToDelete !== key) delete map[obsoleteKeyToDelete];
        map[key] = { ...mgr.state, updatedAt: Date.now() };
        try { chrome.storage.local.set?.({ [this.STORAGE_KEY]: map }); } catch (_e) {}
      });
    } catch (_err) {}
  }
}
window.GmcTokenBudgetStorageHelper = TokenBudgetStorageHelper;

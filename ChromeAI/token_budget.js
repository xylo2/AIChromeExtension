// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Estimation, persistance multi-URL et suivi cumulé des tokens de la conversation.
 */
class TokenBudgetManager {
  /** Initialise les compteurs de session, de blocs purgés et de pièces jointes manuelles. */
  constructor() {
    this.WARN_THRESHOLD = 350000;
    this.CRITICAL_THRESHOLD = 650000;
    this.sessionTokens = 0;
    this.purgedDomTokens = 0;
    this.manualAttachmentTokens = 0;
    this.countedPurgedKeys = new Set();
    this.seenManualChips = new Set();
    this.lastSyncedKey = "";
  }

  /** Indique si la plateforme active est DeepSeek. */
  isDeepSeekHost() {
    const host = String(window.location?.hostname || "").toLowerCase();
    return host === "deepseek.com" || host.endsWith(".deepseek.com");
  }

  /** Retourne les seuils (vert, orange, rouge, max) adaptés au modèle actif. */
  getThresholds() {
    if (window.GmcFloatingBarUiHelper?.getBudgetThresholds) {
      return window.GmcFloatingBarUiHelper.getBudgetThresholds();
    }
    return this.isDeepSeekHost()
      ? { warn: 55000, danger: 95000, maxLabel: "128k" }
      : { warn: 350000, danger: 650000, maxLabel: "1M" };
  }

  /** Estime le nombre de tokens d'une chaîne (~4 caractères par token). */
  estimateTextTokens(text) {
    const len = String(text || "").length;
    return len > 0 ? Math.max(1, Math.ceil(len / 4)) : 0;
  }

  /** Alias rétrocompatible de estimateTextTokens. */
  estimateTokens(text) {
    return this.estimateTextTokens(text);
  }

  /** Calcule l'identifiant stable de la conversation courante. */
  getConversationKey() {
    try {
      const u = new URL(window.location.href);
      const threadId = u.searchParams.get("mstk") || u.searchParams.get("thread") || u.searchParams.get("c");
      return threadId ? `${u.origin}${u.pathname}?id=${threadId}` : `${u.origin}${u.pathname}`;
    } catch (_e) {
      return String(window.location?.pathname || "default");
    }
  }

  /** Indique si la clé correspond à un fil persistant (avec identifiant de discussion). */
  isPersistentThreadKey(key) {
    const k = String(key || "");
    return k.includes("?id=") || /\/(?:chat|c|s)\/[a-z0-9_-]{6,}/i.test(k);
  }
  /** Synchronise le compteur de la conversation courante et migre un export initial si besoin. */
  syncFromStorage(onDone = () => {}) {
    if (typeof chrome === "undefined" || !chrome.storage?.local?.get) {
      onDone(this.sessionTokens);
      return;
    }
    const key = this.getConversationKey();
    const prevKey = this.lastSyncedKey;
    const prevSaved = this.sessionTokens + this.purgedDomTokens + this.manualAttachmentTokens;
    chrome.storage.local.get(["gmcTokenBudgets", "gmcPendingBudget"], (res) => {
      if (chrome.runtime?.lastError) {
        onDone(this.sessionTokens);
        return;
      }
      const map = res?.gmcTokenBudgets && typeof res.gmcTokenBudgets === "object"
        ? { ...res.gmcTokenBudgets }
        : {};
      let stored = Number(map[key] || 0);
      const pending = res?.gmcPendingBudget;
      const isPendingFresh = pending && Number(pending.tokens) > 0 && (Date.now() - Number(pending.ts || 0)) < 600000;
      if (isPendingFresh && this.isPersistentThreadKey(key)) {
        stored = Math.max(stored, Number(pending.tokens));
        map[key] = stored;
        chrome.storage.local.set?.({ gmcTokenBudgets: map });
        chrome.storage.local.remove?.("gmcPendingBudget");
      } else if (prevKey && prevKey !== key && !this.isPersistentThreadKey(prevKey) && this.isPersistentThreadKey(key) && prevSaved > 0 && stored === 0) {
        stored = prevSaved;
        map[key] = stored;
        chrome.storage.local.set?.({ gmcTokenBudgets: map });
      }
      this.lastSyncedKey = key;
      this.sessionTokens = stored;
      this.purgedDomTokens = 0;
      this.manualAttachmentTokens = 0;
      this.countedPurgedKeys.clear();
      onDone(this.sessionTokens);
    });
  }

  /** Persiste le cumul courant des tokens dans le stockage local de la conversation. */
  persistCurrentTotal(addedTokens = 0) {
    const total = this.sessionTokens + this.purgedDomTokens + this.manualAttachmentTokens;
    if (typeof chrome === "undefined" || !chrome.storage?.local?.get) return;
    const key = this.getConversationKey();
    chrome.storage.local.get(["gmcTokenBudgets"], (res) => {
      const map = res?.gmcTokenBudgets && typeof res.gmcTokenBudgets === "object"
        ? { ...res.gmcTokenBudgets }
        : {};
      map[key] = total;
      const payload = { gmcTokenBudgets: map };
      if (!this.isPersistentThreadKey(key) && addedTokens > 0) {
        payload.gmcPendingBudget = { tokens: total, ts: Date.now() };
      }
      chrome.storage.local.set?.(payload);
    });
  }

  /** Ajoute le coût estimé d'un envoi (prompt ou pièce jointe) et le persiste. */
  recordPayload(text, explicitTokens = 0) {
    const added = explicitTokens > 0 ? Number(explicitTokens) : this.estimateTextTokens(text);
    if (added <= 0) return;
    this.sessionTokens += added;
    this.persistCurrentTotal(added);
  }

  /** Comptabilise les tokens d'un bloc de code purgé du DOM pour éviter toute sous-estimation. */
  recordPurgedBlock(blockKey, charCount) {
    const key = String(blockKey || "");
    const tokens = Math.max(1, Math.ceil(Number(charCount || 0) / 4));
    if (!key || this.countedPurgedKeys.has(key) || Number(charCount || 0) <= 0) return;
    this.countedPurgedKeys.add(key);
    this.purgedDomTokens += tokens;
    this.persistCurrentTotal(tokens);
  }
  /** Comptabilise un fichier joint manuellement par l'utilisateur (taille octets ou défaut). */
  recordManualAttachment(chipSig, byteSize = 0) {
    const sig = String(chipSig || "").trim();
    if (!sig || this.seenManualChips.has(sig)) return;
    this.seenManualChips.add(sig);
    const est = Number(byteSize) > 0 ? Math.max(50, Math.ceil(Number(byteSize) / 4)) : 4500;
    this.manualAttachmentTokens += est;
    this.persistCurrentTotal(est);
  }

  /** Remet à zéro le compteur de session de la conversation courante. */
  reset() {
    this.sessionTokens = 0;
    this.purgedDomTokens = 0;
    this.manualAttachmentTokens = 0;
    this.countedPurgedKeys.clear();
    if (typeof chrome !== "undefined" && chrome.storage?.local?.get) {
      const key = this.getConversationKey();
      chrome.storage.local.get(["gmcTokenBudgets"], (res) => {
        const map = res?.gmcTokenBudgets && typeof res.gmcTokenBudgets === "object"
          ? { ...res.gmcTokenBudgets }
          : {};
        delete map[key];
        chrome.storage.local.set?.({ gmcTokenBudgets: map });
        chrome.storage.local.remove?.("gmcPendingBudget");
      });
    }
  }

  /** Retourne le nombre de tours de conversation détectés dans le DOM actif. */
  getConversationTurnCount() {
    const turnSel = "[data-scope-id='turn'], [data-aim-turn], [data-turn-id], .ds-message, .ds-markdown, model-response, user-query";
    return Array.from(document.querySelectorAll(turnSel)).filter((el) => {
      if (el.closest?.(".gmc-floating-bar, .gmc-git-panel, .gmc-placeholder")) return false;
      return !el.parentElement?.closest?.(turnSel);
    }).length;
  }

  /** Estime les tokens visibles dans les tours de conversation du DOM actif. */
  estimateConversationDomTokens() {
    const turnSel = "[data-scope-id='turn'], [data-aim-turn], [data-turn-id], .ds-message, .ds-markdown, model-response, user-query";
    const nodes = Array.from(document.querySelectorAll(turnSel)).filter((el) => {
      if (el.closest?.(".gmc-floating-bar, .gmc-git-panel, .gmc-placeholder")) return false;
      return !el.parentElement?.closest?.(turnSel);
    });
    let chars = 0;
    if (nodes.length > 0) {
      for (const n of nodes) chars += String(n.textContent || "").length;
    } else {
      const mainEl = document.querySelector("main, [role='main']");
      if (mainEl) chars = String(mainEl.textContent || "").length;
    }
    return chars > 0 ? Math.ceil(chars / 4) : 0;
  }

  /** Retourne le total cumulé estimé (session + purgés + pièces jointes manuelles + DOM). */
  getTotalEstimatedTokens() {
    return this.sessionTokens + this.purgedDomTokens + this.manualAttachmentTokens + this.estimateConversationDomTokens();
  }

  /** Retourne l'état visuel ('green' | 'orange' | 'red') et le libellé compact. */
  getBudgetVisualState() {
    const total = this.getTotalEstimatedTokens();
    if (window.GmcFloatingBarUiHelper?.computeBudgetVisualState) {
      return window.GmcFloatingBarUiHelper.computeBudgetVisualState(total);
    }
    const { warn, danger, maxLabel } = this.getThresholds();
    const kVal = total >= 1000 ? `${(total / 1000).toFixed(total >= 100000 ? 0 : 1)}k` : `${total}`;
    const tone = total > danger ? "red" : (total >= warn ? "orange" : "green");
    const level = tone === "red" ? "fail" : (tone === "orange" ? "running" : "pass");
    return { total, kVal, maxLabel, tone, level, compactLabel: `📊 ${kVal} / ${maxLabel} tok`, badgeLabel: `📊 ${kVal} tok`, badgeTitle: `Budget estimé : ~${kVal} / ${maxLabel} tokens` };
  }

  /** Recommande le mode d'export optimal selon le volume de tokens déjà consommé. */
  getRecommendedExportMode() {
    const { tone } = this.getBudgetVisualState();
    if (tone === "red") return "skeleton";
    if (tone === "orange") return "code";
    return "full";
  }

  /** Indique si un export dépasse le seuil d'alerte avant envoi. */
  shouldConfirmHeavyExport(estimatedTokens) {
    const est = Number(estimatedTokens || 0);
    if (est <= 0) return false;
    const { warn, danger } = this.getThresholds();
    return est > warn || (this.getTotalEstimatedTokens() + est) > danger;
  }

  /** Formate le badge de budget de la barre flottante. */
  formatBadgeState() {
    const vis = this.getBudgetVisualState();
    return { level: vis.level, label: vis.badgeLabel, title: vis.badgeTitle };
  }
}
window.GmcTokenBudgetManager = TokenBudgetManager;

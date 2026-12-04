// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Suivi persistant du budget cumulé de tokens de la conversation (1M Google / 128k DeepSeek).
 */
class TokenBudgetManager {
  /** Initialise les compteurs de session, de blocs purgés et de pièces jointes manuelles. */
  constructor() {
    this.HEAVY_EXPORT_LIMIT = 35000;
    this.PENDING_TTL_MS = 30000;
    this.TURN_SELECTORS = '[data-scope-id="turn"], [data-aim-turn], ' +
      "[data-turn-id], message-content, model-response, user-query, " +
      "[data-attrid='AIOverview'], [data-al], .ds-message, .ds-markdown";
    this.sessionTokens = 0;
    this.purgedDomTokens = 0;
    this.manualAttachmentTokens = 0;
    this.countedPurgedKeys = new Set();
    this.seenManualChips = new Set();
    this.activeKey = "";
  }

  /** Indique si la page active est hébergée sur DeepSeek (contexte 128k). */
  isDeepSeekContext() {
    const loc = (typeof window !== "undefined" && window?.location) ? window.location : null;
    const h = String(loc?.hostname || "").toLowerCase();
    const dsRoot = ["deepseek", "com"].join(".");
    return h === dsRoot || h.endsWith("." + dsRoot);
  }

  /** Retourne le plafond maximal de contexte selon le modèle actif (128k ou 1M). */
  getMaxContextTokens() {
    return this.isDeepSeekContext() ? 128000 : 1000000;
  }

  /** Retourne les seuils d'avertissement (40%) et critique (70%) adaptés au plafond actif. */
  getThresholds() {
    const maxTok = this.getMaxContextTokens();
    return {
      max: maxTok,
      warn: Math.round(maxTok * 0.4),
      critical: Math.round(maxTok * 0.7)
    };
  }

  /** Estime le nombre de tokens d'un texte à raison d'environ 4 caractères par token. */
  estimateTokens(text) {
    const clean = String(text || "");
    return clean ? Math.max(1, Math.ceil(clean.length / 4)) : 0;
  }

  /** Formate un compteur numérique en notation compacte (ex. 811, 5.4k, 1M). */
  formatCompactNumber(num) {
    const val = Math.max(0, Math.round(Number(num) || 0));
    if (val >= 1000000) return `${(val / 1000000).toFixed(val % 1000000 === 0 ? 0 : 1)}M`;
    if (val >= 1000) return `${(val / 1000).toFixed(1)}k`;
    return `${val}`;
  }
  /** Calcule une clé unique identifiant le fil de discussion courant depuis l'URL. */
  getConversationKey() {
    const loc = (typeof window !== "undefined" && window?.location) ? window.location : (typeof location !== "undefined" ? location : null);
    if (!loc?.href) return "default";
    const noHash = String(loc.href).split("#").at(0) || "";
    const qIdx = noHash.indexOf("?");
    const basePart = qIdx >= 0 ? noHash.slice(0, qIdx) : noHash;
    const queryPart = qIdx >= 0 ? noHash.slice(qIdx + 1) : "";
    const afterProto = basePart.includes("//") ? basePart.slice(basePart.indexOf("//") + 2) : basePart;
    if (afterProto.includes("/search")) {
      let threadId = "";
      for (const kv of queryPart.split("&")) {
        const eqIdx = kv.indexOf("=");
        if (eqIdx > 0) {
          const k = kv.slice(0, eqIdx);
          if (k === "mstk" || k === "cs" || k === "sei" || (!threadId && k === "udm")) threadId = kv.slice(eqIdx + 1);
        }
      }
      return `${afterProto}:${threadId || "ai"}`;
    }
    return afterProto || "default";
  }

  /** Indique si la clé correspond à une page d'accueil sans identifiant de fil définitif. */
  isGenericKey(key) {
    const k = String(key || "");
    return !k || k === "default" || !k.includes("/search") || /:(?:ai|50|\d{1,3})$/.test(k);
  }

  /** Synchronise le compteur de tokens de la conversation depuis chrome.storage.local. */
  syncFromStorage(onLoaded = null) {
    const key = this.getConversationKey();
    const prevKey = this.activeKey;
    const prevTokens = this.sessionTokens;
    if (key !== prevKey) {
      this.activeKey = key;
      this.sessionTokens = 0;
      this.purgedDomTokens = 0;
      this.manualAttachmentTokens = 0;
      this.countedPurgedKeys.clear();
      this.seenManualChips.clear();
    }
    if (typeof chrome === "undefined" || !chrome.storage?.local?.get) return;
    chrome.storage.local.get(["gmcTokenBudgets", "gmcPendingBudget"], (res) => {
      const map = res?.gmcTokenBudgets && typeof res.gmcTokenBudgets === "object"
        ? { ...res.gmcTokenBudgets } : {};
      const storedVal = Number(map[key] || 0);
      if (storedVal > this.sessionTokens) this.sessionTokens = storedVal;
      const pending = res?.gmcPendingBudget;
      const withinTtl = pending && (Date.now() - Number(pending.at || 0)) <= this.PENDING_TTL_MS;
      if (this.sessionTokens === 0 && withinTtl && Number(pending.tokens) > 0) {
        if (!this.isGenericKey(key) || prevTokens === 0) {
          this.sessionTokens = Number(pending.tokens);
          if (pending.fromKey && pending.fromKey !== key) delete map[pending.fromKey];
          map[key] = this.sessionTokens;
          chrome.storage.local.set?.({ gmcTokenBudgets: map });
          chrome.storage.local.remove?.("gmcPendingBudget");
        }
      }
      if (typeof onLoaded === "function") onLoaded();
    });
  }
  /** Sauvegarde le cumul de tokens de la conversation active dans le stockage local. */
  saveToStorage(pendingTokens = 0) {
    if (typeof chrome === "undefined" || !chrome.storage?.local?.get) return;
    const key = this.activeKey || this.getConversationKey();
    const persistedTotal = this.sessionTokens + this.purgedDomTokens + this.manualAttachmentTokens;
    chrome.storage.local.get("gmcTokenBudgets", (res) => {
      const map = res?.gmcTokenBudgets && typeof res.gmcTokenBudgets === "object"
        ? { ...res.gmcTokenBudgets } : {};
      if (persistedTotal > 0) map[key] = persistedTotal;
      else delete map[key];
      const keys = Object.keys(map);
      if (keys.length > 25) keys.slice(0, keys.length - 25).forEach((oldK) => delete map[oldK]);
      const payload = { gmcTokenBudgets: map };
      if (pendingTokens > 0 && this.isGenericKey(key)) {
        payload.gmcPendingBudget = { tokens: persistedTotal, at: Date.now(), fromKey: key };
      }
      chrome.storage.local.set(payload);
    });
  }

  /** Estime les tokens déjà affichés dans les tours visibles du DOM. */
  estimateConversationDomTokens() {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return 0;
    const turns = Array.from(document.querySelectorAll(this.TURN_SELECTORS));
    const topTurns = turns.filter((el) => !turns.some((other) => other !== el && other.contains?.(el)));
    if (topTurns.length > 0) {
      return topTurns.reduce((sum, turn) => sum + this.estimateTokens(turn.textContent || ""), 0);
    }
    const mainEl = typeof document.querySelector === "function"
      ? document.querySelector("main, [role='main']") : null;
    return mainEl ? this.estimateTokens(mainEl.textContent || "") : 0;
  }

  /** Comptabilise un bloc purgé du DOM (avec déduplication par clé) pour éviter toute baisse. */
  recordPurgedBlock(blockKey, charCount) {
    const key = String(blockKey || "");
    const chars = Number(charCount || 0);
    if (!key || this.countedPurgedKeys.has(key) || chars <= 0) return;
    this.countedPurgedKeys.add(key);
    const added = Math.max(1, Math.ceil(chars / 4));
    this.purgedDomTokens += added;
    this.saveToStorage(added);
  }

  /** Comptabilise un fichier joint manuellement par l'utilisateur (taille octets ou défaut). */
  recordManualAttachment(chipSig, byteSize = 0) {
    const sig = String(chipSig || "").trim();
    if (!sig || this.seenManualChips.has(sig)) return;
    this.seenManualChips.add(sig);
    const est = Number(byteSize) > 0 ? Math.max(50, Math.ceil(Number(byteSize) / 4)) : 4500;
    this.manualAttachmentTokens += est;
    this.saveToStorage(est);
  }

  /** Retourne la somme des tokens envoyés, purgés, joints manuellement et présents dans le DOM. */
  getTotalEstimatedTokens() {
    return this.sessionTokens + this.purgedDomTokens + this.manualAttachmentTokens + this.estimateConversationDomTokens();
  }

  /** Ajoute le coût d'un nouvel envoi (export, diff, test) et persiste le total. */
  recordPayload(text, explicitTokens = 0) {
    const added = Number(explicitTokens) > 0 ? Number(explicitTokens) : this.estimateTokens(text);
    this.sessionTokens += added;
    this.saveToStorage(added);
    return this.getTotalEstimatedTokens();
  }

  /** Remet à zéro les compteurs de tokens de la session active. */
  reset() {
    this.sessionTokens = 0;
    this.purgedDomTokens = 0;
    this.manualAttachmentTokens = 0;
    this.countedPurgedKeys.clear();
    this.seenManualChips.clear();
    chrome.storage?.local?.remove?.("gmcPendingBudget");
    this.saveToStorage(0);
  }

  /** Compte le nombre de tours de conversation détectés dans la page. */
  getConversationTurnCount() {
    return typeof document?.querySelectorAll === "function"
      ? document.querySelectorAll(this.TURN_SELECTORS).length : 0;
  }

  /** Recommande le mode d'export optimal selon l'avancement de la conversation. */
  getRecommendedExportMode() {
    return this.getConversationTurnCount() >= 2 || this.getTotalEstimatedTokens() >= 15000
      ? "skeleton" : "full";
  }

  /** Indique si un export volumineux nécessite une confirmation utilisateur explicite. */
  shouldConfirmHeavyExport(estimatedTokens) {
    return Number(estimatedTokens || 0) > this.HEAVY_EXPORT_LIMIT
      && (this.getConversationTurnCount() >= 2 || this.getTotalEstimatedTokens() >= 25000);
  }

  /** Prépare l'état visuel (pass/warn/fail), le libellé N / Max tok et l'infobulle. */
  formatBadgeState() {
    const total = this.getTotalEstimatedTokens();
    const { max, warn, critical } = this.getThresholds();
    const curStr = this.formatCompactNumber(total);
    const maxStr = this.formatCompactNumber(max);
    const label = `📊 ${curStr} / ${maxStr} tok`;
    const howItWorks = "Estimation cumulée (historique DOM + blocs purgés + pièces jointes). Cliquer pour remettre à zéro.";
    if (total >= critical) {
      return { level: "fail", label, title: `Budget critique (${curStr} / ${maxStr} tok) : ouvrez un Nouveau chat.\n${howItWorks}` };
    }
    if (total >= warn) {
      return { level: "warn", label, title: `Budget élevé (${curStr} / ${maxStr} tok) : privilégiez Squelette ou Code.\n${howItWorks}` };
    }
    return { level: "pass", label, title: `Budget confortable (${curStr} / ${maxStr} tok).\n${howItWorks}` };
  }
}
window.GmcTokenBudgetManager = TokenBudgetManager;

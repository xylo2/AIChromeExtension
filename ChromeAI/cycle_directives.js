// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Analyse de la réponse IA, détection de streaming et collecte des fichiers en attente.
 */
class CycleDirectivesHelper {
  /** Détecte si l'IA est encore en train de générer sa réponse dans le DOM. */
  isAssistantStreaming() {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return false;
    const stopSel = [
      'button[aria-label*="Arrêter" i]',
      'button[aria-label*="Stop" i]',
      'button[title*="Arrêter" i]',
      'button[title*="Stop" i]',
      '[data-testid*="stop" i]',
      '.ds-icon-button--stop',
      '.stop-generating'
    ].join(", ");
    for (const el of Array.from(document.querySelectorAll(stopSel))) {
      if (el.closest?.(".gmc-floating-bar, .gmc-git-panel, .gmc-autosuite-banner")) continue;
      if (el.disabled || el.offsetParent === null) continue;
      return true;
    }
    return false;
  }

  /** Retourne les événements [ATTENTE] non encore résolus dans l'historique du watcher. */
  collectPendingIncompleteFiles(watcherState) {
    const latest = new Map();
    const history = Array.isArray(watcherState?.recentEvents) ? watcherState.recentEvents : [];
    const list = watcherState?.lastEvent ? [...history, watcherState.lastEvent] : history;
    for (const rawEv of list) {
      const clean = String(rawEv || "").trim();
      const m = clean.match(/^\[[^\]]+\]\s+([^\s(]+)/);
      if (m) latest.set(m.at(1), clean);
    }
    return Array.from(latest.values()).filter((ev) => /^\[ATTENTE\]/i.test(ev));
  }

  /** Extrait le texte de la dernière réponse de l'assistant hors blocs de code. */
  readLastAssistantProse() {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return "";
    const turns = Array.from(document.querySelectorAll(".ds-markdown, .ds-message, model-response, message-content"));
    const lastTurn = turns.at(-1);
    if (!lastTurn) return "";
    const parts = [];
    for (const node of Array.from(lastTurn.querySelectorAll?.("p, li, div, span") || [])) {
      if (node.closest?.("pre, code, .gmc-placeholder, .gmc-floating-bar")) continue;
      if (node.children && node.children.length > 0) continue;
      const t = String(node.textContent || "").trim();
      if (t) parts.push(t);
    }
    const raw = parts.length > 0 ? parts.join("\n") : String(lastTurn.textContent || "");
    return raw.replace(/[*_`]+/g, "").trim();
  }

  /** Détermine la directive attendue par l'IA ('tests', 'continue' ou ''). */
  detectDirective(prose) {
    const noAccents = String(prose || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const clean = noAccents.toLowerCase().replace(/[^a-z0-9\s?-]+/g, " ").replace(/\s+/g, " ").trim();
    if (!clean) return "";
    if (/\b(?:lancer|executer|relancer|demarrer|jouer|passer)\s+(?:la suite de |les )?tests?\b/.test(clean)) return "tests";
    if (/\b(?:continue|suite)\b/.test(clean) && /(?:partie suivante|recevoir|repond|dire|dis|dites|ecri|tape|envoie|indique|demande|saisi|attend|\?)/.test(clean)) return "continue";
    return "";
  }
}
window.GmcCycleDirectivesHelper = CycleDirectivesHelper;

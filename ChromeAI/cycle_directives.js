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

  /** Indique si le chemin correspond à un fichier code, config ou test (hors docs .md). */
  isCodeOrTestPath(filePath) {
    const clean = String(filePath || "").trim().toLowerCase();
    return Boolean(clean && !clean.endsWith(".md") && !clean.endsWith(".txt"));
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

  /** Détecte un message d'échec ou de plantage de génération de l'assistant IA. */
  isAiCrashMessage(cleanProse) {
    return /(?:aucune reponse ne soit disponible|essayez de demander autre chose|no response (?:is )?available|try asking something else|une erreur s est produite|something went wrong|server is busy|network error)/i.test(cleanProse);
  }

  /** Détecte une invite explicite (impérative ou interrogative) à répondre Continue. */
  hasExplicitContinueInvite(clean, hasQuestion) {
    if (/\b(?:continue\w*|suite)\b/.test(clean) && /(?:partie suivante|fichier suivant|lot suivant|recevoir|repond\w*|dire|dis|dites|ecri\w*|tape\w*|envoie\w*|indique\w*|demande\w*|saisi\w*|attend\w*|\?)/.test(clean)) return true;
    const tail = clean.slice(-240);
    const mentionsFile = /\b[\w./-]+\.(?:py|js|ts|jsx|tsx|css|html|json|ini|yml|yaml|md)\b/.test(tail);
    const invitesNext = /\b(?:passer a|poursuiv\w*|gener\w*|modifi\w*|livr\w*|trait\w*|etape suivante|prochain fichier|continu\w*)\b/.test(tail);
    return Boolean(hasQuestion && (mentionsFile || invitesNext));
  }

  /** Détermine la directive attendue par l'IA ('ai_crash', 'continue', 'resend_inquiry', 'tests' ou ''). */
  detectDirective(prose) {
    const raw = String(prose || "").trim();
    if (!raw) return "";
    const noAccents = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const clean = noAccents.toLowerCase().replace(/[^a-z0-9\s?.\/_-]+/g, " ").replace(/\s+/g, " ").trim();
    if (!clean) return "";
    if (this.isAiCrashMessage(clean)) return "ai_crash";
    const hasQuestion = raw.includes("?");
    if (hasQuestion && /\b(?:manqu\w*|renvo\w*|reemet\w*|partie\w*|fragment\w*|incomplet\w*)\b/.test(clean)) {
      return "resend_inquiry";
    }
    if (this.hasExplicitContinueInvite(clean, hasQuestion)) return "continue";
    if (/\b(?:lancer|executer|relancer|demarrer|jouer|passer)\s+(?:la suite de |les )?tests?\b/.test(clean)) return "tests";
    return "";
  }

  /** Construit la réponse autonome croisant les statuts [ATTENTE] du watcher. */
  buildMissingPartsPrompt(pendingList, explicitQuestion = false) {
    const bt = String.fromCharCode(96);
    if (Array.isArray(pendingList) && pendingList.length > 0) {
      const items = pendingList.map((e) => `- ${bt}${e}${bt}`).join("\n");
      return `⏳ Des fichiers découpés sont encore incomplets côté watcher :\n${items}\nPeux-tu fournir uniquement les blocs/fragments manquants (en blocs courts <= 65 lignes) ?`;
    }
    if (explicitQuestion) {
      return "Tous les fichiers et fragments reçus sont complets et valides côté watcher : rien ne manque, tu peux passer à la suite ou valider les tests.";
    }
    return "";
  }
}
window.GmcCycleDirectivesHelper = CycleDirectivesHelper;

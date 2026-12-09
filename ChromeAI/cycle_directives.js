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

  /** Vérifie que tous les blocs non purgés ont bien atteint leur fin (hors streaming). */
  areBlocksStabilized(blocks) {
    const list = Array.isArray(blocks) ? blocks : [];
    if (list.length === 0) return false;
    const lastBlk = list.at(-1);
    const hasSourceRef = Boolean(lastBlk?.virtualRawCode || lastBlk?.el);
    if (!hasSourceRef) return true;
    const raw = String(lastBlk?.virtualRawCode || lastBlk?.el?.textContent || "");
    if (!raw.trim()) return true;
    const openMatch = raw.match(/===\s*FILE(?:_PART)?:\s*[^\n=]+===/g);
    const endMatch = raw.match(/===\s*END_FILE\s*===/g);
    if (openMatch && (!endMatch || endMatch.length < openMatch.length)) {
      const sib = lastBlk?.el?.parentElement?.nextElementSibling;
      const sibTxt = String(sib?.textContent || "");
      if (!/===\s*END_FILE\s*===/.test(sibTxt) && this.isAssistantStreaming()) return false;
    }
    return true;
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

  /** Extrait le texte de la dernière réponse de l'assistant (DeepSeek + Google AI Mode). */
  readLastAssistantProse() {
    if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return "";
    const turnSel = ".ds-markdown, .ds-message, model-response, message-content, .mZJni, .pWvJNd, [data-scope-id='turn'], [data-aim-turn]";
    const allTurns = Array.from(document.querySelectorAll(turnSel)).filter(
      (n) => !n.closest?.(".gmc-floating-bar, .gmc-git-panel, .gmc-autosuite-banner")
    );
    const leafTurns = allTurns.filter((n) => !allTurns.some((o) => o !== n && n.contains?.(o)));
    const lastTurn = (leafTurns.length > 0 ? leafTurns : allTurns).at(-1);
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
    if (hasQuestion && /\b(?:manqu\w*|renvo\w*|reemet\w*|partie\w*|fragment\w*|incomplet\w*)\b/.test(clean)) return "resend_inquiry";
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
    if (explicitQuestion) return "Tous les fichiers et fragments reçus sont complets et valides côté watcher : rien ne manque, tu peux passer à la suite ou valider les tests.";
    return "";
  }

  /** Calcule le ratio d'utilisation du budget de tokens (0.0 à 1.0+). */
  computeBudgetRatio(budget) {
    if (!budget) return 0;
    if (typeof budget.getUsageRatio === "function") return Number(budget.getUsageRatio()) || 0;
    if (typeof budget.usedTokens === "number" && budget.maxTokens > 0) return budget.usedTokens / budget.maxTokens;
    return budget.formatBadgeState?.()?.level === "fail" ? 0.85 : 0;
  }

  /** Construit les messages d'arrêt ou de relance du cycle automatique. */
  buildSafetyNotice(kind, arg1 = 0, arg2 = 0) {
    const bt = String.fromCharCode(96);
    if (kind === "budget") return `⚠️ Jauge de contexte à ${Math.round(arg1 * 100)}% (seuil de sécurité 75 % atteint) : j'arrête le cycle automatique (Cycle OFF) pour éviter toute troncature. Pense à ouvrir un nouveau chat avant de poursuivre.`;
    if (kind === "max_turns") return `⏸️ Plafond de ${arg1} tours automatiques atteint : je repasse le cycle automatique sur OFF par sécurité. Vérifie l'avancement puis réactive Cycle ON si nécessaire.`;
    if (kind === "max_fails") return "⚠️ Nous en sommes au 4e échec consécutif des tests en mode automatique : repassage sur Cycle OFF. Indique la piste souhaitée.";
    if (kind === "corrupt_red") return `⚠️ Fichier corrompu détecté après copie du bloc rouge (${bt}${arg1}${bt}) : une erreur de syntaxe a été relevée et son cache a été invalidé. Merci de redécouper ce fichier en blocs plus courts (<= 65 lignes par bloc Markdown) et de le régénérer intégralement.`;
    if (arg1 > arg2) return `⚠️ L'assistant IA a planté ${arg1} fois de suite (« aucune réponse disponible ») : j'arrête le cycle automatique (Cycle OFF). Vérifie la session ou ouvre un nouveau chat.`;
    return `⚠️ Ta réponse précédente a planté (${arg1}/${arg2}) : « aucune réponse disponible ». Identifie la cause probante (bloc trop long, caractère spécial, volume de contexte) et livre autrement ce que tu devais produire (en blocs plus courts <= 50 lignes ou en découpant différemment).`;
  }
}
window.GmcCycleDirectivesHelper = CycleDirectivesHelper;

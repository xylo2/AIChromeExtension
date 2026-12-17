// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { resolveSiteAdapter } from "../adapters/index";
import type { CycleDispatchContext, QuotaResetInfo } from "./cycle_quota_helper";
import { CycleQuotaHelper } from "./cycle_quota_helper";

/** Résultat d'analyse d'un tour assistant pour le cycle automatique. */
export interface ResolvedTurnAction {
  action: string;
  turnKey: string;
  pendingList: string[];
  sig: string;
  prose: string;
}

/** Analyse de la réponse IA, détection de directives et construction prompts. */
export class CycleDirectivesHelper {
  readonly quotaHelper: CycleQuotaHelper;
  fallbackTimers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    this.quotaHelper = new CycleQuotaHelper();
  }

  /** Annule les minuteurs d'envoi différé et de reprise quota. */
  clearTimers(): void {
    this.quotaHelper.clearTimers();
    while (this.fallbackTimers.length > 0) {
      const t = this.fallbackTimers.pop();
      if (t !== undefined) clearTimeout(t);
    }
  }

  /** Envoie un prompt au chat en respectant 2 s min et le verrou par tour. */
  dispatchPrompt(
    ctx: CycleDispatchContext,
    prompt: string,
    isEnabledFn: () => boolean,
    immediate = false,
    turnKey = ""
  ): boolean {
    return this.quotaHelper.dispatchPrompt(
      ctx,
      prompt,
      isEnabledFn,
      immediate,
      turnKey
    );
  }
  /** Programme la reprise après quota horaire. */
  scheduleQuotaPause(
    prose: string,
    suiteHelper: {
      scheduleQuotaResume?: (
        delayMs: number,
        labelHHMM: string,
        onResume: () => void,
        onCancel: () => void
      ) => void;
    } | null | undefined,
    onResume: () => void,
    onCancel: () => void
  ): number {
    return this.quotaHelper.scheduleQuotaPause(
      prose,
      suiteHelper,
      onResume,
      onCancel
    );
  }

  /** Détecte si l'IA est encore en train de générer sa réponse. */
  isAssistantStreaming(): boolean {
    return this.quotaHelper.isAssistantStreaming();
  }

  /** Vérifie que tous les blocs non purgés ont bien atteint leur fin. */
  areBlocksStabilized(
    blocks: Array<{ virtualRawCode?: string; el?: Element | null }>
  ): boolean {
    const list = Array.isArray(blocks) ? blocks : [];
    if (list.length === 0) return false;
    const lastBlk = list.at(-1);
    if (!Boolean(lastBlk?.virtualRawCode || lastBlk?.el)) return true;
    const raw = String(lastBlk?.virtualRawCode || lastBlk?.el?.textContent || "");
    if (!raw.trim()) return true;
    const openMatch = raw.match(/===\s*FILE(?:_PART)?:\s*[^\n=]+===/g);
    const endMatch = raw.match(/===\s*END_FILE\s*===/g);
    if (openMatch && (!endMatch || endMatch.length < openMatch.length)) {
      const sibTxt = String(
        lastBlk?.el?.parentElement?.nextElementSibling?.textContent || ""
      );
      if (!/===\s*END_FILE\s*===/.test(sibTxt) && this.isAssistantStreaming()) {
        return false;
      }
    }
    return true;
  }

  /** Retourne les événements [ATTENTE] non encore résolus. */
  collectPendingIncompleteFiles(watcherState: {
    recentEvents?: string[];
    lastEvent?: string | null;
  } | null | undefined): string[] {
    const latest = new Map<string, string>();
    const history = Array.isArray(watcherState?.recentEvents)
      ? watcherState.recentEvents
      : [];
    const list = watcherState?.lastEvent
      ? [...history, watcherState.lastEvent]
      : history;
    for (const rawEv of list) {
      const clean = String(rawEv || "").trim();
      const m = clean.match(/^\[[^\]]+\]\s+([^\s(]+)/);
      if (m) latest.set(m[1], clean);
    }
    return Array.from(latest.values()).filter((ev) => /^\[ATTENTE\]/i.test(ev));
  }
  /** Indique si le chemin correspond à un fichier code ou test. */
  isCodeOrTestPath(filePath: string): boolean {
    const clean = String(filePath || "").trim().toLowerCase();
    return Boolean(clean && !clean.endsWith(".md") && !clean.endsWith(".txt"));
  }

  /** Retourne la liste ordonnée des nœuds de tours assistant visibles. */
  getAssistantTurnNodes(): Element[] {
    if (typeof document?.querySelectorAll !== "function") return [];
    const h = typeof window !== "undefined"
      ? String(window.location?.hostname || "")
      : "";
    const adapter = resolveSiteAdapter(h);
    const skipSel = ".gmc-floating-bar, .gmc-git-panel, .gmc-autosuite-banner";
    const allTurns = Array.from(
      document.querySelectorAll(adapter.turnSelector)
    ).filter((n) => !n.closest?.(skipSel));
    const leafTurns = allTurns.filter(
      (n) => !allTurns.some((o) => o !== n && n.contains?.(o))
    );
    return leafTurns.length > 0 ? leafTurns : allTurns;
  }

  /** Extrait le texte de la dernière réponse de l'assistant. */
  readLastAssistantProse(): string {
    const lastTurn = this.getAssistantTurnNodes().at(-1);
    if (!lastTurn) return "";
    const parts: string[] = [];
    const nodes = Array.from(lastTurn.querySelectorAll?.("p, li, div, span") || []);
    for (const node of nodes) {
      if (node.closest?.("pre, code, .gmc-placeholder, .gmc-floating-bar")) {
        continue;
      }
      if (node.children && node.children.length > 0) continue;
      const t = String(node.textContent || "").trim();
      if (t) parts.push(t);
    }
    const raw = parts.length > 0
      ? parts.join("\n")
      : String(lastTurn.textContent || "");
    return raw.replace(/[*_`]+/g, "").trim();
  }

  /** Calcule une empreinte stable du dernier tour assistant. */
  computeAssistantTurnSnapshot(): { count: number; key: string } {
    const turns = this.getAssistantTurnNodes();
    const prose = this.readLastAssistantProse();
    const count = turns.length;
    if (count === 0 && !prose) return { count: 0, key: "" };
    return {
      count,
      key: `t${count}:${prose.slice(0, 120)}:${prose.slice(-120)}`,
    };
  }
  /** Détecte un message d'échec ou de plantage de génération IA. */
  isAiCrashMessage(cleanProse: string): boolean {
    const crashRe = new RegExp(
      "(?:aucune reponse ne soit disponible|essayez de demander autre chose"
        + "|no response (?:is )?available|try asking something else"
        + "|une erreur s est produite|something went wrong"
        + "|server is busy|network error)",
      "i"
    );
    return crashRe.test(cleanProse);
  }

  /** Détecte une invite explicite annonçant la suite des fichiers. */
  hasExplicitContinueInvite(clean: string, hasQuestion: boolean): boolean {
    const contRe = /\b(?:continue\w*|suite)\b/;
    const inviteKw = new RegExp(
      "(?:partie suivante|fichier suivant|lot suivant|suite des fichiers"
        + "|livrer la suite|recevoir|repond\\w*|dire|dis|dites|ecri\\w*"
        + "|tape\\w*|envoie\\w*|indique\\w*|demande\\w*|saisi\\w*"
        + "|attend\\w*|puis les tests|\\?)"
    );
    if (contRe.test(clean) && inviteKw.test(clean)) return true;
    const tail = clean.slice(-280);
    const tailSeqRe = new RegExp(
      "\\b(?:livrer(?:\\s+\\w+){0,2}\\s+la\\s+suite"
        + "|suite\\s+des\\s+(?:fichiers|parties|blocs)|partie\\s+suivante"
        + "|prochain(?:e)?\\s+(?:fichier|partie|etape)|puis\\s+les\\s+tests)\\b"
    );
    if (tailSeqRe.test(tail)) return true;
    const offerRe = new RegExp(
      "\\b(?:veux tu|souhaites tu|dois je|puis je|je peux)\\s+"
        + "(?:que\\s+je\\s+)?(?:te\\s+|vous\\s+)?"
        + "(?:livr\\w*|fourn\\w*|envoy\\w*|gener\\w*|ecri\\w*|pass\\w*)\\b"
    );
    if (hasQuestion && offerRe.test(tail)) return true;
    const fileExtRe = new RegExp(
      "\\b[\\w./-]+\\.(?:py|js|ts|jsx|tsx|css|html|json|ini|yml|yaml|md)\\b"
    );
    const nextActionRe = new RegExp(
      "\\b(?:passer a|poursuiv\\w*|gener\\w*|modifi\\w*|livr\\w*"
        + "|trait\\w*|etape suivante|prochain fichier|continu\\w*)\\b"
    );
    return Boolean(hasQuestion && (fileExtRe.test(tail) || nextActionRe.test(tail)));
  }

  /** Délègue la détection de quota horaire à CycleQuotaHelper. */
  detectQuotaReset(prose: string, nowMs = Date.now()): QuotaResetInfo | null {
    return this.quotaHelper.detectQuotaReset(prose, nowMs);
  }

  /** Détermine la directive attendue par l'IA. */
  detectDirective(prose: string): string {
    const raw = String(prose || "").trim();
    if (!raw) return "";
    if (this.detectQuotaReset(raw)) return "quota_limit";
    const clean = raw
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9\s?.\/_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) return "";
    if (this.isAiCrashMessage(clean)) return "ai_crash";
    const hasQuestion = raw.includes("?");
    if (this.hasExplicitContinueInvite(clean, hasQuestion)) return "continue";
    const missRe = /\b(?:manqu\w*|renvo\w*|reemet\w*|partie\w*|fragment\w*|incomplet\w*)\b/;
    if (hasQuestion && missRe.test(clean)) return "resend_inquiry";
    const testsRe =
      /\b(?:lancer|executer|relancer|demarrer|jouer|passer)\s+(?:la suite de |les )?tests?\b/;
    return testsRe.test(clean) ? "tests" : "";
  }

  /** Résout l'action prioritaire, la clé de tour et la signature. */
  resolveTurnAction(
    st: { recentEvents?: string[]; lastEvent?: string | null } | null | undefined,
    hasVerifiedCode: boolean,
    crashCount = 0
  ): ResolvedTurnAction {
    const prose = this.readLastAssistantProse();
    const detected = this.detectDirective(prose);
    const turnKey = this.computeAssistantTurnSnapshot().key || `ev:${prose.slice(-120)}`;
    const pendingList = this.collectPendingIncompleteFiles(st);
    const urgent = ["quota_limit", "ai_crash", "resend_inquiry"].includes(detected);
    const action = urgent
      ? detected
      : (detected === "continue" || pendingList.length > 0
        ? "continue"
        : (detected || (hasVerifiedCode ? "tests" : "")));
    const crashTag = action === "ai_crash" ? `:${crashCount}` : "";
    const sig = `${action}${crashTag}:${turnKey}:${pendingList.join(",")}`;
    return { action, turnKey, pendingList, sig, prose };
  }

  /** Construit le prompt Continue (avec consigne au 1er envoi). */
  buildContinuePrompt(isFirst: boolean): string {
    return isFirst
      ? "Continue (et pour tes livraisons suivantes, s'il te reste "
        + "d'autres fichiers ou parties à livrer, demande-moi explicitement "
        + "de répondre Continue avant de passer aux tests)."
      : "Continue";
  }

  /** Construit la réponse autonome croisant les statuts [ATTENTE]. */
  buildMissingPartsPrompt(pendingList: string[], explicitQuestion = false): string {
    const bt = String.fromCharCode(96);
    if (Array.isArray(pendingList) && pendingList.length > 0) {
      const items = pendingList.map((e) => `- ${bt}${e}${bt}`).join("\n");
      return `⏳ Des fichiers découpés sont encore incomplets côté watcher :\n`
        + `${items}\nPeux-tu fournir uniquement les blocs/fragments manquants `
        + "(en blocs courts <= 65 lignes) ?";
    }
    return explicitQuestion
      ? "Tous les fichiers et fragments reçus sont complets et valides "
        + "côté watcher : rien ne manque, tu peux passer à la suite ou "
        + "valider les tests."
      : "";
  }

  /** Calcule le ratio d'utilisation du budget de tokens (0.0 à 1.0+). */
  computeBudgetRatio(budget: CycleDispatchContext["tokenBudget"]): number {
    return this.quotaHelper.computeBudgetRatio(budget);
  }

  /** Construit les messages d'arrêt ou de relance du cycle automatique. */
  buildSafetyNotice(kind: string, arg1: number | string = 0, arg2 = 0): string {
    const bt = String.fromCharCode(96);
    if (kind === "budget") {
      return `⚠️ Jauge de contexte à ${Math.round(Number(arg1) * 100)}% (seuil 75 %) : `
        + "j'arrête le cycle automatique (Cycle OFF). Ouvre un nouveau chat.";
    }
    if (kind === "max_turns") {
      return `⏸️ Plafond de ${arg1} tours automatiques atteint : cycle OFF.`;
    }
    if (kind === "max_fails") {
      return "⚠️ 4e échec consécutif des tests : repassage sur Cycle OFF.";
    }
    if (kind === "corrupt_red") {
      return `⚠️ Fichier corrompu après bloc rouge (${bt}${arg1}${bt}) : `
        + "redécoupe ce fichier en blocs courts (<= 65 lignes).";
    }
    if (Number(arg1) > arg2) {
      return `⚠️ L'assistant IA a planté ${arg1} fois de suite : Cycle OFF.`;
    }
    return `⚠️ Ta réponse précédente a planté (${arg1}/${arg2}) : `
      + "livre autrement en blocs plus courts (<= 50 lignes).";
  }
}

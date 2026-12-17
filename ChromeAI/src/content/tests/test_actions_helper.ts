// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { TestRunnerArgSpec } from "./test_args_menu";

/** État minimal du watcher inspecté pour détecter les fragments en [ATTENTE]. */
export interface WatcherPendingState {
  recentEvents?: string[];
  lastEvent?: string | null;
}

/**
 * Fonctions utilitaires pures pour TestActionsController (extraction KO, couverture, filtres CLI).
 */
export class TestActionsHelper {
  /** Retire le préfixe horaire optionnel HH:MM:SS d'un événement watcher. */
  static stripEventTimestamp(rawEv: string): string {
    return String(rawEv || "").trim().replace(/^\d{2}:\d{2}:\d{2}\s+/, "");
  }

  /** Recense tous les fichiers encore en [ATTENTE] dans l'historique du watcher. */
  static collectPendingIncompleteFiles(st: WatcherPendingState | null | undefined): string[] {
    const latest = new Map<string, string>();
    const history = Array.isArray(st?.recentEvents) ? st.recentEvents : [];
    const list = st?.lastEvent ? [...history, st.lastEvent] : history;
    for (const rawEv of list) {
      const clean = TestActionsHelper.stripEventTimestamp(rawEv);
      const m = clean.match(/^\[[^\]]+\]\s+([^\s(]+)/);
      if (m && m[1]) latest.set(m[1], clean);
    }
    return Array.from(latest.entries())
      .filter(([, ev]) => /^\[ATTENTE\]/i.test(ev))
      .map(([fp]) => fp);
  }

  /** Extrait les noms techniques des tests en échec depuis un rapport Python ou Node.js. */
  static extractFailedTestNames(reportText: string): string[] {
    const names: string[] = [];
    const seen = new Set<string>();
    const pushName = (raw: string | undefined) => {
      const clean = String(raw || "")
        .replace(/\s+->\s+.*$/, "")
        .replace(/\s*\([0-9.]+m?s\)\s*$/, "")
        .trim();
      if (clean && !/\.(?:test|spec)\.(?:js|mjs|cjs|ts)$/i.test(clean) && !seen.has(clean)) {
        seen.add(clean);
        names.push(clean);
      }
    };
    for (const line of String(reportText || "").split("\n")) {
      const trimmed = line.trim();
      const pyMatch = trimmed.match(/^(?:\[DOUBLON\]\s*)?(?:FAIL|ERROR):\s+(.+?)(?:\s+->\s+.*)?$/);
      if (pyMatch) { pushName(pyMatch[1]); continue; }
      const jsMatch = trimmed.match(/^[✖✗]\s+(.+)$/);
      if (jsMatch && !/^failing tests:?$/i.test(String(jsMatch[1] || "").trim())) {
        pushName(jsMatch[1]);
      }
    }
    return names;
  }

  /** Indique si l'échec provient uniquement d'un seuil de couverture insuffisant. */
  static isCoverageOnlyFailure(reportText: string, failedNames: string[]): boolean {
    if (Array.isArray(failedNames) && failedNames.length > 0) return false;
    const clean = String(reportText || "");
    return /(?:COUVERTURE|COVERAGE)[^.\n]*(?:INSUFFISANTE|<|SOUS|SEUIL|ÉCHEC|ECHEC)/i.test(clean)
      || /ÉCHEC\s+COUVERTURE/i.test(clean);
  }
  /** Extrait le pourcentage numérique global depuis le rapport de couverture. */
  static parseCoveragePercent(reportText: string): number | null {
    const m = String(reportText || "").match(/COUVERTURE GLOBALE\s*:\s*([0-9]+(?:\.[0-9]+)?)%/i);
    return m && m[1] ? Number.parseFloat(m[1]) : null;
  }

  /** Tronque un rapport volumineux avant insertion dans le prompt pour économiser les tokens. */
  static truncateReportForPrompt(reportText: string, maxChars = 6500): string {
    const clean = String(reportText || "").trim();
    if (clean.length <= maxChars) return clean;
    return `${clean.slice(0, maxChars).trim()}\n[... ${clean.length - maxChars} caractères tronqués — voir panneau Sortie tests ...]`;
  }

  /** Indique si l'événement concerne un fichier de code (exclut .md, .markdown, .txt, .rst). */
  static isCodeFileEvent(eventStr: string, nonCodeExtRe: RegExp): boolean {
    const clean = TestActionsHelper.stripEventTimestamp(eventStr);
    if (!clean || /^\[(?:ATTENTE|BLOQU[EÉ]|ENT[ÊE]TE CASS[ÉE])\]/i.test(clean)) return false;
    const m = clean.match(/^\[[^\]]+\]\s+([^\s(]+)/);
    return Boolean(m && m[1] && !nonCodeExtRe.test(m[1]));
  }

  /** Retire les options --coverage-file lors d'une relance ciblée KO. */
  static stripCoverageArgs(argv: string[]): string[] {
    const out: string[] = [];
    const list = Array.isArray(argv) ? argv : [];
    for (let i = 0; i < list.length; i += 1) {
      const tok = String(list[i] || "");
      if (tok === "--coverage-file") { i += 1; continue; }
      if (tok.startsWith("--coverage-file=")) continue;
      out.push(list[i]!);
    }
    return out;
  }

  /** Construit les surcharges transitoires d'options CLI pour une relance ciblée KO. */
  static buildFailedOverrides(
    argSpecs: TestRunnerArgSpec[],
    failedList: string[]
  ): Record<string, string> {
    if (!Array.isArray(failedList) || failedList.length === 0) return {};
    const names = new Set((argSpecs || []).map((s) => s.name));
    const overrides: Record<string, string> = {};
    if (names.has("failed_tests")) overrides.failed_tests = JSON.stringify(failedList);
    if (names.has("test_name_pattern")) overrides.test_name_pattern = failedList.join("|");
    return overrides;
  }

  /** Extrait les tests KO effectivement cochés dans extraArgs ou repli sur fallbackList. */
  static resolveChosenFailedTests(
    extraArgs: string[] | null,
    fallbackList: string[],
    argsMenu?: { parseFailedTestsList?: (rawVal: unknown) => string[] } | null
  ): string[] {
    if (Array.isArray(extraArgs)) {
      const idx = extraArgs.indexOf("--failed-tests");
      if (idx >= 0 && idx + 1 < extraArgs.length && argsMenu?.parseFailedTestsList) {
        return argsMenu.parseFailedTestsList(extraArgs[idx + 1]);
      }
      const inlineFlag = extraArgs.find((a) => String(a).startsWith("--failed-tests="));
      if (inlineFlag && argsMenu?.parseFailedTestsList) {
        return argsMenu.parseFailedTestsList(String(inlineFlag).split("=").slice(1).join("="));
      }
    }
    return Array.isArray(fallbackList) ? fallbackList : [];
  }
}

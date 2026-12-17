// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { FileRequestBarDetectorTarget } from "./file_request_bar_ui";
import { FileRequestBarUiHelper } from "./file_request_bar_ui";
import { FileRequestParser } from "./file_request_parser";

/**
 * Détecteur des fichiers cités par l'IA dans la dernière bulle de réponse
 * après fin de rédaction (ou 2,5 s d'inactivité) avec dépôt en un clic.
 */
export class FileRequestDetectorManager implements FileRequestBarDetectorTarget {
  static readonly STREAM_IDLE_FALLBACK_MS = 2500;

  readonly chat: FileRequestBarDetectorTarget["chat"];
  readonly sendBgMessage: FileRequestBarDetectorTarget["sendBgMessage"];
  readonly budget: FileRequestBarDetectorTarget["budget"];
  readonly getActiveProject: () => string;
  readonly onSwitchProject: ((nextProject: string) => void) | null;
  readonly parser: FileRequestParser;

  lastSignature = "";
  suppressedSignature = "";
  barEl: HTMLDivElement | null = null;
  isAttaching = false;
  idleScanTimer: ReturnType<typeof setTimeout> | null = null;
  lastObservedTurnLen = -1;
  readonly LEAF_TURN_SEL = [
    "[data-aim-turn]",
    "model-response",
    ".ds-markdown",
    ".ds-message",
    ".pWvJNd",
  ].join(", ");
  readonly OUTER_TURN_SEL = [
    ".mZJni",
    '[data-scope-id="turn"]',
    "[data-turn-id]",
    "message-content",
  ].join(", ");

  constructor(
    chatInjector: FileRequestBarDetectorTarget["chat"],
    sendBgMessage: FileRequestBarDetectorTarget["sendBgMessage"],
    tokenBudget: FileRequestBarDetectorTarget["budget"] = null,
    getActiveProjectFn: (() => string) | null = null,
    onSwitchProjectFn: ((nextProject: string) => void) | null = null
  ) {
    this.chat = chatInjector;
    this.sendBgMessage = sendBgMessage;
    this.budget = tokenBudget;
    this.getActiveProject = typeof getActiveProjectFn === "function"
      ? getActiveProjectFn
      : () => "";
    this.onSwitchProject = typeof onSwitchProjectFn === "function"
      ? onSwitchProjectFn
      : null;
    this.parser = new FileRequestParser();
  }

  /** Délègue l'extraction des chemins candidats à FileRequestParser. */
  extractCandidatePaths(turnEl: Element | null): string[] {
    return this.parser.extractCandidatePaths(turnEl);
  }

  /** Mesure la longueur du texte du tour sans nos propres barres injectées. */
  private _measureTurnProseLength(turnEl: Element | null): number {
    if (!turnEl) return 0;
    return this.parser.extractProseWithoutPre(turnEl).trim().length;
  }

  /** Indique si un conteneur DOM est visible. */
  isTurnVisible(el: Element | null): boolean {
    if (!el || el.isConnected === false) return false;
    if (typeof window === "undefined" || !window.getComputedStyle) return true;
    try {
      const st = window.getComputedStyle(el);
      return st.display !== "none" && st.visibility !== "hidden";
    } catch {
      return true;
    }
  }

  /** Indique si l'IA est actuellement en train de rédiger sa réponse. */
  isAiGenerating(): boolean {
    if (typeof document?.querySelectorAll !== "function") return false;
    const stopSel = [
      "button[aria-label*='Arrêter']",
      "button[aria-label*='Stop']",
      "button[aria-label*='Cancel']",
      ".ds-icon-button[aria-label*='Stop']",
      ".ds-icon-button[aria-label*='Arrêter']",
    ].join(", ");
    const btns = Array.from(document.querySelectorAll<HTMLButtonElement>(stopSel));
    return btns.some((b) => !b.disabled && this.isTurnVisible(b));
  }

  /** Annule le minuteur de sécurité d'inactivité en attente. */
  clearIdleTimer(): void {
    if (this.idleScanTimer) {
      clearTimeout(this.idleScanTimer);
      this.idleScanTimer = null;
    }
  }
  /** Retourne le dernier conteneur de réponse de l'assistant. */
  findLastAssistantTurn(): Element | null {
    if (typeof document?.querySelectorAll !== "function") return null;
    const ownSel = ".gmc-floating-bar, .gmc-git-panel, .gmc-file-req-bar";
    /** Indique si le nœud appartient à l'interface de l'extension. */
    const isOwn = (el: Element) => Boolean(el.closest?.(ownSel));
    /** Sélectionne le dernier tour feuille contenant des candidats. */
    const pickBest = (sel: string): Element | null => {
      const all = Array.from(document.querySelectorAll(sel)).filter(
        (el) => !isOwn(el)
      );
      const leaves = all.filter(
        (el) => !all.some((other) => other !== el && el.contains?.(other))
      );
      const rev = [...leaves].reverse();
      return rev.find(
        (el) => this.isTurnVisible(el) && this.extractCandidatePaths(el).length > 0
      ) || rev.find(
        (el) => this.isTurnVisible(el)
          && String(el.textContent || "").trim().length > 10
      ) || leaves.at(-1) || null;
    };
    const found = pickBest(this.LEAF_TURN_SEL) || pickBest(this.OUTER_TURN_SEL);
    if (found) return found;
    const mains = Array.from(
      document.querySelectorAll("main, [role='main']")
    ).filter((el) => !isOwn(el));
    return mains.at(-1) || null;
  }

  /** Purge le cache de détection et retire la barre. */
  resetCache(): void {
    this.clearIdleTimer();
    this.isAttaching = false;
    this.lastObservedTurnLen = -1;
    this.lastSignature = "";
    this.suppressedSignature = "";
    if (this.barEl) {
      this.barEl.remove();
      this.barEl = null;
    }
  }

  /** Supprime la barre d'action injectée et mémorise la signature. */
  clearBar(suppressCurrent = false): void {
    if (suppressCurrent && this.lastSignature) {
      this.suppressedSignature = this.lastSignature;
    }
    if (this.barEl) {
      this.barEl.remove();
      this.barEl = null;
    }
  }

  /** Dépose les fichiers résolus via FileRequestBarUiHelper. */
  attachResolvedBundle(
    paths: string[],
    includeTests: boolean,
    attachBtn: HTMLButtonElement
  ): void {
    FileRequestBarUiHelper.attachResolvedBundle(
      this,
      paths,
      includeTests,
      attachBtn
    );
  }

  /** Construit et insère la barre compacte en pied de bulle IA. */
  renderActionBar(
    turnEl: Element | null,
    foundPaths: string[],
    relatedTests: string[],
    missingPaths: string[] = [],
    suggestedProject = ""
  ): void {
    this.barEl = FileRequestBarUiHelper.renderActionBar(
      this,
      turnEl,
      foundPaths,
      relatedTests,
      missingPaths,
      suggestedProject
    );
  }

  /** Interroge le watcher pour résoudre les chemins candidats détectés. */
  private _resolveAndRenderTurn(
    turnEl: Element | null,
    candidates: string[],
    proj: string,
    sig: string
  ): void {
    if (!this.sendBgMessage) return;
    const msg = {
      type: "RESOLVE_REQUESTED_FILES",
      paths: candidates,
      includeTests: false,
      project: proj,
    };
    this.sendBgMessage(msg, (res) => {
      if (this.suppressedSignature === sig || this.isAttaching) return;
      const hasFound = Boolean(
        res?.ok
        && Array.isArray(res.found_paths)
        && res.found_paths.length > 0
      );
      if (!hasFound || !res?.found_paths) {
        this.lastSignature = "";
        this.clearBar(false);
        return;
      }
      this.renderActionBar(
        turnEl,
        res.found_paths,
        Array.isArray(res.related_test_paths) ? res.related_test_paths : [],
        Array.isArray(res.missing_paths) ? res.missing_paths : [],
        res.suggested_project || ""
      );
    });
  }

  /** Exécute l'analyse immédiate sur le tour IA stabilisé. */
  private _scanStabilizedTurn(turnEl: Element | null): void {
    this.clearIdleTimer();
    if (this.isAttaching) return;
    const candidates = this.extractCandidatePaths(turnEl);
    if (candidates.length === 0) {
      this.lastSignature = "";
      this.clearBar(false);
      return;
    }
    const proj = String(this.getActiveProject() || "").trim();
    const textLen = this._measureTurnProseLength(turnEl);
    const sig = `${proj}|${textLen}|${candidates.join(",")}`;
    const barAlive = Boolean(
      this.barEl
      && this.barEl.isConnected !== false
      && turnEl?.contains?.(this.barEl)
    );
    if (
      sig === this.suppressedSignature
      || (sig === this.lastSignature && barAlive)
    ) {
      return;
    }
    this.suppressedSignature = "";
    this.lastSignature = sig;
    this._resolveAndRenderTurn(turnEl, candidates, proj, sig);
  }

  /** Attend la fin de rédaction de l'IA (ou 2,5 s d'inactivité) avant de scanner. */
  scanLastTurn(watcherRunning = true, bypassStreamWait = false): void {
    if (!watcherRunning || !this.sendBgMessage) {
      this.clearIdleTimer();
      this.clearBar(false);
      return;
    }
    if (this.isAttaching) return;
    const turnEl = this.findLastAssistantTurn();
    const curLen = this._measureTurnProseLength(turnEl);
    if (!bypassStreamWait && this.isAiGenerating()) {
      if (curLen !== this.lastObservedTurnLen || !this.idleScanTimer) {
        this.lastObservedTurnLen = curLen;
        this.clearIdleTimer();
        this.idleScanTimer = setTimeout(() => {
          this.idleScanTimer = null;
          this.scanLastTurn(true, true);
        }, FileRequestDetectorManager.STREAM_IDLE_FALLBACK_MS);
      }
      return;
    }
    this.lastObservedTurnLen = curLen;
    this._scanStabilizedTurn(turnEl);
  }
}

const g = globalThis as Record<string, unknown>;
g.GmcFileRequestDetectorManager = FileRequestDetectorManager;
if (typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).GmcFileRequestDetectorManager =
    FileRequestDetectorManager;
}

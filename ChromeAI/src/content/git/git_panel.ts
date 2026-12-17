// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { PromptTemplatesManager } from "../prompts/prompt_templates";
import type { GitRunnerReply } from "./git_commit_runner";
import { GitCommitRunnerHelper } from "./git_commit_runner";
import { GitCommitUiHelper } from "./git_commit_ui";
import type { GitScanPanelTarget, GitStatusEntry } from "./git_scan_ui_helper";
import { GitScanUiHelper } from "./git_scan_ui_helper";

/** Panneau de sélection Git status, diff, commit et push par projet. */
export class GitPanelManager implements GitScanPanelTarget {
  readonly spill: GitScanPanelTarget["spill"];
  readonly chat: GitScanPanelTarget["chat"] & {
    armMicShield?: (durationMs?: number) => void;
  };
  readonly onVerifySubmitted: ((isDocsFlow: boolean) => void) | null;
  readonly promptTemplates: PromptTemplatesManager;
  readonly uiHelper: GitCommitUiHelper;
  panelEl: HTMLElement | null = null;
  lastValidatedFiles: string[] = [];
  activeProject = "";
  micGuardUntil = 0;
  private _micGuardInstalled = false;

  constructor(
    spillDetector: GitScanPanelTarget["spill"],
    chatInjector: GitPanelManager["chat"],
    onVerifySubmitted: ((isDocsFlow: boolean) => void) | null = null,
    promptTemplates: PromptTemplatesManager | null = null
  ) {
    this.spill = spillDetector;
    this.chat = chatInjector;
    this.onVerifySubmitted = onVerifySubmitted;
    this.promptTemplates = promptTemplates || new PromptTemplatesManager();
    this.uiHelper = new GitCommitUiHelper(chatInjector as never);
  }

  /** Active le bouclier global anti-micro via ChatInjector ou local. */
  armHostMicGuard(durationMs = 2500): void {
    if (typeof this.chat?.armMicShield === "function") {
      this.chat.armMicShield(durationMs);
    }
    this.micGuardUntil = Math.max(this.micGuardUntil, Date.now() + durationMs);
    const skipSel = ".gmc-floating-bar, .gmc-git-panel, "
      + ".gmc-composer-quick-group, .gmc-placeholder";
    if (
      typeof document === "undefined"
      || this._micGuardInstalled
      || typeof document.addEventListener !== "function"
    ) {
      return;
    }
    this._micGuardInstalled = true;
    const micRe = /\b(?:micro|microphone|dict[eé]e|voice|vocal|speech|audio)\b/;
    /** Indique si la cible appartient à un bouton micro de l'hôte. */
    const isMic = (target: EventTarget | null): boolean => {
      const btn = (target as Element | null)?.closest?.("button, [role='button']");
      if (!btn || btn.closest?.(skipSel)) return false;
      const meta = [
        btn.getAttribute?.("aria-label") || "",
        btn.getAttribute?.("title") || "",
        btn.getAttribute?.("data-ved") || "",
        btn.textContent || "",
      ].join(" ").toLowerCase();
      return micRe.test(meta);
    };
    /** Bloque l'événement lorsqu'il vise un bouton micro protégé. */
    const handler = (ev: Event) => {
      if (Date.now() > this.micGuardUntil || !isMic(ev.target)) return;
      ev.preventDefault?.();
      ev.stopPropagation?.();
      ev.stopImmediatePropagation?.();
      (ev.target as HTMLElement | null)?.blur?.();
    };
    for (const evt of ["pointerdown", "mousedown", "click", "focusin"]) {
      document.addEventListener(evt, handler, true);
    }
  }
  /** Récupère le template .md demandé ou alerte s'il est absent. */
  renderTemplateStrict(id: string, vars: Record<string, string | number>): string {
    return this.promptTemplates.renderOrAlert(id, vars);
  }

  /** Construit le prompt depuis prompts/git_verify.md. */
  buildVerifyPrompt(selectedFiles: string[], diffFilename: string): string {
    const count = Array.isArray(selectedFiles) ? selectedFiles.length : 0;
    return this.renderTemplateStrict("git_verify", {
      filename: diffFilename,
      count,
    });
  }

  /** Construit le prompt depuis prompts/git_diff_only.md. */
  buildDiffOnlyPrompt(selectedFiles: string[], diffFilename: string): string {
    const count = Array.isArray(selectedFiles) ? selectedFiles.length : 0;
    return this.renderTemplateStrict("git_diff_only", {
      filename: diffFilename,
      count,
    });
  }

  /** Construit le prompt depuis prompts/git_commit_only.md. */
  buildCommitMessageOnlyPrompt(ctxFilename = "git_commit_context.txt"): string {
    return this.renderTemplateStrict("git_commit_only", {
      filename: ctxFilename,
    });
  }

  /** Retourne le prompt de diff seul ou d'analyse avec docs. */
  buildCommitPrompt(
    selectedFiles: string[],
    diffFilename: string,
    mode: "diff" | "commit" | "verify" = "commit"
  ): string {
    if (mode === "diff") {
      return this.buildDiffOnlyPrompt(selectedFiles, diffFilename);
    }
    return this.buildVerifyPrompt(selectedFiles, diffFilename);
  }

  /** Extrait le texte brut du message de commit sans ses balises. */
  extractCommitMessage(pre: Element): string {
    const lines = this.spill.extractRawCode(pre).split("\n");
    if (lines.length > 0 && this.spill.COMMIT_TAG_REGEX.test(lines[0]!.trim())) {
      lines.shift();
    }
    const endRe = /^(?:(?:#|\/\/)\s*)?=== END_FILE ===\s*$/;
    if (lines.length > 0 && endRe.test(lines.at(-1)!.trim())) {
      lines.pop();
    }
    return lines.join("\n").trim();
  }

  /** Extrait la ligne d'erreur principale d'une sortie git push. */
  extractPushErrorSummary(rawError: string): string {
    const lines = String(rawError || "")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const errRe = /^(?:! \[|fatal:|error:|remote: error)/i;
    return lines.find((l) => errRe.test(l)) || lines[0] || "Erreur git push";
  }

  /** Ferme et retire le panneau de sélection Git du DOM. */
  close(): void {
    this.armHostMicGuard(2500);
    if (typeof document !== "undefined" && (document.activeElement as HTMLElement | null)?.blur) {
      (document.activeElement as HTMLElement).blur();
    }
    if (this.panelEl) {
      this.panelEl.remove();
      this.panelEl = null;
    }
  }

  /** Ouvre ou ferme le panneau de sélection Git selon son état. */
  toggle(entries: GitStatusEntry[], projectName = ""): void {
    if (this.panelEl) {
      this.close();
      return;
    }
    this.open(entries, projectName);
  }

  /** Affiche la liste déplaçable des fichiers modifiés. */
  open(entries: GitStatusEntry[], projectName = ""): void {
    GitScanUiHelper.openPanel(this, entries, projectName);
  }
  /** Injecte le prompt construit après réception du diff Git. */
  private _applyDiffPrompt(
    res: { filename?: string; content?: string; diff?: string },
    selected: string[],
    triggerBtn: HTMLButtonElement,
    mode: "diff" | "commit" | "verify"
  ): void {
    const diffFile = res.filename || "git_changes.diff.txt";
    const prompt = mode === "verify"
      ? this.buildVerifyPrompt(selected, diffFile)
      : this.buildCommitPrompt(selected, diffFile, mode);
    if (!prompt) {
      triggerBtn.textContent = "⚠️ .md manquant";
      return;
    }
    const diffContent = String(res.content || res.diff || "");
    if (diffContent) this.chat?.dropFile?.(diffFile, diffContent, false);
    const isDocsFlow = mode === "commit" || mode === "verify";
    this.chat?.insertPrompt?.(prompt, {
      minDelayMs: 1800,
      maxWaitMs: 7500,
      waitForFile: diffContent ? diffFile : "",
    });
    this.close();
    if (typeof this.onVerifySubmitted === "function") {
      this.onVerifySubmitted(isDocsFlow);
    }
  }

  /** Traite la réponse de GIT_DIFF_SELECTED et injecte le prompt. */
  private _handleDiffResponse(
    res: { ok?: boolean; filename?: string; content?: string; diff?: string } | undefined,
    selected: string[],
    triggerBtn: HTMLButtonElement,
    mode: "diff" | "commit" | "verify"
  ): void {
    if (chrome.runtime?.lastError || !res?.ok) {
      triggerBtn.textContent = "❌ Erreur diff";
      return;
    }
    const tpl = this.promptTemplates;
    const isEmpty = tpl?.templates instanceof Map && tpl.templates.size === 0;
    if (isEmpty && typeof tpl?.syncFromServer === "function") {
      tpl.syncFromServer(this.activeProject, () => {
        this._applyDiffPrompt(res, selected, triggerBtn, mode);
      });
      return;
    }
    this._applyDiffPrompt(res, selected, triggerBtn, mode);
  }

  /** Génère le diff des fichiers cochés, le joint et ferme la popin. */
  submitSelection(
    checkboxes: HTMLInputElement[],
    triggerBtn: HTMLButtonElement,
    actionBtns: HTMLButtonElement[],
    mode: "diff" | "commit" | "verify"
  ): void {
    const selected = checkboxes
      .filter((c) => c.checked)
      .map((c) => c.dataset.path || "")
      .filter(Boolean);
    if (selected.length === 0) return;
    this.lastValidatedFiles = [...selected];
    const proj = this.activeProject;
    if (chrome.storage?.local?.set) {
      chrome.storage.local.set({ savedGitSelectedFiles: this.lastValidatedFiles });
    }
    const origLabels = actionBtns.map((b) => b.textContent);
    actionBtns.forEach((b) => { b.disabled = true; });
    triggerBtn.textContent = "⏳ Diff en cours...";
    const msg = { type: "GIT_DIFF_SELECTED", project: proj, files: selected };
    chrome.runtime.sendMessage(msg, (res) => {
      actionBtns.forEach((b, i) => {
        b.disabled = false;
        b.textContent = origLabels[i] ?? "";
      });
      this._handleDiffResponse(res, selected, triggerBtn, mode);
    });
  }

  /** Récupère le contexte Git/docs et demande le message de commit. */
  requestCommitMessageWithContext(
    sendBgMessage: ((msg: Record<string, unknown>, cb: (res?: GitRunnerReply) => void) => void) | null = null,
    onPrepared: ((prompt: string, ctxBody: string) => void) | null = null,
    explicitProject: string | null = null,
    triggerBtn: HTMLButtonElement | null = null
  ): void {
    GitCommitRunnerHelper.requestCommitMessageWithContext(
      this,
      sendBgMessage,
      onPrepared,
      explicitProject,
      triggerBtn
    );
  }

  /** Injecte les boutons post-commit (Push, Nouveau chat & Exporter). */
  attachPostCommitButtons(bar: HTMLElement): void {
    if (!bar.querySelector(".gmc-git-push-btn")) {
      bar.appendChild(this.uiHelper.createPushButton(bar, this));
    }
    if (!bar.querySelector(".gmc-git-fresh-export-btn")) {
      const fb = this.uiHelper.createFreshExportButton();
      fb.classList.add("gmc-git-fresh-export-btn");
      bar.appendChild(fb);
    }
  }

  /** Détecte les blocs JOURNAL_ENTRY et attache leurs actions. */
  scanJournalBlocks(): void {
    GitScanUiHelper.scanJournalBlocks(this);
  }

  /** Détecte les blocs COMMIT_MESSAGE et attache Commit/Push. */
  scanCommitBlocks(): void {
    GitScanUiHelper.scanCommitBlocks(this);
  }
}

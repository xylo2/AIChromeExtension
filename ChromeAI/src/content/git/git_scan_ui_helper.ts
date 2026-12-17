// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { PanelDragHelper } from "../ui/panel_drag_helper";
import type { GitCommitRunnerTarget, GitRunnerReply } from "./git_commit_runner";
import { GitCommitRunnerHelper } from "./git_commit_runner";

/** Entrée de fichier modifié retournée par /git-status. */
export interface GitStatusEntry {
  status: string;
  path: string;
}

/** Contrat minimal attendu de GitPanelManager pour le rendu et le scan. */
export interface GitScanPanelTarget extends GitCommitRunnerTarget {
  spill: {
    COMMIT_TAG_REGEX: RegExp;
    extractRawCode(el: Element): string;
    findFirstNonEmptyLine(rawText: string): string;
  };
  close(): void;
  armHostMicGuard(durationMs?: number): void;
  submitSelection(
    checkboxes: HTMLInputElement[],
    triggerBtn: HTMLButtonElement,
    actionBtns: HTMLButtonElement[],
    mode: "diff" | "commit" | "verify"
  ): void;
  requestCommitMessageWithContext(
    sendBgMessage: ((msg: Record<string, unknown>, cb: (res?: GitRunnerReply) => void) => void) | null,
    onPrepared?: ((prompt: string, ctxBody: string) => void) | null,
    explicitProject?: string | null,
    triggerBtn?: HTMLButtonElement | null
  ): void;
}

/** Construction de la popin Git et scan des blocs journal/commit. */
export class GitScanUiHelper {
  /** Résout le projet actif effectif de l'onglet. */
  static resolveEffectiveProject(mgr: Pick<GitScanPanelTarget, "activeProject"> | null): string {
    return GitCommitRunnerHelper.resolveEffectiveProject(mgr);
  }

  /** Crée une ligne de case à cocher pour un fichier modifié. */
  static createEntryRow(list: HTMLElement, entry: GitStatusEntry): HTMLInputElement {
    const row = document.createElement("label");
    row.className = "gmc-git-item-row";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = true;
    cb.dataset.path = entry.path;
    const code = document.createElement("span");
    code.className = "gmc-git-status-code";
    code.textContent = entry.status;
    const pathSpan = document.createElement("span");
    pathSpan.className = "gmc-git-item-path";
    pathSpan.textContent = entry.path;
    row.append(cb, code, pathSpan);
    list.appendChild(row);
    return cb;
  }
  /** Construit la barre d'actions de la popin des fichiers modifiés. */
  private static _buildPanelActions(
    mgr: GitScanPanelTarget,
    checkboxes: HTMLInputElement[]
  ): HTMLDivElement {
    const actions = document.createElement("div");
    actions.className = "gmc-git-panel-actions";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gmc-git-btn-close";
    closeBtn.textContent = "Fermer";
    closeBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeBtn.blur?.();
      mgr.close();
    });
    const diffOnlyBtn = document.createElement("button");
    diffOnlyBtn.type = "button";
    diffOnlyBtn.className = "gmc-git-btn-verify";
    diffOnlyBtn.textContent = "📤 Diff seul et fermer";
    diffOnlyBtn.title = "Transmettre uniquement le diff à l'IA";
    const commitBtn = document.createElement("button");
    commitBtn.type = "button";
    commitBtn.className = "gmc-git-btn-validate";
    commitBtn.textContent = "📝 Diff -> Docs & Commit";
    commitBtn.title = "Vérifier le diff et mettre à jour la doc";
    const allBtns = [diffOnlyBtn, commitBtn];
    diffOnlyBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      diffOnlyBtn.blur?.();
      mgr.submitSelection(checkboxes, diffOnlyBtn, allBtns, "diff");
    });
    commitBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      commitBtn.blur?.();
      mgr.submitSelection(checkboxes, commitBtn, allBtns, "commit");
    });
    actions.append(closeBtn, diffOnlyBtn, commitBtn);
    return actions;
  }

  /** Construit et affiche la popin déplaçable des fichiers modifiés. */
  static openPanel(
    mgr: GitScanPanelTarget,
    entries: GitStatusEntry[],
    projectName = ""
  ): void {
    mgr.close();
    mgr.armHostMicGuard(2500);
    mgr.activeProject = String(projectName || "").trim();
    const panel = document.createElement("div");
    panel.className = "gmc-git-panel";
    const evts = ["pointerdown", "mousedown", "click", "keydown", "keyup"];
    for (const evtName of evts) {
      panel.addEventListener(evtName, (e) => e.stopPropagation());
    }
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    const badge = PanelDragHelper.formatProjectBadge(projectName);
    header.textContent = `🔀 Fichiers modifiés${badge} (${entries.length})`;
    const list = document.createElement("div");
    list.className = "gmc-git-panel-list";
    const checkboxes = entries.map(
      (entry) => GitScanUiHelper.createEntryRow(list, entry)
    );
    const actions = GitScanUiHelper._buildPanelActions(mgr, checkboxes);
    panel.append(header, list, actions);
    document.body.appendChild(panel);
    PanelDragHelper.attach(panel, header, "git_panel");
    mgr.panelEl = panel;
  }

  /** Attache la barre d'actions sur un bloc JOURNAL_ENTRY. */
  static attachJournalBar(
    mgr: GitScanPanelTarget,
    pre: Element,
    rawCode: string
  ): void {
    const bar = document.createElement("div");
    bar.className = "gmc-commit-action-bar";
    const insertBtn = document.createElement("button");
    insertBtn.type = "button";
    insertBtn.className = "gmc-git-commit-btn gmc-git-journal-btn";
    insertBtn.textContent = "📊 Insérer dans le journal";
    const revalBtn = document.createElement("button");
    revalBtn.type = "button";
    revalBtn.className = "gmc-git-btn-verify gmc-git-revalidate-btn";
    revalBtn.textContent = "🔄 Revalider la doc";
    revalBtn.title = "Revalider la doc avant COMMIT_MESSAGE";
    revalBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      revalBtn.blur?.();
      mgr.requestCommitMessageWithContext(
        null,
        null,
        GitScanUiHelper.resolveEffectiveProject(mgr),
        revalBtn
      );
    });
    insertBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      insertBtn.blur?.();
      if (!mgr.uiHelper) return;
      insertBtn.disabled = true;
      insertBtn.textContent = "⏳ Insertion...";
      const payload = {
        type: "JOURNAL_ENTRY",
        project: GitScanUiHelper.resolveEffectiveProject(mgr),
        entry: rawCode,
      };
      mgr.uiHelper.sendRuntimeSafe<{ ok?: boolean; duration?: string; error?: string }>(
        payload,
        (res) => {
          if (res?.ok) {
            const dur = res.duration || "OK";
            insertBtn.textContent = `✅ Journal mis à jour (${dur})`;
            insertBtn.classList.add("state-pass");
            bar.querySelector(".gmc-git-error-box")?.remove();
          } else {
            insertBtn.disabled = false;
            insertBtn.textContent = "❌ Échec journal";
            insertBtn.classList.add("state-fail");
            mgr.uiHelper?.renderErrorBox(
              bar,
              "Détail de l'erreur journal",
              res?.error || "Erreur journal inconnue."
            );
          }
        },
        15000
      );
    });
    bar.append(insertBtn, revalBtn);
    pre.parentNode?.insertBefore(bar, pre.nextSibling);
  }
  /** Détecte les blocs JOURNAL_ENTRY et attache leurs actions. */
  static scanJournalBlocks(mgr: GitScanPanelTarget): void {
    const tagRe = /^(?:(?:#|\/\/)\s*)?===\s*JOURNAL_ENTRY\s*===\s*$/;
    for (const pre of Array.from(document.querySelectorAll("pre"))) {
      const done = pre.getAttribute("data-gmc-journal-processed") === "true"
        || pre.getAttribute("data-gmc-purged") === "true";
      if (done) continue;
      const rawCode = mgr.spill.extractRawCode(pre);
      if (!tagRe.test(mgr.spill.findFirstNonEmptyLine(rawCode))) continue;
      pre.setAttribute("data-gmc-journal-processed", "true");
      GitScanUiHelper.attachJournalBar(mgr, pre, rawCode);
    }
  }

  /** Détecte les blocs COMMIT_MESSAGE et attache Commit/Push. */
  static scanCommitBlocks(mgr: GitScanPanelTarget): void {
    GitScanUiHelper.scanJournalBlocks(mgr);
    for (const pre of Array.from(document.querySelectorAll("pre"))) {
      const done = pre.getAttribute("data-gmc-commit-processed") === "true"
        || pre.getAttribute("data-gmc-purged") === "true";
      if (done) continue;
      const raw = mgr.spill.extractRawCode(pre);
      const first = mgr.spill.findFirstNonEmptyLine(raw);
      if (!mgr.spill.COMMIT_TAG_REGEX.test(first)) continue;
      pre.setAttribute("data-gmc-commit-processed", "true");
      const bar = document.createElement("div");
      bar.className = "gmc-commit-action-bar";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gmc-git-commit-btn";
      btn.textContent = "📋✅ Commit";
      btn.title = "Copie le message et exécute git commit";
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        btn.blur?.();
        void GitCommitRunnerHelper.runCommitClick(mgr, pre, bar, btn);
      });
      bar.appendChild(btn);
      pre.parentNode?.insertBefore(bar, pre.nextSibling);
    }
  }
}

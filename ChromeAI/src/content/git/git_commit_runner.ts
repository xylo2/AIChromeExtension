// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { GitCommitUiHelper, ScrollStateSnapshot } from "./git_commit_ui";

/** Réponse retournée par /git-commit-context ou /git-commit. */
export interface GitRunnerReply {
  ok?: boolean;
  error?: string;
  filename?: string;
  content?: string;
  output?: string;
}

/** Contrat minimal attendu de GitPanelManager pour l'exécution du commit. */
export interface GitCommitRunnerTarget {
  activeProject: string;
  lastValidatedFiles: string[];
  panelEl: HTMLElement | null;
  uiHelper: GitCommitUiHelper | null;
  chat: {
    dropFile?: (filename: string, content: string, autoSubmit: boolean) => boolean;
    insertPrompt?: (
      prompt: string,
      opts: boolean | { minDelayMs?: number; maxWaitMs?: number; waitForFile?: string }
    ) => boolean;
  } | null;
  buildCommitMessageOnlyPrompt(ctxFilename?: string): string;
  extractCommitMessage(pre: Element): string;
  extractPushErrorSummary(rawError: string): string;
  attachPostCommitButtons(bar: HTMLElement): void;
}

/** Résolution du projet actif et exécution sécurisée du commit Git. */
export class GitCommitRunnerHelper {
  /** Résout et resynchronise le projet actif effectif de l'onglet. */
  static resolveEffectiveProject(mgr: Pick<GitCommitRunnerTarget, "activeProject"> | null): string {
    let resolved = "";
    if (typeof document !== "undefined" && document.querySelector) {
      const selVal = document.querySelector<HTMLSelectElement>(".gmc-project-select")?.value;
      if (typeof selVal === "string") resolved = selVal.trim();
    }
    if (!resolved) {
      try {
        if (typeof sessionStorage !== "undefined") {
          const pinned = sessionStorage.getItem("gmcTabActiveProject");
          if (pinned !== null && pinned.trim()) resolved = pinned.trim();
        }
      } catch {}
    }
    if (!resolved) {
      resolved = String(mgr?.activeProject || "").trim();
    }
    if (mgr) mgr.activeProject = resolved;
    try {
      if (typeof sessionStorage !== "undefined" && resolved) {
        sessionStorage.setItem("gmcTabActiveProject", resolved);
      }
    } catch {}
    if (chrome.storage?.local?.set && chrome.runtime?.id) {
      try {
        chrome.storage.local.set({ activeWorkspaceProject: resolved });
      } catch {}
    }
    return resolved;
  }

  /** Charge la liste des fichiers sélectionnés en mémoire ou stockage. */
  static async loadCommitFiles(
    mgr: Pick<GitCommitRunnerTarget, "lastValidatedFiles">
  ): Promise<string[]> {
    if (Array.isArray(mgr.lastValidatedFiles) && mgr.lastValidatedFiles.length > 0) {
      return mgr.lastValidatedFiles;
    }
    if (chrome.storage?.local?.get && chrome.runtime?.id) {
      try {
        const st = await chrome.storage.local.get("savedGitSelectedFiles");
        return (st.savedGitSelectedFiles as string[]) || [];
      } catch {
        return [];
      }
    }
    return [];
  }
  /** Pilote l'état visuel (⏳ / ✅ / ❌) d'un bouton de contexte Git. */
  static bindActionFeedback(triggerBtn: HTMLButtonElement | null): {
    succeed(): void;
    fail(errMsg?: string): void;
  } {
    const domBtn = typeof document !== "undefined"
      ? document.querySelector<HTMLButtonElement>(".gmc-commit-msg-btn")
      : null;
    const btn = triggerBtn || domBtn;
    if (!btn) return { succeed() {}, fail() {} };
    const origText = btn.textContent || "";
    const origTitle = btn.title || "";
    /** Applique une classe d'état et un libellé au bouton. */
    const setUi = (cls: string, txt: string, disabled: boolean, title = origTitle) => {
      btn.disabled = disabled;
      btn.classList?.remove("state-running", "state-pass", "state-fail");
      if (cls) btn.classList?.add(cls);
      btn.textContent = txt;
      btn.title = title;
    };
    setUi("state-running", "⏳ Préparation...", true);
    return {
      /** Affiche la confirmation verte pendant 2 secondes. */
      succeed() {
        setUi("state-pass", "✅ Envoyé", false);
        setTimeout(() => setUi("", origText, false), 2000);
      },
      /** Affiche l'état rouge d'échec avec l'erreur en infobulle. */
      fail(errMsg?: string) {
        const detail = String(errMsg || "Erreur contexte commit.");
        setUi("state-fail", "❌ Échec", false, detail);
      },
    };
  }

  /** Récupère le contexte Git/docs et demande le message de commit. */
  static requestCommitMessageWithContext(
    mgr: GitCommitRunnerTarget,
    sendBgMessage: ((msg: Record<string, unknown>, cb: (res?: GitRunnerReply) => void) => void) | null,
    onPrepared: ((prompt: string, ctxBody: string) => void) | null = null,
    explicitProject: string | null = null,
    triggerBtn: HTMLButtonElement | null = null
  ): void {
    if (triggerBtn?.disabled) return;
    const ui = GitCommitRunnerHelper.bindActionFeedback(triggerBtn);
    const files = Array.isArray(mgr.lastValidatedFiles)
      ? mgr.lastValidatedFiles
      : [];
    const proj = typeof explicitProject === "string"
      ? explicitProject.trim()
      : mgr.activeProject;
    /** Prépare le contexte reçu et insère le prompt de commit. */
    const dispatch = (res?: GitRunnerReply | null) => {
      if (res && res.ok === false) {
        ui.fail(res.error || "Erreur contexte commit.");
        return;
      }
      const ctxName = res?.filename || "git_commit_context.txt";
      const ctxBody = res?.ok ? String(res.content || "") : "";
      const prompt = mgr.buildCommitMessageOnlyPrompt(ctxName);
      if (!prompt) {
        ui.fail("Modèle git_commit_only.md manquant.");
        return;
      }
      if (typeof onPrepared === "function") onPrepared(prompt, ctxBody);
      if (ctxBody && typeof mgr.chat?.dropFile === "function") {
        mgr.chat.dropFile(ctxName, ctxBody, false);
      }
      const opts = ctxBody
        ? { minDelayMs: 1500, maxWaitMs: 7000, waitForFile: ctxName }
        : true;
      mgr.chat?.insertPrompt?.(prompt, opts);
      ui.succeed();
    };
    const msg = { type: "GIT_COMMIT_CONTEXT", project: proj, files };
    if (typeof sendBgMessage === "function") {
      sendBgMessage(msg, dispatch);
      return;
    }
    if (chrome?.runtime?.sendMessage) {
      chrome.runtime.sendMessage(msg, (r?: GitRunnerReply) => {
        const runtimeErr = chrome.runtime?.lastError?.message;
        dispatch(runtimeErr ? { ok: false, error: runtimeErr } : r);
      });
      return;
    }
    dispatch(null);
  }
  /** Met à jour l'interface après succès ou échec de GIT_COMMIT. */
  static handleCommitResult(
    mgr: GitCommitRunnerTarget,
    bar: HTMLElement,
    btn: HTMLButtonElement,
    snap: ScrollStateSnapshot,
    res: GitRunnerReply | undefined
  ): void {
    const ui = mgr.uiHelper!;
    if (res?.ok) {
      mgr.lastValidatedFiles = [];
      chrome.storage?.local?.remove?.("savedGitSelectedFiles")?.catch?.(() => {});
      ui.removeTopErrorBanner?.();
      ui.preserveScroll(
        bar,
        () => {
          btn.textContent = "✅ Commit effectué";
          btn.classList.add("state-pass");
          bar.querySelector(".gmc-git-error-box")?.remove();
          mgr.panelEl?.querySelector?.(".gmc-git-error-box")?.remove?.();
          mgr.attachPostCommitButtons(bar);
        },
        snap
      );
      return;
    }
    const fullErr = String(res?.error || "Erreur git commit inconnue.");
    const shortErr = mgr.extractPushErrorSummary(fullErr);
    ui.preserveScroll(
      bar,
      () => {
        btn.disabled = false;
        btn.textContent = "❌ " + shortErr.slice(0, 60);
        btn.title = fullErr;
        btn.classList.add("state-fail");
      },
      snap
    );
    ui.renderErrorBox(bar, "Détail de l'erreur git commit", fullErr, snap);
    ui.showTopErrorBanner?.("Échec du git commit", fullErr);
    if (mgr.panelEl) {
      ui.renderErrorBox(
        mgr.panelEl,
        "Détail de l'erreur git commit",
        fullErr,
        snap
      );
    }
  }

  /** Exécute le commit Git depuis un bloc COMMIT_MESSAGE. */
  static async runCommitClick(
    mgr: GitCommitRunnerTarget,
    pre: Element,
    bar: HTMLElement,
    btn: HTMLButtonElement
  ): Promise<void> {
    const msgText = mgr.extractCommitMessage(pre);
    if (!msgText || !mgr.uiHelper) {
      return;
    }
    const effectiveProj = GitCommitRunnerHelper.resolveEffectiveProject(mgr);
    const snap = mgr.uiHelper.captureScrollState(bar);
    mgr.uiHelper.preserveScroll(
      bar,
      () => {
        btn.disabled = true;
        btn.textContent = "⏳ Commit en cours...";
      },
      snap
    );
    try {
      await navigator.clipboard.writeText(msgText);
    } catch {}
    mgr.uiHelper.restoreScrollState(snap);
    const files = await GitCommitRunnerHelper.loadCommitFiles(mgr);
    const msg = {
      type: "GIT_COMMIT",
      project: effectiveProj,
      message: msgText,
      files,
    };
    mgr.uiHelper.sendRuntimeSafe<GitRunnerReply>(
      msg,
      (res) => {
        GitCommitRunnerHelper.handleCommitResult(mgr, bar, btn, snap, res);
      },
      30000
    );
  }
}

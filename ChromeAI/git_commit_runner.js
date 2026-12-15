// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Résolution du projet actif et exécution sécurisée du commit Git. */
class GitCommitRunnerHelper {
  /** Résout et resynchronise le projet actif effectif de l'onglet. */
  static resolveEffectiveProject(mgr) {
    let resolved = "";
    if (typeof document !== "undefined" && document.querySelector) {
      const selVal = document.querySelector(".gmc-project-select")?.value;
      if (typeof selVal === "string") resolved = selVal.trim();
    }
    if (!resolved) {
      try {
        if (typeof sessionStorage !== "undefined") {
          const pinned = sessionStorage.getItem("gmcTabActiveProject");
          if (pinned !== null && pinned.trim()) resolved = pinned.trim();
        }
      } catch (_err) {
        // sessionStorage indisponible.
      }
    }
    if (!resolved) {
      resolved = String(mgr?.activeProject || "").trim();
    }
    if (mgr) mgr.activeProject = resolved;
    try {
      if (typeof sessionStorage !== "undefined" && resolved) {
        sessionStorage.setItem("gmcTabActiveProject", resolved);
      }
    } catch (_err) {
      // sessionStorage indisponible.
    }
    if (chrome.storage?.local?.set && chrome.runtime?.id) {
      try {
        chrome.storage.local.set({ activeWorkspaceProject: resolved });
      } catch (_err) {
        // storage indisponible.
      }
    }
    return resolved;
  }

  /** Charge la liste des fichiers sélectionnés en mémoire ou stockage. */
  static async loadCommitFiles(mgr) {
    if (Array.isArray(mgr.lastValidatedFiles) && mgr.lastValidatedFiles.length > 0) {
      return mgr.lastValidatedFiles;
    }
    if (chrome.storage?.local?.get && chrome.runtime?.id) {
      try {
        const st = await chrome.storage.local.get("savedGitSelectedFiles");
        return st.savedGitSelectedFiles || [];
      } catch (_err) {
        return [];
      }
    }
    return [];
  }
  /** Met à jour l'interface après succès ou échec de GIT_COMMIT. */
  static handleCommitResult(mgr, bar, btn, snap, res) {
    if (res?.ok) {
      mgr.lastValidatedFiles = [];
      chrome.storage?.local?.remove?.("savedGitSelectedFiles")?.catch?.(() => {});
      mgr.uiHelper?.removeTopErrorBanner?.();
      mgr.uiHelper.preserveScroll(bar, () => {
        btn.textContent = "✅ Commit effectué";
        btn.classList.add("state-pass");
        bar.querySelector(".gmc-git-error-box")?.remove();
        mgr.panelEl?.querySelector?.(".gmc-git-error-box")?.remove?.();
        mgr.attachPostCommitButtons(bar);
      }, snap);
      return;
    }
    const fullErr = String(res?.error || "Erreur git commit inconnue.");
    const shortErr = mgr.extractPushErrorSummary(fullErr);
    mgr.uiHelper.preserveScroll(bar, () => {
      btn.disabled = false;
      btn.textContent = "❌ " + shortErr.slice(0, 60);
      btn.title = fullErr;
      btn.classList.add("state-fail");
    }, snap);
    mgr.uiHelper.renderErrorBox(bar, "Détail de l'erreur git commit", fullErr, snap);
    mgr.uiHelper?.showTopErrorBanner?.("Échec du git commit", fullErr);
    if (mgr.panelEl) {
      mgr.uiHelper.renderErrorBox(
        mgr.panelEl,
        "Détail de l'erreur git commit",
        fullErr,
        snap
      );
    }
  }

  /** Exécute le commit Git depuis un bloc COMMIT_MESSAGE. */
  static async runCommitClick(mgr, pre, bar, btn) {
    const msgText = mgr.extractCommitMessage(pre);
    if (!msgText || !mgr.uiHelper) {
      return;
    }
    const effectiveProj = GitCommitRunnerHelper.resolveEffectiveProject(mgr);
    const snap = mgr.uiHelper.captureScrollState(bar);
    mgr.uiHelper.preserveScroll(bar, () => {
      btn.disabled = true;
      btn.textContent = "⏳ Commit en cours...";
    }, snap);
    try {
      await navigator.clipboard.writeText(msgText);
    } catch (_err) {
      // Presse-papiers indisponible.
    }
    mgr.uiHelper.restoreScrollState(snap);
    const files = await GitCommitRunnerHelper.loadCommitFiles(mgr);
    const msg = {
      type: "GIT_COMMIT",
      project: effectiveProj,
      message: msgText,
      files
    };
    mgr.uiHelper.sendRuntimeSafe(msg, (res) => {
      GitCommitRunnerHelper.handleCommitResult(mgr, bar, btn, snap, res);
    }, 30000);
  }
}

window.GmcGitCommitRunnerHelper = GitCommitRunnerHelper;

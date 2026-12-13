// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Construction de la popin Git et scan des blocs journal/commit. */
class GitScanUiHelper {
  /** Crée une ligne de case à cocher pour un fichier modifié. */
  static createEntryRow(list, entry) {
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

  /** Construit et affiche la popin déplaçable des fichiers modifiés. */
  static openPanel(mgr, entries, projectName = "") {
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
    const fmt = window.GmcPanelDragHelper?.formatProjectBadge;
    const badge = fmt ? fmt(projectName) : ` [${mgr.activeProject || "."}]`;
    header.textContent = `🔀 Fichiers modifiés${badge} (${entries.length})`;
    const list = document.createElement("div");
    list.className = "gmc-git-panel-list";
    const checkboxes = entries.map(
      (entry) => GitScanUiHelper.createEntryRow(list, entry)
    );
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
    panel.append(header, list, actions);
    document.body.appendChild(panel);
    window.GmcPanelDragHelper?.attach?.(panel, header, "git_panel");
    mgr.panelEl = panel;
  }

  /** Attache la barre d'actions sur un bloc JOURNAL_ENTRY. */
  static attachJournalBar(mgr, pre, rawCode) {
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
      mgr.requestCommitMessageWithContext();
    });
    insertBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      insertBtn.blur?.();
      if (!mgr.uiHelper) {
        return;
      }
      insertBtn.disabled = true;
      insertBtn.textContent = "⏳ Insertion...";
      const payload = {
        type: "JOURNAL_ENTRY",
        project: mgr.activeProject,
        entry: rawCode
      };
      mgr.uiHelper.sendRuntimeSafe(payload, (res) => {
        if (res?.ok) {
          const dur = res.duration || "OK";
          insertBtn.textContent = `✅ Journal mis à jour (${dur})`;
          insertBtn.classList.add("state-pass");
          bar.querySelector(".gmc-git-error-box")?.remove();
        } else {
          insertBtn.disabled = false;
          insertBtn.textContent = "❌ Échec journal";
          insertBtn.classList.add("state-fail");
          mgr.uiHelper.renderErrorBox(
            bar,
            "Détail de l'erreur journal",
            res?.error || "Erreur journal inconnue."
          );
        }
      }, 15000);
    });
    bar.append(insertBtn, revalBtn);
    pre.parentNode.insertBefore(bar, pre.nextSibling);
  }

  /** Détecte les blocs JOURNAL_ENTRY et attache leurs actions. */
  static scanJournalBlocks(mgr) {
    const tagRe = /^(?:(?:#|\/\/)\s*)?===\s*JOURNAL_ENTRY\s*===\s*$/;
    for (const pre of document.querySelectorAll("pre")) {
      const done = pre.getAttribute("data-gmc-journal-processed") === "true"
        || pre.getAttribute("data-gmc-purged") === "true";
      if (done) {
        continue;
      }
      const rawCode = mgr.spill.extractRawCode(pre);
      if (!tagRe.test(mgr.spill.findFirstNonEmptyLine(rawCode))) {
        continue;
      }
      pre.setAttribute("data-gmc-journal-processed", "true");
      GitScanUiHelper.attachJournalBar(mgr, pre, rawCode);
    }
  }
  /** Exécute le commit Git depuis un bloc COMMIT_MESSAGE. */
  static async runCommitClick(mgr, pre, bar, btn) {
    const msgText = mgr.extractCommitMessage(pre);
    if (!msgText || !mgr.uiHelper) {
      return;
    }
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
    let files = mgr.lastValidatedFiles;
    if (files.length === 0 && chrome.storage?.local?.get && chrome.runtime?.id) {
      try {
        const st = await chrome.storage.local.get("savedGitSelectedFiles");
        files = st.savedGitSelectedFiles || [];
      } catch (_err) {
        files = [];
      }
    }
    const msg = {
      type: "GIT_COMMIT",
      project: mgr.activeProject,
      message: msgText,
      files
    };
    mgr.uiHelper.sendRuntimeSafe(msg, (res) => {
      if (res?.ok) {
        mgr.lastValidatedFiles = [];
        chrome.storage?.local?.remove?.("savedGitSelectedFiles")?.catch?.(() => {});
        mgr.uiHelper.preserveScroll(bar, () => {
          btn.textContent = "✅ Commit effectué";
          btn.classList.add("state-pass");
          bar.querySelector(".gmc-git-error-box")?.remove();
          mgr.attachPostCommitButtons(bar);
        }, snap);
      } else {
        mgr.uiHelper.preserveScroll(bar, () => {
          btn.disabled = false;
          btn.textContent = "❌ Échec git commit";
          btn.classList.add("state-fail");
        }, snap);
        mgr.uiHelper.renderErrorBox(
          bar,
          "Détail de l'erreur git commit",
          res?.error || "Erreur git commit inconnue.",
          snap
        );
      }
    }, 30000);
  }

  /** Détecte les blocs COMMIT_MESSAGE et attache Commit/Push. */
  static scanCommitBlocks(mgr) {
    GitScanUiHelper.scanJournalBlocks(mgr);
    for (const pre of document.querySelectorAll("pre")) {
      const done = pre.getAttribute("data-gmc-commit-processed") === "true"
        || pre.getAttribute("data-gmc-purged") === "true";
      if (done) {
        continue;
      }
      const raw = mgr.spill.extractRawCode(pre);
      const first = mgr.spill.findFirstNonEmptyLine(raw);
      if (!mgr.spill.COMMIT_TAG_REGEX.test(first)) {
        continue;
      }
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
        GitScanUiHelper.runCommitClick(mgr, pre, bar, btn);
      });
      bar.appendChild(btn);
      pre.parentNode.insertBefore(bar, pre.nextSibling);
    }
  }
}

window.GmcGitScanUiHelper = GitScanUiHelper;

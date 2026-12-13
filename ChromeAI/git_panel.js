// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Panneau de sélection Git status, diff, commit et push par projet. */
class GitPanelManager {
  /** Initialise le détecteur, l'injecteur de chat et les modèles. */
  constructor(
    spillDetector, chatInjector, onVerifySubmitted = null,
    promptTemplates = null
  ) {
    this.spill = spillDetector;
    this.chat = chatInjector;
    this.onVerifySubmitted = onVerifySubmitted;
    const Tpl = window.GmcPromptTemplatesManager;
    this.promptTemplates = promptTemplates || (Tpl ? new Tpl() : null);
    const Ui = window.GmcGitCommitUiHelper;
    this.uiHelper = Ui ? new Ui(chatInjector) : null;
    this.panelEl = null;
    this.lastValidatedFiles = new Array();
    this.activeProject = "";
    this.micGuardUntil = 0;
  }

  /** Active le bouclier global anti-micro via ChatInjector ou local. */
  armHostMicGuard(durationMs = 2500) {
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
    ) return;
    this._micGuardInstalled = true;
    const micRe = /\b(?:micro|microphone|dict[eé]e|voice|vocal|speech|audio)\b/;
    const isMic = (target) => {
      const btn = target?.closest?.("button, [role='button']");
      if (!btn || btn.closest?.(skipSel)) return false;
      const meta = `${btn.getAttribute?.("aria-label") || ""} `
        + `${btn.getAttribute?.("title") || ""} `
        + `${btn.getAttribute?.("data-ved") || ""} `
        + `${btn.textContent || ""}`.toLowerCase();
      return micRe.test(meta);
    };
    const handler = (ev) => {
      if (Date.now() > this.micGuardUntil || !isMic(ev.target)) return;
      ev.preventDefault?.(); ev.stopPropagation?.();
      ev.stopImmediatePropagation?.(); ev.target?.blur?.();
    };
    for (const evt of new Array("pointerdown", "mousedown", "click", "focusin")) {
      document.addEventListener(evt, handler, true);
    }
  }
  /** Récupère le template .md demandé ou alerte s'il est absent. */
  renderTemplateStrict(id, vars) {
    if (typeof this.promptTemplates?.renderOrAlert === "function") {
      return this.promptTemplates.renderOrAlert(id, vars);
    }
    return this.promptTemplates?.render?.(id, vars) || "";
  }
  /** Construit le prompt depuis prompts/git_verify.md. */
  buildVerifyPrompt(selectedFiles, diffFilename) {
    const count = Array.isArray(selectedFiles) ? selectedFiles.length : 0;
    return this.renderTemplateStrict("git_verify", {
      filename: diffFilename, count
    });
  }
  /** Construit le prompt depuis prompts/git_diff_only.md. */
  buildDiffOnlyPrompt(selectedFiles, diffFilename) {
    const count = Array.isArray(selectedFiles) ? selectedFiles.length : 0;
    return this.renderTemplateStrict("git_diff_only", {
      filename: diffFilename, count
    });
  }
  /** Construit le prompt depuis prompts/git_commit_only.md. */
  buildCommitMessageOnlyPrompt(ctxFilename = "git_commit_context.txt") {
    return this.renderTemplateStrict("git_commit_only", {
      filename: ctxFilename
    });
  }
  /** Retourne le prompt de diff seul ou d'analyse avec docs. */
  buildCommitPrompt(selectedFiles, diffFilename, mode = "commit") {
    if (mode === "diff") {
      return this.buildDiffOnlyPrompt(selectedFiles, diffFilename);
    }
    return this.buildVerifyPrompt(selectedFiles, diffFilename);
  }
  /** Extrait le texte brut du message de commit sans ses balises. */
  extractCommitMessage(pre) {
    const lines = this.spill.extractRawCode(pre).split("\n");
    if (lines.length > 0 && this.spill.COMMIT_TAG_REGEX.test(lines.at(0).trim())) {
      lines.shift();
    }
    if (lines.length > 0 && this.spill.END_FILE_REGEX.test(lines.at(-1).trim())) {
      lines.pop();
    }
    return lines.join("\n").trim();
  }
  /** Extrait la ligne d'erreur principale d'une sortie git push. */
  extractPushErrorSummary(rawError) {
    const lines = String(rawError || "").split("\n")
      .map((l) => l.trim()).filter(Boolean);
    const errRe = /^(?:! \[|fatal:|error:|remote: error)/i;
    return lines.find((l) => errRe.test(l)) || lines.at(0) || "Erreur git push";
  }
  /** Ferme et retire le panneau de sélection Git du DOM. */
  close() {
    this.armHostMicGuard(2500);
    if (typeof document !== "undefined" && document.activeElement?.blur) {
      document.activeElement.blur();
    }
    if (this.panelEl) { this.panelEl.remove(); this.panelEl = null; }
  }
  /** Ouvre ou ferme le panneau de sélection Git selon son état. */
  toggle(entries, projectName = "") {
    if (this.panelEl) { this.close(); return; }
    this.open(entries, projectName);
  }
  /** Affiche la liste déplaçable des fichiers modifiés. */
  open(entries, projectName = "") {
    this.close();
    this.armHostMicGuard(2500);
    this.activeProject = String(projectName || "").trim();
    const panel = document.createElement("div");
    panel.className = "gmc-git-panel";
    const evts = new Array(
      "pointerdown", "mousedown", "click", "keydown", "keyup"
    );
    for (const evtName of evts) {
      panel.addEventListener(evtName, (e) => e.stopPropagation());
    }
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    const fmt = window.GmcPanelDragHelper?.formatProjectBadge;
    const badge = fmt ? fmt(projectName) : ` [${this.activeProject || "."}]`;
    header.textContent = `🔀 Fichiers modifiés${badge} (${entries.length})`;
    const list = document.createElement("div");
    list.className = "gmc-git-panel-list";
    const checkboxes = entries.map((entry) => {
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
    });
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
      this.close();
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
    const allBtns = new Array(diffOnlyBtn, commitBtn);
    diffOnlyBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      diffOnlyBtn.blur?.();
      this.submitSelection(checkboxes, diffOnlyBtn, allBtns, "diff");
    });
    commitBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      commitBtn.blur?.();
      this.submitSelection(checkboxes, commitBtn, allBtns, "commit");
    });
    actions.append(closeBtn, diffOnlyBtn, commitBtn);
    panel.append(header, list, actions);
    document.body.appendChild(panel);
    window.GmcPanelDragHelper?.attach?.(panel, header, "git_panel");
    this.panelEl = panel;
  }

  /** Génère le diff des fichiers cochés, le joint et ferme la popin. */
  submitSelection(checkboxes, triggerBtn, actionBtns, mode) {
    const selected = checkboxes
      .filter((c) => c.checked)
      .map((c) => c.dataset.path);
    if (selected.length === 0) return;
    this.lastValidatedFiles = new Array(...selected);
    const proj = this.activeProject;
    if (chrome.storage?.local?.set) {
      chrome.storage.local.set({
        savedGitSelectedFiles: this.lastValidatedFiles
      });
    }
    const origLabels = actionBtns.map((b) => b.textContent);
    actionBtns.forEach((b) => { b.disabled = true; });
    triggerBtn.textContent = "⏳ Diff en cours...";
    const msg = { type: "GIT_DIFF_SELECTED", project: proj, files: selected };
    chrome.runtime.sendMessage(msg, (res) => {
      actionBtns.forEach((b, i) => {
        b.disabled = false;
        b.textContent = origLabels.at(i);
      });
      if (chrome.runtime?.lastError || !res?.ok) {
        triggerBtn.textContent = "❌ Erreur diff";
        return;
      }
      const diffFile = res.filename || "git_changes.diff.txt";
      const prompt = mode === "verify"
        ? this.buildVerifyPrompt(selected, diffFile)
        : this.buildCommitPrompt(selected, diffFile, mode);
      if (!prompt) {
        triggerBtn.textContent = "⚠️ .md manquant";
        return;
      }
      const diffContent = String(res.content || res.diff || "");
      if (diffContent) this.chat.dropFile(diffFile, diffContent, false);
      const isDocsFlow = mode === "commit" || mode === "verify";
      this.chat.insertPrompt(prompt, {
        minDelayMs: 1800,
        maxWaitMs: 7500,
        waitForFile: diffContent ? diffFile : ""
      });
      this.close();
      if (typeof this.onVerifySubmitted === "function") {
        this.onVerifySubmitted(isDocsFlow);
      }
    });
  }

  /** Récupère le contexte Git/docs et demande le message de commit. */
  requestCommitMessageWithContext(
    sendBgMessage, onPrepared = null, explicitProject = null
  ) {
    const files = Array.isArray(this.lastValidatedFiles)
      ? this.lastValidatedFiles
      : new Array();
    const proj = typeof explicitProject === "string"
      ? explicitProject.trim()
      : this.activeProject;
    const dispatch = (res) => {
      const ctxName = res?.filename || "git_commit_context.txt";
      const ctxBody = res?.ok ? String(res.content || "") : "";
      const prompt = this.buildCommitMessageOnlyPrompt(ctxName);
      if (!prompt) return;
      if (typeof onPrepared === "function") onPrepared(prompt, ctxBody);
      if (ctxBody && typeof this.chat?.dropFile === "function") {
        this.chat.dropFile(ctxName, ctxBody, false);
      }
      const opts = ctxBody
        ? { minDelayMs: 1500, maxWaitMs: 7000, waitForFile: ctxName }
        : true;
      this.chat?.insertPrompt?.(prompt, opts);
    };
    const msg = { type: "GIT_COMMIT_CONTEXT", project: proj, files };
    if (typeof sendBgMessage === "function") {
      sendBgMessage(msg, dispatch);
      return;
    }
    if (chrome?.runtime?.sendMessage) {
      chrome.runtime.sendMessage(msg, (r) => {
        void chrome.runtime?.lastError;
        dispatch(r);
      });
      return;
    }
    dispatch(null);
  }
  /** Injecte les boutons post-commit (Push, Nouveau chat & Exporter). */
  attachPostCommitButtons(bar) {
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
  scanJournalBlocks() {
    const tagRe = /^(?:(?:#|\/\/)\s*)?===\s*JOURNAL_ENTRY\s*===\s*$/;
    for (const pre of document.querySelectorAll("pre")) {
      if (
        pre.getAttribute("data-gmc-journal-processed") === "true"
        || pre.getAttribute("data-gmc-purged") === "true"
      ) {
        continue;
      }
      const rawCode = this.spill.extractRawCode(pre);
      if (!tagRe.test(this.spill.findFirstNonEmptyLine(rawCode))) continue;
      pre.setAttribute("data-gmc-journal-processed", "true");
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
        this.requestCommitMessageWithContext();
      });
      insertBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        insertBtn.blur?.();
        if (!this.uiHelper) return;
        insertBtn.disabled = true;
        insertBtn.textContent = "⏳ Insertion...";
        const payload = {
          type: "JOURNAL_ENTRY", project: this.activeProject, entry: rawCode
        };
        this.uiHelper.sendRuntimeSafe(payload, (res) => {
          if (res?.ok) {
            const dur = res.duration || "OK";
            insertBtn.textContent = `✅ Journal mis à jour (${dur})`;
            insertBtn.classList.add("state-pass");
            bar.querySelector(".gmc-git-error-box")?.remove();
          } else {
            insertBtn.disabled = false;
            insertBtn.textContent = "❌ Échec journal";
            insertBtn.classList.add("state-fail");
            this.uiHelper.renderErrorBox(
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
  }

  /** Détecte les blocs COMMIT_MESSAGE et attache Commit/Push. */
  scanCommitBlocks() {
    this.scanJournalBlocks();
    for (const pre of document.querySelectorAll("pre")) {
      if (
        pre.getAttribute("data-gmc-commit-processed") === "true"
        || pre.getAttribute("data-gmc-purged") === "true"
      ) {
        continue;
      }
      const first = this.spill.findFirstNonEmptyLine(
        this.spill.extractRawCode(pre)
      );
      if (!this.spill.COMMIT_TAG_REGEX.test(first)) continue;
      pre.setAttribute("data-gmc-commit-processed", "true");
      const bar = document.createElement("div");
      bar.className = "gmc-commit-action-bar";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gmc-git-commit-btn";
      btn.textContent = "📋✅ Commit";
      btn.title = "Copie le message et exécute git commit";
      btn.addEventListener("click", async (e) => {
        e.preventDefault(); e.stopPropagation();
        e.stopImmediatePropagation?.(); btn.blur?.();
        const msgText = this.extractCommitMessage(pre);
        if (!msgText || !this.uiHelper) return;
        const snap = this.uiHelper.captureScrollState(bar);
        this.uiHelper.preserveScroll(bar, () => {
          btn.disabled = true; btn.textContent = "⏳ Commit en cours...";
        }, snap);
        try { await navigator.clipboard.writeText(msgText); } catch (_err) {}
        this.uiHelper.restoreScrollState(snap);
        let files = this.lastValidatedFiles;
        if (files.length === 0 && chrome.storage?.local?.get
          && chrome.runtime?.id) {
          try {
            const st = await chrome.storage.local.get("savedGitSelectedFiles");
            files = st.savedGitSelectedFiles || new Array();
          } catch (_e) {}
        }
        const msg = {
          type: "GIT_COMMIT", project: this.activeProject,
          message: msgText, files
        };
        this.uiHelper.sendRuntimeSafe(msg, (res) => {
          if (res?.ok) {
            this.lastValidatedFiles = new Array();
            chrome.storage?.local?.remove?.("savedGitSelectedFiles")
              ?.catch?.(() => {});
            this.uiHelper.preserveScroll(bar, () => {
              btn.textContent = "✅ Commit effectué";
              btn.classList.add("state-pass");
              bar.querySelector(".gmc-git-error-box")?.remove();
              this.attachPostCommitButtons(bar);
            }, snap);
          } else {
            this.uiHelper.preserveScroll(bar, () => {
              btn.disabled = false; btn.textContent = "❌ Échec git commit";
              btn.classList.add("state-fail");
            }, snap);
            this.uiHelper.renderErrorBox(
              bar, "Détail de l'erreur git commit",
              res?.error || "Erreur git commit inconnue.", snap
            );
          }
        }, 30000);
      });
      bar.appendChild(btn);
      pre.parentNode.insertBefore(bar, pre.nextSibling);
    }
  }
}
window.GmcGitPanelManager = GitPanelManager;

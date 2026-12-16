// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Panneau de sélection Git status, diff, commit et push par projet. */
class GitPanelManager {
  /** Initialise le détecteur, l'injecteur de chat et les modèles. */
  constructor(
    spillDetector,
    chatInjector,
    onVerifySubmitted = null,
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
    this.lastValidatedFiles = [];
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
    if (typeof document === "undefined" || this._micGuardInstalled
      || typeof document.addEventListener !== "function") return;
    this._micGuardInstalled = true;
    const micRe = /\b(?:micro|microphone|dict[eé]e|voice|vocal|speech|audio)\b/;
    /** Indique si la cible appartient à un bouton micro de l'hôte. */
    const isMic = (target) => {
      const btn = target?.closest?.("button, [role='button']");
      if (!btn || btn.closest?.(skipSel)) return false;
      const meta = [
        btn.getAttribute?.("aria-label") || "",
        btn.getAttribute?.("title") || "",
        btn.getAttribute?.("data-ved") || "",
        btn.textContent || ""
      ].join(" ").toLowerCase();
      return micRe.test(meta);
    };
    /** Bloque l'événement lorsqu'il vise un bouton micro protégé. */
    const handler = (ev) => {
      if (Date.now() > this.micGuardUntil || !isMic(ev.target)) return;
      ev.preventDefault?.();
      ev.stopPropagation?.();
      ev.stopImmediatePropagation?.();
      ev.target?.blur?.();
    };
    for (const evt of ["pointerdown", "mousedown", "click", "focusin"]) {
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
      filename: diffFilename,
      count
    });
  }
  /** Construit le prompt depuis prompts/git_diff_only.md. */
  buildDiffOnlyPrompt(selectedFiles, diffFilename) {
    const count = Array.isArray(selectedFiles) ? selectedFiles.length : 0;
    return this.renderTemplateStrict("git_diff_only", {
      filename: diffFilename,
      count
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
    if (this.panelEl) {
      this.panelEl.remove();
      this.panelEl = null;
    }
  }

  /** Ouvre ou ferme le panneau de sélection Git selon son état. */
  toggle(entries, projectName = "") {
    if (this.panelEl) {
      this.close();
      return;
    }
    this.open(entries, projectName);
  }

  /** Affiche la liste déplaçable des fichiers modifiés. */
  open(entries, projectName = "") {
    window.GmcGitScanUiHelper?.openPanel(this, entries, projectName);
  }

  /** Injecte le prompt construit après réception du diff Git. */
  _applyDiffPrompt(res, selected, triggerBtn, mode) {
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
  }
  /** Traite la réponse de GIT_DIFF_SELECTED et injecte le prompt. */
  _handleDiffResponse(res, selected, triggerBtn, mode) {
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
  submitSelection(checkboxes, triggerBtn, actionBtns, mode) {
    const selected = checkboxes
      .filter((c) => c.checked)
      .map((c) => c.dataset.path);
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
        b.textContent = origLabels.at(i);
      });
      this._handleDiffResponse(res, selected, triggerBtn, mode);
    });
  }

  /** Récupère le contexte Git/docs et demande le message de commit. */
  requestCommitMessageWithContext(
    sendBgMessage,
    onPrepared = null,
    explicitProject = null,
    triggerBtn = null
  ) {
    const runner = window.GmcGitCommitRunnerHelper;
    if (runner?.requestCommitMessageWithContext) {
      runner.requestCommitMessageWithContext(
        this, sendBgMessage, onPrepared, explicitProject, triggerBtn
      );
      return;
    }
    const files = Array.isArray(this.lastValidatedFiles)
      ? this.lastValidatedFiles
      : [];
    const proj = typeof explicitProject === "string"
      ? explicitProject.trim() : this.activeProject;
    /** Prépare le contexte reçu et insère le prompt de commit. */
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
        dispatch(chrome.runtime?.lastError ? null : r);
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
    window.GmcGitScanUiHelper?.scanJournalBlocks(this);
  }

  /** Détecte les blocs COMMIT_MESSAGE et attache Commit/Push. */
  scanCommitBlocks() {
    window.GmcGitScanUiHelper?.scanCommitBlocks(this);
  }
}
window.GmcGitPanelManager = GitPanelManager;

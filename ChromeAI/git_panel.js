// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Panneau de sélection Git status, génération du diff, commit et push origin HEAD par projet. */
class GitPanelManager {
  /** Initialise le détecteur de balises, l'injecteur de chat et les modèles de prompts. */
  constructor(spillDetector, chatInjector, onVerifySubmitted = null, promptTemplates = null) {
    this.spill = spillDetector; this.chat = chatInjector;
    this.onVerifySubmitted = onVerifySubmitted;
    this.promptTemplates = promptTemplates || (window.GmcPromptTemplatesManager ? new window.GmcPromptTemplatesManager() : null);
    this.uiHelper = window.GmcGitCommitUiHelper ? new window.GmcGitCommitUiHelper(chatInjector) : null;
    this.panelEl = null; this.lastValidatedFiles = new Array();
    this.activeProject = "";
    this.micGuardUntil = 0;
  }

  /** Active le bouclier global anti-micro via ChatInjector (avec repli local). */
  armHostMicGuard(durationMs = 2500) {
    if (typeof this.chat?.armMicShield === "function") this.chat.armMicShield(durationMs);
    this.micGuardUntil = Math.max(this.micGuardUntil, Date.now() + durationMs);
    if (typeof document === "undefined" || this._micGuardInstalled || typeof document.addEventListener !== "function") return;
    this._micGuardInstalled = true;
    const isNativeMicControl = (target) => {
      if (!target || typeof target.closest !== "function") return false;
      const btn = target.closest("button, [role='button']");
      if (!btn || btn.closest?.(".gmc-floating-bar, .gmc-git-panel, .gmc-composer-quick-group, .gmc-placeholder")) return false;
      const meta = `${btn.getAttribute?.("aria-label") || ""} ${btn.getAttribute?.("title") || ""} ${btn.getAttribute?.("data-ved") || ""} ${btn.textContent || ""}`.toLowerCase();
      return /\b(?:micro|microphone|dict[eé]e|voice|vocal|speech|audio)\b/.test(meta);
    };
    const guardHandler = (ev) => {
      if (Date.now() > this.micGuardUntil || !isNativeMicControl(ev.target)) return;
      ev.preventDefault?.(); ev.stopPropagation?.(); ev.stopImmediatePropagation?.(); ev.target?.blur?.();
    };
    for (const evtName of new Array("pointerdown", "mousedown", "click", "focusin")) {
      document.addEventListener(evtName, guardHandler, true);
    }
  }

  /** Récupère le template .md demandé ou alerte l'utilisateur s'il est absent. */
  renderTemplateStrict(id, vars) {
    if (typeof this.promptTemplates?.renderOrAlert === "function") {
      return this.promptTemplates.renderOrAlert(id, vars);
    }
    return this.promptTemplates?.render?.(id, vars) || "";
  }
  /** Construit le prompt depuis prompts/git_verify.md (alerte si absent). */
  buildVerifyPrompt(selectedFiles, diffFilename) {
    const count = Array.isArray(selectedFiles) ? selectedFiles.length : 0;
    return this.renderTemplateStrict("git_verify", { filename: diffFilename, count });
  }

  /** Construit le prompt depuis prompts/git_diff_only.md (alerte si absent). */
  buildDiffOnlyPrompt(selectedFiles, diffFilename) {
    const count = Array.isArray(selectedFiles) ? selectedFiles.length : 0;
    return this.renderTemplateStrict("git_diff_only", { filename: diffFilename, count });
  }

  /** Construit le prompt depuis prompts/git_commit_only.md (alerte si absent). */
  buildCommitMessageOnlyPrompt(contextFilename = "git_commit_context.txt") {
    return this.renderTemplateStrict("git_commit_only", { filename: contextFilename });
  }
  /** Retourne le prompt de diff seul ou d'analyse avec mise à jour documentaire. */
  buildCommitPrompt(selectedFiles, diffFilename, mode = "commit") {
    if (mode === "diff") return this.buildDiffOnlyPrompt(selectedFiles, diffFilename);
    return this.buildVerifyPrompt(selectedFiles, diffFilename);
  }

  /** Extrait le texte brut du message de commit en retirant les balises d'encadrement. */
  extractCommitMessage(pre) {
    const lines = this.spill.extractRawCode(pre).split("\n");
    if (lines.length > 0 && this.spill.COMMIT_TAG_REGEX.test(lines.at(0).trim())) lines.shift();
    if (lines.length > 0 && this.spill.END_FILE_REGEX.test(lines.at(-1).trim())) lines.pop();
    return lines.join("\n").trim();
  }

  /** Extrait la ligne d'erreur principale d'une sortie brute de git push. */
  extractPushErrorSummary(rawError) {
    const lines = String(rawError || "").split("\n").map((l) => l.trim()).filter(Boolean);
    return lines.find((l) => /^(?:! \[|fatal:|error:|remote: error)/i.test(l)) || lines.at(0) || "Erreur git push";
  }

  /** Ferme et retire le panneau de sélection Git du DOM. */
  close() {
    this.armHostMicGuard(2500);
    if (typeof document !== "undefined" && document.activeElement?.blur) document.activeElement.blur();
    if (this.panelEl) { this.panelEl.remove(); this.panelEl = null; }
  }

  /** Ouvre ou ferme le panneau de sélection Git selon son état courant. */
  toggle(entries, projectName = "") { if (this.panelEl) { this.close(); return; } this.open(entries, projectName); }

  /** Affiche la liste déplaçable des fichiers modifiés et ferme à l'envoi. */
  open(entries, projectName = "") {
    this.close();
    this.armHostMicGuard(2500);
    this.activeProject = String(projectName || "").trim();
    const panel = document.createElement("div"); panel.className = "gmc-git-panel";
    for (const evtName of new Array("pointerdown", "mousedown", "click", "keydown", "keyup")) {
      panel.addEventListener(evtName, (e) => e.stopPropagation());
    }
    const header = document.createElement("div"); header.className = "gmc-git-panel-header";
    const projBadge = window.GmcPanelDragHelper?.formatProjectBadge ? window.GmcPanelDragHelper.formatProjectBadge(projectName) : ` [${this.activeProject || "."}]`;
    header.textContent = `🔀 Fichiers modifiés${projBadge} (${entries.length})`;
    const list = document.createElement("div"); list.className = "gmc-git-panel-list";
    const checkboxes = entries.map((entry) => {
      const row = document.createElement("label"); row.className = "gmc-git-item-row";
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = true; cb.dataset.path = entry.path;
      const code = document.createElement("span"); code.className = "gmc-git-status-code"; code.textContent = entry.status;
      const pathSpan = document.createElement("span"); pathSpan.className = "gmc-git-item-path"; pathSpan.textContent = entry.path;
      row.append(cb, code, pathSpan); list.appendChild(row); return cb;
    });
    const actions = document.createElement("div"); actions.className = "gmc-git-panel-actions";
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "gmc-git-btn-close"; closeBtn.textContent = "Fermer";
    closeBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); closeBtn.blur?.(); this.close(); });
    const diffOnlyBtn = document.createElement("button"); diffOnlyBtn.type = "button"; diffOnlyBtn.className = "gmc-git-btn-verify"; diffOnlyBtn.textContent = "📤 Diff seul et fermer";
    diffOnlyBtn.title = "Transmettre uniquement le diff à l'IA sans demander de mise à jour documentaire ni de commit";
    const commitBtn = document.createElement("button"); commitBtn.type = "button"; commitBtn.className = "gmc-git-btn-validate"; commitBtn.textContent = "📝 Diff -> Docs & Commit";
    commitBtn.title = "Réparer les URLs, vérifier le diff et mettre à jour la documentation avant commit";
    const allBtns = new Array(diffOnlyBtn, commitBtn);
    diffOnlyBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); diffOnlyBtn.blur?.(); this.submitSelection(checkboxes, diffOnlyBtn, allBtns, "diff"); });
    commitBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); commitBtn.blur?.(); this.submitSelection(checkboxes, commitBtn, allBtns, "commit"); });
    actions.append(closeBtn, diffOnlyBtn, commitBtn); panel.append(header, list, actions); document.body.appendChild(panel);
    window.GmcPanelDragHelper?.attach?.(panel, header, "git_panel");
    this.panelEl = panel;
  }
  /** Génère le diff des fichiers cochés, le joint et ferme la popin. */
  submitSelection(checkboxes, triggerBtn, actionBtns, mode) {
    const selected = checkboxes.filter((c) => c.checked).map((c) => c.dataset.path);
    if (selected.length === 0) return;
    this.lastValidatedFiles = new Array(...selected);
    const proj = this.activeProject;
    if (chrome.storage?.local?.set) chrome.storage.local.set({ savedGitSelectedFiles: this.lastValidatedFiles });
    const origLabels = actionBtns.map((b) => b.textContent);
    actionBtns.forEach((b) => { b.disabled = true; });
    triggerBtn.textContent = "⏳ Diff en cours...";
    chrome.runtime.sendMessage({ type: "GIT_DIFF_SELECTED", project: proj, files: selected }, (res) => {
      actionBtns.forEach((b, i) => { b.disabled = false; b.textContent = origLabels.at(i); });
      if (chrome.runtime?.lastError || !res?.ok) { triggerBtn.textContent = "❌ Erreur diff"; return; }
      const prompt = mode === "verify" ? this.buildVerifyPrompt(selected, res.filename || "git_changes.diff.txt") : this.buildCommitPrompt(selected, res.filename || "git_changes.diff.txt", mode);
      if (!prompt) { triggerBtn.textContent = "⚠️ .md manquant"; return; }
      const diffName = res.filename || "git_changes.diff.txt", diffContent = String(res.content || res.diff || "");
      if (diffContent) this.chat.dropFile(diffName, diffContent, false);
      const isDocsFlow = mode === "commit" || mode === "verify";
      this.chat.insertPrompt(prompt, { minDelayMs: 1800, maxWaitMs: 7500, waitForFile: diffContent ? diffName : "" });
      this.close();
      if (typeof this.onVerifySubmitted === "function") this.onVerifySubmitted(isDocsFlow);
    });
  }

  /** Récupère le diff courant et la documentation projet, les joint et demande le message de commit. */
  requestCommitMessageWithContext(sendBgMessage, onPrepared = null, explicitProject = null) {
    const files = Array.isArray(this.lastValidatedFiles) ? this.lastValidatedFiles : new Array();
    const proj = typeof explicitProject === "string" ? explicitProject.trim() : this.activeProject;
    const dispatch = (res) => {
      const ctxName = res?.filename || "git_commit_context.txt";
      const ctxBody = res?.ok ? String(res.content || "") : "";
      const prompt = this.buildCommitMessageOnlyPrompt(ctxName);
      if (!prompt) return;
      if (typeof onPrepared === "function") onPrepared(prompt, ctxBody);
      if (ctxBody && typeof this.chat?.dropFile === "function") this.chat.dropFile(ctxName, ctxBody, false);
      this.chat?.insertPrompt?.(prompt, ctxBody ? { minDelayMs: 1500, maxWaitMs: 7000, waitForFile: ctxName } : true);
    };
    const msg = { type: "GIT_COMMIT_CONTEXT", project: proj, files };
    if (typeof sendBgMessage === "function") { sendBgMessage(msg, dispatch); return; }
    if (chrome?.runtime?.sendMessage) { chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime?.lastError; dispatch(r); }); return; }
    dispatch(null);
  }

  /** Injecte les boutons post-commit (Push, Nouveau chat & Exporter). */
  attachPostCommitButtons(bar) {
    if (!bar.querySelector(".gmc-git-push-btn")) bar.appendChild(this.uiHelper.createPushButton(bar, this));
    if (!bar.querySelector(".gmc-git-fresh-export-btn")) {
      const fb = this.uiHelper.createFreshExportButton();
      fb.classList.add("gmc-git-fresh-export-btn");
      bar.appendChild(fb);
    }
  }

  /** Détecte les blocs JOURNAL_ENTRY et propose l'insertion idempotente puis la revalidation. */
  scanJournalBlocks() {
    for (const pre of document.querySelectorAll("pre")) {
      if (pre.getAttribute("data-gmc-journal-processed") === "true" || pre.getAttribute("data-gmc-purged") === "true") continue;
      const rawCode = this.spill.extractRawCode(pre);
      if (!/^(?:(?:#|\/\/)\s*)?===\s*JOURNAL_ENTRY\s*===\s*$/.test(this.spill.findFirstNonEmptyLine(rawCode))) continue;
      pre.setAttribute("data-gmc-journal-processed", "true");
      const bar = document.createElement("div"); bar.className = "gmc-commit-action-bar";
      const insertBtn = document.createElement("button"); insertBtn.type = "button"; insertBtn.className = "gmc-git-commit-btn gmc-git-journal-btn";
      insertBtn.textContent = "📊 Insérer dans le journal";
      const revalBtn = document.createElement("button"); revalBtn.type = "button"; revalBtn.className = "gmc-git-btn-verify gmc-git-revalidate-btn";
      revalBtn.textContent = "🔄 Revalider la doc";
      revalBtn.title = "Revalider la documentation et le journal avant génération de COMMIT_MESSAGE";
      revalBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); revalBtn.blur?.(); this.requestCommitMessageWithContext(); });
      insertBtn.addEventListener("click", (e) => {
        e.preventDefault(); e.stopPropagation(); insertBtn.blur?.();
        if (!this.uiHelper) return;
        insertBtn.disabled = true; insertBtn.textContent = "⏳ Insertion...";
        this.uiHelper.sendRuntimeSafe({ type: "JOURNAL_ENTRY", project: this.activeProject, entry: rawCode }, (res) => {
          if (res?.ok) {
            insertBtn.textContent = `✅ Journal mis à jour (${res.duration || "OK"})`; insertBtn.classList.add("state-pass");
            bar.querySelector(".gmc-git-error-box")?.remove();
          } else {
            insertBtn.disabled = false; insertBtn.textContent = "❌ Échec journal"; insertBtn.classList.add("state-fail");
            this.uiHelper.renderErrorBox(bar, "Détail de l'erreur journal", res?.error || "Erreur journal inconnue.");
          }
        }, 15000);
      });
      bar.append(insertBtn, revalBtn); pre.parentNode.insertBefore(bar, pre.nextSibling);
    }
  }

  /** Détecte les blocs COMMIT_MESSAGE dans la page et leur attache les boutons Commit/Push. */
  scanCommitBlocks() {
    this.scanJournalBlocks();
    for (const pre of document.querySelectorAll("pre")) {
      if (pre.getAttribute("data-gmc-commit-processed") === "true" || pre.getAttribute("data-gmc-purged") === "true") continue;
      if (!this.spill.COMMIT_TAG_REGEX.test(this.spill.findFirstNonEmptyLine(this.spill.extractRawCode(pre)))) continue;
      pre.setAttribute("data-gmc-commit-processed", "true");
      const bar = document.createElement("div"); bar.className = "gmc-commit-action-bar";
      const commitBtn = document.createElement("button"); commitBtn.type = "button"; commitBtn.className = "gmc-git-commit-btn";
      commitBtn.textContent = "📋✅ Commit";
      commitBtn.title = "Copie le message et exécute git commit sur les fichiers sélectionnés";
      commitBtn.addEventListener("click", async (e) => {
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation?.(); commitBtn.blur?.();
        const msgText = this.extractCommitMessage(pre); if (!msgText || !this.uiHelper) return;
        const scrollSnap = this.uiHelper.captureScrollState(bar);
        this.uiHelper.preserveScroll(bar, () => { commitBtn.disabled = true; commitBtn.textContent = "⏳ Commit en cours..."; }, scrollSnap);
        try { await navigator.clipboard.writeText(msgText); } catch (_err) {}
        this.uiHelper.restoreScrollState(scrollSnap);
        let filesToCommit = this.lastValidatedFiles; if (filesToCommit.length === 0 && chrome.storage?.local?.get && chrome.runtime?.id) { try { filesToCommit = (await chrome.storage.local.get("savedGitSelectedFiles")).savedGitSelectedFiles || new Array(); } catch (_e) {} }
        this.uiHelper.sendRuntimeSafe({ type: "GIT_COMMIT", project: this.activeProject, message: msgText, files: filesToCommit }, (res) => {
          if (res?.ok) {
            this.lastValidatedFiles = new Array(); if (chrome.storage?.local?.remove) chrome.storage.local.remove("savedGitSelectedFiles").catch?.(() => {});
            this.uiHelper.preserveScroll(bar, () => { commitBtn.textContent = "✅ Commit effectué"; commitBtn.classList.add("state-pass"); bar.querySelector(".gmc-git-error-box")?.remove(); this.attachPostCommitButtons(bar); }, scrollSnap);
          } else {
            this.uiHelper.preserveScroll(bar, () => { commitBtn.disabled = false; commitBtn.textContent = "❌ Échec git commit"; commitBtn.classList.add("state-fail"); }, scrollSnap);
            this.uiHelper.renderErrorBox(bar, "Détail de l'erreur git commit", res?.error || "Erreur git commit inconnue.", scrollSnap);
          }
        }, 30000);
      }); bar.appendChild(commitBtn); pre.parentNode.insertBefore(bar, pre.nextSibling);
    }
  }
}
window.GmcGitPanelManager = GitPanelManager;

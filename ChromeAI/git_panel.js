// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Panneau de sélection Git status, génération du diff, commit et push origin HEAD. */
class GitPanelManager {
  /** Initialise le détecteur de balises, l'injecteur de chat et les modèles de prompts. */
  constructor(spillDetector, chatInjector, onVerifySubmitted = null, promptTemplates = null) {
    this.spill = spillDetector; this.chat = chatInjector;
    this.onVerifySubmitted = onVerifySubmitted;
    this.promptTemplates = promptTemplates;
    this.uiHelper = window.GmcGitCommitUiHelper ? new window.GmcGitCommitUiHelper(chatInjector) : null;
    this.panelEl = null; this.lastValidatedFiles = [];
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
      ev.preventDefault?.();
      ev.stopPropagation?.();
      ev.stopImmediatePropagation?.();
      ev.target?.blur?.();
    };
    for (const evtName of ["pointerdown", "mousedown", "click", "focusin"]) {
      document.addEventListener(evtName, guardHandler, true);
    }
  }

  /** Construit le prompt demandant à l'IA d'analyser le diff joint puis de proposer un commit. */
  buildVerifyPrompt(selectedFiles, diffFilename) {
    const count = Array.isArray(selectedFiles) ? selectedFiles.length : 0;
    const custom = this.promptTemplates?.render?.("git_verify", { filename: diffFilename, count });
    if (custom) return custom;
    return "Analyse le diff complet joint dans \x60" + diffFilename + "\x60 (" + count + " fichier(s) sélectionné(s)).\n1. **Vérification stricte du diff** : recoupe le `GIT STATUS` avec nos échanges précédents pour vérifier qu'aucun fichier attendu n'est manquant, qu'aucun fichier obsolète/fusionné n'a été oublié en suppression (`D`), et contrôle l'absence de suppression accidentelle, de troncature, de secret ou de régression multi-OS (casse Linux/Windows, séparateurs, `/tmp`).\n2. **Action selon le résultat** :\n   - **S'il y a un problème** : signale l'anomalie et fournis directement la **correction**, sans générer de message de commit.\n   - **S'il n'y a pas un problème** : précise en une phrase que **tout va bien** et propose uniquement le message de commit (balise \x60=== COMMIT_MESSAGE ===\x60, titre et corps en français).";
  }

  /** Construit le prompt transmettant uniquement le diff complet sans demande de commit. */
  buildDiffOnlyPrompt(selectedFiles, diffFilename) {
    const count = Array.isArray(selectedFiles) ? selectedFiles.length : 0;
    const custom = this.promptTemplates?.render?.("git_diff_only", { filename: diffFilename, count });
    if (custom) return custom;
    return "Voici le diff complet des modifications en cours joint dans \x60" + diffFilename + "\x60 (" + count + " fichier(s) sélectionné(s)) pour contexte d'avancement (ne génère pas de message de commit).";
  }
  /** Construit le prompt demandant uniquement le bloc COMMIT_MESSAGE après validation. */
  buildCommitMessageOnlyPrompt() {
    const custom = this.promptTemplates?.render?.("git_commit_only", {});
    if (custom) return custom;
    return "Génère maintenant uniquement le **message de commit** correspondant aux modifications vérifiées ci-dessus (balise \x60=== COMMIT_MESSAGE ===\x60, titre et corps en français).";
  }

  /** Retourne le prompt de diff seul ou d'analyse avec génération de message de commit. */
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
    const panel = document.createElement("div"); panel.className = "gmc-git-panel";
    for (const evtName of ["pointerdown", "mousedown", "click", "keydown", "keyup"]) {
      panel.addEventListener(evtName, (e) => e.stopPropagation());
    }
    const header = document.createElement("div"); header.className = "gmc-git-panel-header";
    const projBadge = window.GmcPanelDragHelper?.formatProjectBadge ? window.GmcPanelDragHelper.formatProjectBadge(projectName) : ` [${String(projectName || "").trim() || "."}]`;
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
    diffOnlyBtn.title = "Transmettre uniquement le diff à l'IA sans demander de message de commit";
    const commitBtn = document.createElement("button"); commitBtn.type = "button"; commitBtn.className = "gmc-git-btn-validate"; commitBtn.textContent = "💬 Diff + Commit et fermer";
    commitBtn.title = "Vérifier le diff et demander à l'IA de générer le message de commit";
    const allBtns = [diffOnlyBtn, commitBtn];
    diffOnlyBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); diffOnlyBtn.blur?.(); this.submitSelection(checkboxes, diffOnlyBtn, allBtns, "diff"); });
    commitBtn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); commitBtn.blur?.(); this.submitSelection(checkboxes, commitBtn, allBtns, "commit"); });
    actions.append(closeBtn, diffOnlyBtn, commitBtn); panel.append(header, list, actions); document.body.appendChild(panel);
    window.GmcPanelDragHelper?.attach?.(panel, header, "git_panel");
    this.panelEl = panel;
  }
  /** Génère le diff des fichiers cochés, le joint au chat et ferme la popin. */
  submitSelection(checkboxes, triggerBtn, actionBtns, mode) {
    const selected = checkboxes.filter((c) => c.checked).map((c) => c.dataset.path); if (selected.length === 0) return;
    this.lastValidatedFiles = [...selected]; if (chrome.storage?.local?.set) chrome.storage.local.set({ savedGitSelectedFiles: this.lastValidatedFiles });
    const origLabels = actionBtns.map((b) => b.textContent); actionBtns.forEach((b) => { b.disabled = true; }); triggerBtn.textContent = "⏳ Diff en cours...";
    chrome.runtime.sendMessage({ type: "GIT_DIFF_SELECTED", files: selected }, (res) => {
      actionBtns.forEach((b, i) => { b.disabled = false; b.textContent = origLabels.at(i); });
      if (!res?.ok) { triggerBtn.textContent = "❌ Erreur diff"; return; }
      const diffName = res.filename || "git_changes.diff.txt", diffContent = String(res.content || res.diff || "");
      if (diffContent) this.chat.dropFile(diffName, diffContent, false);
      this.chat.insertPrompt(mode === "verify" ? this.buildVerifyPrompt(selected, diffName) : this.buildCommitPrompt(selected, diffName, mode), { minDelayMs: 1800, maxWaitMs: 7500, waitForFile: diffContent ? diffName : "" });
      this.close();
      if (typeof this.onVerifySubmitted === "function") this.onVerifySubmitted(mode === "verify");
    });
  }

  /** Injecte les boutons post-commit (Push, Nouveau chat, Journal IA) dans la barre d'action. */
  attachPostCommitButtons(bar) {
    if (!bar.querySelector(".gmc-git-push-btn")) {
      bar.appendChild(this.uiHelper.createPushButton(bar, this));
    }
    if (!bar.querySelector(".gmc-git-fresh-export-btn")) {
      const fb = this.uiHelper.createFreshExportButton();
      fb.classList.add("gmc-git-fresh-export-btn");
      bar.appendChild(fb);
    }
    if (!bar.querySelector(".gmc-git-journal-btn") && this.uiHelper.createJournalButton) {
      const jb = this.uiHelper.createJournalButton();
      jb.classList.add("gmc-git-journal-btn");
      bar.appendChild(jb);
    }
  }

  /** Détecte les blocs COMMIT_MESSAGE dans la page et leur attache les boutons Commit/Push. */
  scanCommitBlocks() {
    for (const pre of document.querySelectorAll("pre")) {
      if (pre.getAttribute("data-gmc-commit-processed") === "true" || pre.getAttribute("data-gmc-purged") === "true") continue;
      if (!this.spill.COMMIT_TAG_REGEX.test(this.spill.findFirstNonEmptyLine(this.spill.extractRawCode(pre)))) continue;
      pre.setAttribute("data-gmc-commit-processed", "true");
      const bar = document.createElement("div"); bar.className = "gmc-commit-action-bar";
      const commitBtn = document.createElement("button"); commitBtn.type = "button"; commitBtn.className = "gmc-git-commit-btn"; commitBtn.textContent = "📋✅ Copier & git commit";
      commitBtn.addEventListener("click", async (e) => {
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation?.();
        commitBtn.blur?.();
        const msgText = this.extractCommitMessage(pre); if (!msgText || !this.uiHelper) return;
        const scrollSnap = this.uiHelper.captureScrollState(bar);
        this.uiHelper.preserveScroll(bar, () => { commitBtn.disabled = true; commitBtn.textContent = "⏳ Commit en cours..."; }, scrollSnap);
        try { await navigator.clipboard.writeText(msgText); } catch (_err) {}
        this.uiHelper.restoreScrollState(scrollSnap);
        let filesToCommit = this.lastValidatedFiles; if (filesToCommit.length === 0 && chrome.storage?.local?.get && chrome.runtime?.id) { try { filesToCommit = (await chrome.storage.local.get("savedGitSelectedFiles")).savedGitSelectedFiles || []; } catch (_e) {} }
        this.uiHelper.sendRuntimeSafe({ type: "GIT_COMMIT", message: msgText, files: filesToCommit }, (res) => {
          if (res?.ok) {
            this.lastValidatedFiles = []; if (chrome.storage?.local?.remove) chrome.storage.local.remove("savedGitSelectedFiles").catch?.(() => {});
            this.uiHelper.preserveScroll(bar, () => {
              commitBtn.textContent = "✅ Commit effectué & copié"; commitBtn.classList.add("state-pass"); bar.querySelector(".gmc-git-error-box")?.remove();
              this.attachPostCommitButtons(bar);
            }, scrollSnap);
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

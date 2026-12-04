// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Panneau d'affichage en direct et complet des sorties (tests et build) déplaçable à la souris,
 * avec basculement entre vue synthèse et détail complet de l'exécution.
 */
class TestOutputPanelManager {
  /** Initialise les rappels d'arrêt/envoi/git et l'état du panneau flottant de sortie. */
  constructor(chatInjector, onStopCallback = null, onSendCallback = null, onGitStatusCallback = null) {
    this.chat = chatInjector;
    this.onStop = onStopCallback;
    this.onSend = onSendCallback;
    this.onGitStatus = onGitStatusCallback;
    this.panelEl = null;
    this.preEl = null;
    this.headerEl = null;
    this.stopBtnEl = null;
    this.viewToggleBtnEl = null;
    this.sendBtnEl = null;
    this.actionsEl = null;
    this.artifactViewerEl = null;
    this.fullReport = "";
    this.detailedReport = "";
    this.viewMode = "summary";
    this.artifacts = [];
    this.passed = false;
    this.hasWarning = false;
    this.hasFinished = false;
    this.wasStopped = false;
    this.isRunning = false;
    this.runLabel = "";
    this.projectName = "";
    this.savedPosition = null;
  }

  /** Ferme la fenêtre d'aperçu d'un fichier de rapport/couverture si elle est ouverte. */
  closeArtifactViewer() {
    if (this.artifactViewerEl) {
      this.artifactViewerEl.remove();
      this.artifactViewerEl = null;
    }
  }
  /** Ferme le panneau de sortie et réinitialise les références aux éléments DOM. */
  close() {
    this.closeArtifactViewer();
    if (this.panelEl) {
      this.panelEl.remove();
      this.panelEl = null;
      this.preEl = null;
      this.headerEl = null;
      this.stopBtnEl = null;
      this.viewToggleBtnEl = null;
      this.sendBtnEl = null;
      this.actionsEl = null;
    }
  }

  /** Construit le titre complet de l'en-tête incluant le projet actif et le type de lancement. */
  formatHeaderTitle(baseTitle) {
    const projBadge = window.GmcPanelDragHelper?.formatProjectBadge
      ? window.GmcPanelDragHelper.formatProjectBadge(this.projectName)
      : ` [${String(this.projectName || "").trim() || "."}]`;
    const runSuffix = this.runLabel ? ` [${this.runLabel}]` : "";
    return `${baseTitle}${projBadge}${runSuffix}`;
  }

  /** Indique si le rapport comporte un avertissement de taille ([TAILLE][WARN]). */
  detectReportWarning(text) {
    return /\[TAILLE\]\[WARN\]/.test(String(text || ""));
  }

  /** Indique si une sortie détaillée distincte de la synthèse est disponible. */
  hasDistinctDetailView() {
    const det = String(this.detailedReport || "").trim();
    const sum = String(this.fullReport || "").trim();
    return Boolean(det && det !== sum);
  }

  /** Retourne le texte correspondant au mode d'affichage actif (synthèse ou détail). */
  getDisplayedText() {
    if (this.viewMode === "detail" && this.hasDistinctDetailView()) {
      return this.detailedReport;
    }
    return this.fullReport || this.detailedReport || "";
  }
  /** Bascule entre l'affichage de la synthèse et le détail complet de l'exécution. */
  toggleViewMode() {
    if (!this.hasDistinctDetailView()) return;
    this.viewMode = this.viewMode === "detail" ? "summary" : "detail";
    if (this.preEl) {
      this.preEl.textContent = this.getDisplayedText();
      this.preEl.scrollTop = 0;
    }
    this.syncViewToggleButton();
  }

  /** Met à jour la visibilité et le libellé du bouton Synthèse / Détail. */
  syncViewToggleButton() {
    if (!this.viewToggleBtnEl) return;
    const show = !this.isRunning && this.hasFinished && this.hasDistinctDetailView();
    this.viewToggleBtnEl.style.display = show ? "inline-flex" : "none";
    if (!show) return;
    const isDetail = this.viewMode === "detail";
    this.viewToggleBtnEl.textContent = isDetail ? "📋 Voir synthèse" : "🔍 Voir détail";
    this.viewToggleBtnEl.title = isDetail
      ? "Afficher la synthèse compacte des résultats"
      : "Afficher la trace détaillée complète de l'exécution";
  }

  /** Applique la coloration verte (succès), orange (warning taille), rouge (échec) ou neutre (arrêt). */
  applyStatusTheme() {
    if (!this.panelEl || !this.panelEl.classList) return;
    this.panelEl.classList.remove("gmc-panel-pass", "gmc-panel-warn", "gmc-panel-fail");
    if (this.isRunning || !this.hasFinished || this.wasStopped) return;
    if (!this.passed) {
      this.panelEl.classList.add("gmc-panel-fail");
    } else if (this.hasWarning) {
      this.panelEl.classList.add("gmc-panel-warn");
    } else {
      this.panelEl.classList.add("gmc-panel-pass");
    }
  }

  /** Rend le panneau déplaçable par glisser-déposer depuis sa barre d'en-tête. */
  makeDraggable(panel, handle, storageKey = "test_output_panel") {
    if (window.GmcPanelDragHelper?.attach) {
      window.GmcPanelDragHelper.attach(panel, handle, storageKey);
      return;
    }
    if (!panel || !handle || typeof handle.addEventListener !== "function") return;
    if (this.savedPosition) {
      panel.style.left = `${this.savedPosition.left}px`;
      panel.style.top = `${this.savedPosition.top}px`;
      panel.style.right = "auto";
      panel.style.bottom = "auto";
    }
  }
  /** Synchronise le libellé du bouton principal (git status si succès, sinon Envoyer à l'IA). */
  syncPrimaryActionButton() {
    if (!this.sendBtnEl) return;
    const isGreen = !this.isRunning && this.hasFinished && this.passed && !this.wasStopped && typeof this.onGitStatus === "function";
    this.sendBtnEl.textContent = isGreen ? "🔀 git status et fermer" : "→ Envoyer à l'IA";
    this.sendBtnEl.title = isGreen ? "Fermer ce rapport et ouvrir la fenêtre Git status" : "Transmettre ce rapport à l'IA";
  }

  /** Ouvre la fenêtre déplaçable d'aperçu d'un fichier --report-file / --coverage-file. */
  openArtifactViewer(artifact) {
    this.closeArtifactViewer();
    if (!artifact || typeof document === "undefined") return;
    const modal = document.createElement("div");
    modal.className = "gmc-git-panel gmc-test-output-panel gmc-artifact-viewer-panel";
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    const label = artifact.path || artifact.filename || "rapport.txt";
    header.textContent = this.formatHeaderTitle(`📄 ${label}`);
    const pre = document.createElement("pre");
    pre.className = "gmc-test-output-pre";
    pre.textContent = String(artifact.content || "(Fichier vide)");
    const actions = document.createElement("div");
    actions.className = "gmc-git-panel-actions";
    const sendArtBtn = document.createElement("button");
    sendArtBtn.type = "button";
    sendArtBtn.className = "gmc-git-btn-validate";
    sendArtBtn.textContent = "→ Envoyer à l'IA et fermer";
    sendArtBtn.addEventListener("click", (e) => {
      e?.stopPropagation?.();
      const fname = artifact.filename || "report.txt";
      const content = String(artifact.content || "");
      const prompt = `Fichier joint (\x60${fname}\x60 — ${artifact.flag || "rapport de tests"}) :`;
      if (typeof this.chat?.dropFile === "function") {
        this.chat.dropFile(fname, content, false);
        this.chat.insertPrompt?.(prompt, { minDelayMs: 1200, maxWaitMs: 6000, waitForFile: fname });
      } else {
        this.chat?.insertTestResults?.(content, true);
      }
      this.closeArtifactViewer();
      this.close();
    });
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gmc-git-btn-close";
    closeBtn.textContent = "Fermer";
    closeBtn.addEventListener("click", (e) => { e?.stopPropagation?.(); this.closeArtifactViewer(); });
    actions.append(sendArtBtn, closeBtn);
    modal.append(header, pre, actions);
    document.body.appendChild(modal);
    this.makeDraggable(modal, header, "test_artifact_viewer");
    this.artifactViewerEl = modal;
  }
  /** Ajoute dans la barre d'actions un bouton de consultation par fichier généré. */
  renderArtifactButtons() {
    if (!this.actionsEl) return;
    this.actionsEl.querySelectorAll?.(".gmc-artifact-view-btn")?.forEach((n) => n.remove?.());
    if (this.isRunning || !Array.isArray(this.artifacts) || this.artifacts.length === 0) return;
    const anchor = this.sendBtnEl || null;
    for (const art of this.artifacts) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gmc-git-btn-verify gmc-artifact-view-btn";
      const shortName = art.filename || art.path || "fichier";
      btn.textContent = `📄 Voir ${shortName}`;
      btn.title = `Afficher le contenu de ${art.path || shortName} (${art.flag || ""})`;
      btn.addEventListener("click", (e) => { e?.stopPropagation?.(); this.openArtifactViewer(art); });
      this.actionsEl.insertBefore(btn, anchor);
    }
  }

  /** Construit la barre de boutons d'action (Arrêter, Synthèse/Détail, Copier, Envoyer/Git, Fermer). */
  buildPanelActions() {
    const actions = document.createElement("div");
    actions.className = "gmc-git-panel-actions";
    const stopBtn = document.createElement("button");
    stopBtn.type = "button";
    stopBtn.className = "gmc-git-btn-stop";
    stopBtn.textContent = "⏹️ Arrêter";
    stopBtn.style.display = this.isRunning ? "inline-flex" : "none";
    stopBtn.addEventListener("click", () => { if (!this.isRunning) return; stopBtn.disabled = true; stopBtn.textContent = "⏳ Arrêt..."; if (typeof this.onStop === "function") this.onStop(); });
    const viewToggleBtn = document.createElement("button");
    viewToggleBtn.type = "button";
    viewToggleBtn.className = "gmc-git-btn-verify";
    viewToggleBtn.style.display = "none";
    viewToggleBtn.addEventListener("click", (e) => { e?.stopPropagation?.(); this.toggleViewMode(); });
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "gmc-git-btn-verify";
    copyBtn.textContent = "📋 Copier";
    copyBtn.addEventListener("click", async () => { const txt = this.getDisplayedText() || this.preEl?.textContent || ""; try { await navigator.clipboard.writeText(txt); } catch (_err) {} copyBtn.textContent = "✅ Copié !"; setTimeout(() => { copyBtn.textContent = "📋 Copier"; }, 1400); });
    const sendBtn = document.createElement("button");
    sendBtn.type = "button";
    sendBtn.className = "gmc-git-btn-validate";
    sendBtn.addEventListener("click", () => {
      const isGreen = !this.isRunning && this.hasFinished && this.passed && !this.wasStopped && typeof this.onGitStatus === "function";
      if (isGreen) { this.close(); this.onGitStatus(); return; }
      const txt = this.getDisplayedText() || this.preEl?.textContent || "";
      if (txt) { this.chat.insertTestResults(txt, true); if (typeof this.onSend === "function") this.onSend(); if (!this.passed) { this.close(); return; } sendBtn.textContent = "✅ Envoyé"; setTimeout(() => { this.syncPrimaryActionButton(); }, 1400); }
    });
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gmc-git-btn-close";
    closeBtn.textContent = "Fermer";
    closeBtn.addEventListener("click", () => this.close());
    actions.append(stopBtn, viewToggleBtn, copyBtn, sendBtn, closeBtn);
    this.stopBtnEl = stopBtn; this.viewToggleBtnEl = viewToggleBtn; this.sendBtnEl = sendBtn; this.actionsEl = actions;
    this.syncViewToggleButton(); this.syncPrimaryActionButton(); this.renderArtifactButtons();
    return actions;
  }

  /** Construit et affiche le panneau flottant sans fermeture automatique. */
  open(titleText = "⏳ Exécution des tests en cours...", initialText = "", running = false, runLabel = null, projectName = null) {
    this.close();
    this.isRunning = Boolean(running);
    if (typeof runLabel === "string") this.runLabel = runLabel;
    if (typeof projectName === "string") this.projectName = projectName;
    if (this.isRunning) { this.fullReport = String(initialText || ""); this.detailedReport = ""; this.viewMode = "summary"; this.artifacts = []; this.passed = false; this.hasWarning = false; this.hasFinished = false; this.wasStopped = false; }
    const panel = document.createElement("div");
    panel.className = "gmc-git-panel gmc-test-output-panel";
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    header.textContent = this.formatHeaderTitle(titleText);
    const pre = document.createElement("pre");
    pre.className = "gmc-test-output-pre";
    pre.textContent = this.isRunning ? initialText : (this.getDisplayedText() || initialText);
    const actions = this.buildPanelActions();
    panel.append(header, pre, actions);
    document.body.appendChild(panel);
    this.panelEl = panel; this.headerEl = header; this.preEl = pre;
    this.applyStatusTheme();
    this.makeDraggable(panel, header);
  }

  /** Ajoute un segment de log en direct et fait défiler la sortie vers le bas. */
  appendChunk(chunk) {
    if (!chunk) return;
    this.fullReport += chunk; this.detailedReport += chunk;
    if (this.preEl) { this.preEl.textContent += chunk; this.preEl.scrollTop = this.preEl.scrollHeight; }
  }

  /** Clôture l'affichage de l'exécution avec synthèse, détail éventuel et statut final. */
  finish(passed, finalText, stopped = false, artifacts = null, rawDetailText = null) {
    const streamedRaw = this.detailedReport || this.fullReport;
    this.isRunning = false; this.hasFinished = true; this.wasStopped = Boolean(stopped); this.passed = Boolean(passed) && !this.wasStopped;
    if (typeof rawDetailText === "string" && rawDetailText.trim()) this.detailedReport = rawDetailText.trim();
    else if (streamedRaw && streamedRaw.trim()) this.detailedReport = streamedRaw.trim();
    if (finalText) this.fullReport = finalText;
    this.viewMode = "summary";
    if (Array.isArray(artifacts)) this.artifacts = artifacts;
    this.hasWarning = this.passed && this.detectReportWarning(this.fullReport);
    if (this.stopBtnEl) this.stopBtnEl.style.display = "none";
    if (this.headerEl) {
      const base = this.wasStopped ? "⏹️ Exécution interrompue" : (this.passed ? (this.hasWarning ? "⚠️ Rapport complet (avertissements)" : "✅ Rapport complet") : "⚠️ Rapport complet des échecs");
      this.headerEl.textContent = this.formatHeaderTitle(base);
    }
    if (this.preEl) { this.preEl.textContent = this.getDisplayedText(); this.preEl.scrollTop = this.preEl.scrollHeight; }
    this.syncViewToggleButton(); this.syncPrimaryActionButton(); this.renderArtifactButtons(); this.applyStatusTheme();
  }

  /** Ouvre ou ferme le panneau de sortie si un rapport ou une exécution existe. */
  toggle() {
    if (this.panelEl) { this.close(); return; }
    if (!this.fullReport && !this.detailedReport && !this.isRunning) return;
    const title = this.isRunning ? "⏳ Exécution en cours..." : (this.wasStopped ? "⏹️ Exécution interrompue" : (this.passed ? (this.hasWarning ? "⚠️ Rapport complet (avertissements)" : "✅ Rapport complet") : "⚠️ Rapport complet des échecs"));
    this.open(title, this.getDisplayedText(), this.isRunning);
  }
}
window.GmcTestOutputPanelManager = TestOutputPanelManager;

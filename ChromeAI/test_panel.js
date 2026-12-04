// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Panneau d'affichage en direct et complet des sorties (tests et build) déplaçable à la souris.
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
    this.sendBtnEl = null;
    this.actionsEl = null;
    this.artifactViewerEl = null;
    this.fullReport = "";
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
    handle.addEventListener("mousedown", (ev) => {
      if (ev.button !== 0 || typeof panel.getBoundingClientRect !== "function") return;
      ev.preventDefault();
      const rect = panel.getBoundingClientRect();
      const offsetX = ev.clientX - rect.left;
      const offsetY = ev.clientY - rect.top;
      panel.style.left = `${rect.left}px`;
      panel.style.top = `${rect.top}px`;
      panel.style.right = "auto";
      panel.style.bottom = "auto";
      const onMove = (moveEv) => {
        const maxLeft = Math.max(8, (window.innerWidth || 1200) - (rect.width || 320) - 8);
        const maxTop = Math.max(8, (window.innerHeight || 800) - 48);
        const nextLeft = Math.min(maxLeft, Math.max(8, moveEv.clientX - offsetX));
        const nextTop = Math.min(maxTop, Math.max(8, moveEv.clientY - offsetY));
        panel.style.left = `${nextLeft}px`;
        panel.style.top = `${nextTop}px`;
        this.savedPosition = { left: nextLeft, top: nextTop };
      };
      const onUp = () => {
        document.removeEventListener?.("mousemove", onMove);
        document.removeEventListener?.("mouseup", onUp);
      };
      document.addEventListener?.("mousemove", onMove);
      document.addEventListener?.("mouseup", onUp);
    });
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
  /** Construit la barre de boutons d'action (Arrêter, Copier, Envoyer/Git, Fermer). */
  buildPanelActions() {
    const actions = document.createElement("div");
    actions.className = "gmc-git-panel-actions";
    const stopBtn = document.createElement("button");
    stopBtn.type = "button";
    stopBtn.className = "gmc-git-btn-stop";
    stopBtn.textContent = "⏹️ Arrêter";
    stopBtn.title = "Interrompre l'exécution en cours";
    stopBtn.style.display = this.isRunning ? "inline-flex" : "none";
    stopBtn.addEventListener("click", () => {
      if (!this.isRunning) return;
      stopBtn.disabled = true;
      stopBtn.textContent = "⏳ Arrêt...";
      if (typeof this.onStop === "function") this.onStop();
    });
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "gmc-git-btn-verify";
    copyBtn.textContent = "📋 Copier";
    copyBtn.addEventListener("click", async () => {
      const txt = this.fullReport || this.preEl?.textContent || "";
      try { await navigator.clipboard.writeText(txt); } catch (_err) {}
      copyBtn.textContent = "✅ Copié !";
      setTimeout(() => { copyBtn.textContent = "📋 Copier"; }, 1400);
    });
    const sendBtn = document.createElement("button");
    sendBtn.type = "button";
    sendBtn.className = "gmc-git-btn-validate";
    sendBtn.addEventListener("click", () => {
      const isGreen = !this.isRunning && this.hasFinished && this.passed && !this.wasStopped && typeof this.onGitStatus === "function";
      if (isGreen) { this.close(); this.onGitStatus(); return; }
      const txt = this.fullReport || this.preEl?.textContent || "";
      if (txt) {
        this.chat.insertTestResults(txt, true);
        if (typeof this.onSend === "function") this.onSend();
        if (!this.passed) { this.close(); return; }
        sendBtn.textContent = "✅ Envoyé";
        setTimeout(() => { this.syncPrimaryActionButton(); }, 1400);
      }
    });
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gmc-git-btn-close";
    closeBtn.textContent = "Fermer";
    closeBtn.addEventListener("click", () => this.close());
    actions.append(stopBtn, copyBtn, sendBtn, closeBtn);
    this.stopBtnEl = stopBtn;
    this.sendBtnEl = sendBtn;
    this.actionsEl = actions;
    this.syncPrimaryActionButton();
    this.renderArtifactButtons();
    return actions;
  }

  /** Construit et affiche le panneau flottant sans fermeture automatique. */
  open(titleText = "⏳ Exécution des tests en cours...", initialText = "", running = false, runLabel = null, projectName = null) {
    this.close();
    this.isRunning = Boolean(running);
    if (typeof runLabel === "string") this.runLabel = runLabel;
    if (typeof projectName === "string") this.projectName = projectName;
    if (this.isRunning) {
      this.fullReport = String(initialText || "");
      this.artifacts = [];
      this.passed = false;
      this.hasWarning = false;
      this.hasFinished = false;
      this.wasStopped = false;
    }
    const panel = document.createElement("div");
    panel.className = "gmc-git-panel gmc-test-output-panel";
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    header.title = "Cliquer-glisser pour déplacer cette fenêtre";
    header.textContent = this.formatHeaderTitle(titleText);
    const pre = document.createElement("pre");
    pre.className = "gmc-test-output-pre";
    pre.textContent = initialText;
    const actions = this.buildPanelActions();
    panel.append(header, pre, actions);
    document.body.appendChild(panel);
    this.panelEl = panel;
    this.headerEl = header;
    this.preEl = pre;
    this.applyStatusTheme();
    this.makeDraggable(panel, header);
  }

  /** Ajoute un segment de log en direct et fait défiler la sortie vers le bas. */
  appendChunk(chunk) {
    if (!chunk) return;
    this.fullReport += chunk;
    if (this.preEl) {
      this.preEl.textContent += chunk;
      this.preEl.scrollTop = this.preEl.scrollHeight;
    }
  }

  /** Clôture l'affichage de l'exécution avec le statut final (succès, warning, échec ou arrêt). */
  finish(passed, finalText, stopped = false, artifacts = null) {
    this.isRunning = false;
    this.hasFinished = true;
    this.wasStopped = Boolean(stopped);
    this.passed = Boolean(passed) && !this.wasStopped;
    if (finalText) this.fullReport = finalText;
    if (Array.isArray(artifacts)) this.artifacts = artifacts;
    this.hasWarning = this.passed && this.detectReportWarning(this.fullReport);
    if (this.stopBtnEl) this.stopBtnEl.style.display = "none";
    if (this.headerEl) {
      const base = this.wasStopped ? "⏹️ Exécution interrompue" : (this.passed ? (this.hasWarning ? "⚠️ Rapport complet (avertissements)" : "✅ Rapport complet") : "⚠️ Rapport complet des échecs");
      this.headerEl.textContent = this.formatHeaderTitle(base);
    }
    if (this.preEl && finalText) {
      this.preEl.textContent = finalText;
      this.preEl.scrollTop = this.preEl.scrollHeight;
    }
    this.syncPrimaryActionButton();
    this.renderArtifactButtons();
    this.applyStatusTheme();
  }

  /** Ouvre ou ferme le panneau de sortie si un rapport ou une exécution existe. */
  toggle() {
    if (this.panelEl) { this.close(); return; }
    if (!this.fullReport && !this.isRunning) return;
    const title = this.isRunning ? "⏳ Exécution en cours..." : (this.wasStopped ? "⏹️ Exécution interrompue" : (this.passed ? (this.hasWarning ? "⚠️ Rapport complet (avertissements)" : "✅ Rapport complet") : "⚠️ Rapport complet des échecs"));
    this.open(title, this.fullReport, this.isRunning);
  }
}
window.GmcTestOutputPanelManager = TestOutputPanelManager;

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Popin mobile affichant le contenu de TODO.md à la racine du projet actif
 * et permettant de l'envoyer en pièce jointe à l'IA sans fermeture automatique.
 */
class TodoPanelManager {
  /** Initialise les références d'injection de chat et de suivi de budget. */
  constructor(chatInjector, tokenBudget = null, onBeforeSend = null) {
    this.chat = chatInjector;
    this.budget = tokenBudget;
    this.onBeforeSend = onBeforeSend;
    this.panelEl = null;
    this.filename = "TODO.md";
    this.content = "";
  }

  /** Ferme et détruit la popin TODO sur action explicite de l'utilisateur. */
  close() {
    if (this.panelEl) {
      this.panelEl.remove();
      this.panelEl = null;
    }
  }

  /** Joint TODO.md à la discussion et déclenche l'envoi sans fermer la popin. */
  sendToAi(sendBtn = null) {
    if (!this.content) return;
    if (typeof this.onBeforeSend === "function") this.onBeforeSend();
    const fname = this.filename || "TODO.md";
    const prompt = `Fichier joint (\x60${fname}\x60) — Liste des tâches à réaliser pour ce projet :`;
    this.budget?.recordPayload?.(this.content + "\n" + prompt);
    this.chat?.dropFile?.(fname, this.content, false);
    this.chat?.insertPrompt?.(prompt, {
      minDelayMs: 1200,
      maxWaitMs: 6000,
      waitForFile: fname
    });
    if (sendBtn) {
      sendBtn.textContent = "✅ Envoyé à l'IA";
      setTimeout(() => { if (sendBtn) sendBtn.textContent = "→ Envoyer à l'IA"; }, 1800);
    }
  }
  /** Construit la barre d'actions Envoyer / Fermer de la popin TODO. */
  buildActionsRow() {
    const actions = document.createElement("div");
    actions.className = "gmc-git-panel-actions";
    const sendBtn = document.createElement("button");
    sendBtn.type = "button";
    sendBtn.className = "gmc-git-btn-validate";
    sendBtn.textContent = "→ Envoyer à l'IA";
    sendBtn.disabled = !this.content.trim();
    sendBtn.addEventListener("click", (e) => { e.stopPropagation(); this.sendToAi(sendBtn); });
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gmc-git-btn-close";
    closeBtn.textContent = "Fermer";
    closeBtn.addEventListener("click", (e) => { e.stopPropagation(); this.close(); });
    actions.append(sendBtn, closeBtn);
    return actions;
  }

  /** Ouvre la popin déplaçable affichant TODO.md avec boutons Envoyer et Fermer. */
  open(filename, content, projectName = "") {
    this.close();
    this.filename = String(filename || "TODO.md");
    this.content = String(content || "");
    const panel = document.createElement("div");
    panel.className = "gmc-git-panel gmc-test-output-panel gmc-todo-panel";
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    const projBadge = window.GmcPanelDragHelper?.formatProjectBadge
      ? window.GmcPanelDragHelper.formatProjectBadge(projectName)
      : ` [${String(projectName || "").trim() || "."}]`;
    header.textContent = `📝 ${this.filename}${projBadge}`;
    const pre = document.createElement("pre");
    pre.className = "gmc-test-output-pre";
    pre.textContent = this.content || "(Fichier vide)";
    panel.append(header, pre, this.buildActionsRow());
    document.body.appendChild(panel);
    window.GmcPanelDragHelper?.attach?.(panel, header, "todo_panel");
    this.panelEl = panel;
  }
}
window.GmcTodoPanelManager = TodoPanelManager;

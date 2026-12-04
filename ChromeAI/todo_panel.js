// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Popin mobile affichant et permettant de modifier directement TODO.md à la racine
 * du projet actif, avec enregistrement sur disque ou envoi en pièce jointe à l'IA.
 */
class TodoPanelManager {
  /** Initialise les références d'injection de chat, de budget et d'envoi au worker. */
  constructor(chatInjector, tokenBudget = null, onBeforeSend = null, sendBgMessage = null) {
    this.chat = chatInjector;
    this.budget = tokenBudget;
    this.onBeforeSend = onBeforeSend;
    this.sendBgMessage = sendBgMessage;
    this.panelEl = null;
    this.editorEl = null;
    this.filename = "TODO.md";
    this.content = "";
    this.projectName = "";
  }

  /** Ferme et détruit la popin TODO sur action explicite de l'utilisateur. */
  close() {
    if (this.panelEl) {
      this.panelEl.remove();
      this.panelEl = null;
      this.editorEl = null;
    }
  }

  /** Retourne le contenu courant depuis la zone d'édition ou la mémoire. */
  getCurrentContent() {
    if (this.editorEl && typeof this.editorEl.value === "string") {
      this.content = this.editorEl.value;
    }
    return this.content;
  }

  /** Enregistre directement les modifications de TODO.md sur disque sans passer par l'IA. */
  saveToDisk(saveBtn = null) {
    const updatedContent = this.getCurrentContent();
    if (typeof this.sendBgMessage !== "function") return;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = "⏳ Enregistrement...";
    }
    this.sendBgMessage(
      { type: "SAVE_TODO_FILE", project: this.projectName, content: updatedContent },
      (res) => {
        if (!saveBtn) return;
        saveBtn.disabled = false;
        if (res?.ok) {
          saveBtn.textContent = "✅ Enregistré";
          setTimeout(() => { if (saveBtn) saveBtn.textContent = "💾 Enregistrer"; }, 1800);
        } else {
          saveBtn.textContent = "❌ Erreur";
          setTimeout(() => { if (saveBtn) saveBtn.textContent = "💾 Enregistrer"; }, 2200);
        }
      }
    );
  }
  /** Joint TODO.md à la discussion et déclenche l'envoi sans fermer la popin. */
  sendToAi(sendBtn = null) {
    const currentText = this.getCurrentContent();
    if (!currentText) return;
    if (typeof this.onBeforeSend === "function") this.onBeforeSend();
    const fname = this.filename || "TODO.md";
    const prompt = `Fichier joint (\x60${fname}\x60) — Liste des tâches à réaliser pour ce projet :`;
    this.budget?.recordPayload?.(currentText + "\n" + prompt);
    this.chat?.dropFile?.(fname, currentText, false);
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

  /** Construit la barre d'actions Enregistrer / Envoyer / Fermer de la popin TODO. */
  buildActionsRow() {
    const actions = document.createElement("div");
    actions.className = "gmc-git-panel-actions";
    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "gmc-git-btn-verify";
    saveBtn.textContent = "💾 Enregistrer";
    saveBtn.title = "Enregistrer directement les modifications dans TODO.md";
    saveBtn.addEventListener("click", (e) => { e.stopPropagation(); this.saveToDisk(saveBtn); });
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
    actions.append(saveBtn, sendBtn, closeBtn);
    this.saveBtnEl = saveBtn;
    this.sendBtnEl = sendBtn;
    return actions;
  }

  /** Ouvre la popin déplaçable et redimensionnable permettant d'éditer TODO.md. */
  open(filename, content, projectName = "") {
    this.close();
    this.filename = String(filename || "TODO.md");
    this.content = String(content || "");
    this.projectName = String(projectName || "").trim();
    const panel = document.createElement("div");
    panel.className = "gmc-git-panel gmc-test-output-panel gmc-todo-panel";
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    const projBadge = window.GmcPanelDragHelper?.formatProjectBadge
      ? window.GmcPanelDragHelper.formatProjectBadge(this.projectName)
      : ` [${this.projectName || "."}]`;
    header.textContent = `📝 ${this.filename}${projBadge}`;
    const editor = document.createElement("textarea");
    editor.className = "gmc-test-output-pre gmc-todo-editor";
    editor.value = this.content;
    editor.placeholder = "Saisir les tâches TODO.md...";
    editor.addEventListener("input", () => {
      this.content = editor.value;
      if (this.sendBtnEl) this.sendBtnEl.disabled = !this.content.trim();
    });
    this.editorEl = editor;
    panel.append(header, editor, this.buildActionsRow());
    document.body.appendChild(panel);
    window.GmcPanelDragHelper?.attach?.(panel, header, "todo_panel");
    this.panelEl = panel;
  }
}
window.GmcTodoPanelManager = TodoPanelManager;

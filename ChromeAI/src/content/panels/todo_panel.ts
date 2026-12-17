// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { PanelDragHelper } from "../ui/panel_drag_helper";

/** Descripteur d'un onglet TODO disponible dans le projet. */
export interface TodoFileTab {
  path: string;
  label?: string;
}

/** Réponse retournée par GET_TODO_FILE ou SAVE_TODO_FILE. */
export interface TodoMessageReply {
  ok?: boolean;
  filename?: string;
  content?: string;
  files?: TodoFileTab[];
}

/**
 * Popin mobile avec onglets navigables affichant et permettant de modifier
 * TODO.md et docs/TODO_*.md du projet actif, avec sauvegarde ou envoi à l'IA.
 */
export class TodoPanelManager {
  readonly chat: {
    attacher?: {
      dropFileVerified?: (filename: string, content: string) => Promise<boolean>;
    } | null;
    dropFile?: (filename: string, content: string, autoSubmit: boolean) => boolean;
    insertPrompt?: (
      prompt: string,
      opts?: boolean | { minDelayMs?: number; maxWaitMs?: number; waitForFile?: string }
    ) => boolean;
  } | null;
  readonly budget: { recordPayload?: (text: string) => void } | null;
  readonly onBeforeSend: (() => void) | null;
  readonly sendBgMessage: ((
    msg: Record<string, unknown>,
    cb: (res?: TodoMessageReply) => void
  ) => void) | null;

  panelEl: HTMLDivElement | null = null;
  headerEl: HTMLDivElement | null = null;
  tabsEl: HTMLDivElement | null = null;
  editorEl: HTMLTextAreaElement | null = null;
  saveBtnEl: HTMLButtonElement | null = null;
  sendBtnEl: HTMLButtonElement | null = null;
  filename = "TODO.md";
  content = "";
  projectName = "";
  todoFiles: TodoFileTab[] = [];
  contentCache = new Map<string, string>();

  constructor(
    chatInjector: TodoPanelManager["chat"],
    tokenBudget: TodoPanelManager["budget"] = null,
    onBeforeSend: (() => void) | null = null,
    sendBgMessage: TodoPanelManager["sendBgMessage"] = null
  ) {
    this.chat = chatInjector;
    this.budget = tokenBudget;
    this.onBeforeSend = onBeforeSend;
    this.sendBgMessage = sendBgMessage;
  }

  /** Ferme et détruit la popin TODO sur action explicite. */
  close(): void {
    if (this.panelEl) {
      this.panelEl.remove();
      this.panelEl = null;
      this.headerEl = null;
      this.tabsEl = null;
      this.editorEl = null;
    }
  }

  /** Retourne le contenu courant depuis la zone d'édition ou la mémoire. */
  getCurrentContent(): string {
    if (this.editorEl && typeof this.editorEl.value === "string") {
      this.content = this.editorEl.value;
      if (this.filename) this.contentCache.set(this.filename, this.content);
    }
    return this.content;
  }

  /** Met à jour le titre de l'en-tête avec le fichier actif et le projet. */
  updateHeaderTitle(): void {
    if (!this.headerEl) return;
    const projBadge = PanelDragHelper.formatProjectBadge(this.projectName);
    this.headerEl.textContent = `📝 ${this.filename}${projBadge}`;
  }
  /** Bascule vers l'onglet désigné par filePath. */
  selectTab(filePath: string): void {
    const target = String(filePath || "").trim();
    if (!target || target === this.filename) return;
    this.getCurrentContent();
    if (this.contentCache.has(target)) {
      this.filename = target;
      this.content = this.contentCache.get(target) || "";
      if (this.editorEl) this.editorEl.value = this.content;
      if (this.sendBtnEl) this.sendBtnEl.disabled = !this.content.trim();
      this.updateHeaderTitle();
      this.renderTabs();
      return;
    }
    if (typeof this.sendBgMessage !== "function") return;
    if (this.editorEl) this.editorEl.disabled = true;
    const msg = {
      type: "GET_TODO_FILE",
      project: this.projectName,
      file: target,
    };
    this.sendBgMessage(msg, (res) => {
      if (this.editorEl) this.editorEl.disabled = false;
      if (!res?.ok) return;
      this.filename = res.filename || target;
      this.content = String(res.content || "");
      this.contentCache.set(this.filename, this.content);
      if (this.editorEl) this.editorEl.value = this.content;
      if (this.sendBtnEl) this.sendBtnEl.disabled = !this.content.trim();
      this.updateHeaderTitle();
      this.renderTabs();
    });
  }

  /** Construit ou actualise la barre d'onglets des fichiers TODO. */
  renderTabs(): void {
    if (!this.tabsEl) return;
    while (this.tabsEl.firstChild) this.tabsEl.removeChild(this.tabsEl.firstChild);
    const items = Array.isArray(this.todoFiles) ? this.todoFiles : [];
    if (items.length <= 1) {
      if (this.tabsEl.style) this.tabsEl.style.display = "none";
      return;
    }
    if (this.tabsEl.style) this.tabsEl.style.display = "flex";
    for (const entry of items) {
      const tabPath = String(entry?.path || "").trim();
      if (!tabPath) continue;
      const btn = document.createElement("button");
      btn.type = "button";
      const isActive = tabPath === this.filename;
      btn.className = "gmc-todo-tab" + (isActive ? " active" : "");
      btn.textContent = String(entry?.label || tabPath);
      btn.title = tabPath;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.selectTab(tabPath);
      });
      this.tabsEl.appendChild(btn);
    }
  }

  /** Enregistre directement les modifications de l'onglet TODO actif. */
  saveToDisk(saveBtn: HTMLButtonElement | null = null): void {
    const updatedContent = this.getCurrentContent();
    if (typeof this.sendBgMessage !== "function") return;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = "⏳ Enregistrement...";
    }
    const msg = {
      type: "SAVE_TODO_FILE",
      project: this.projectName,
      file: this.filename,
      content: updatedContent,
    };
    this.sendBgMessage(msg, (res) => {
      if (!saveBtn) return;
      saveBtn.disabled = false;
      saveBtn.textContent = res?.ok ? "✅ Enregistré" : "❌ Erreur";
      setTimeout(() => {
        if (saveBtn) saveBtn.textContent = "💾 Enregistrer";
      }, res?.ok ? 1800 : 2200);
    });
  }
  /** Joint le fichier TODO actif à la discussion avant de soumettre. */
  async sendToAi(sendBtn: HTMLButtonElement | null = null): Promise<void> {
    const currentText = this.getCurrentContent();
    if (!currentText) return;
    if (typeof this.onBeforeSend === "function") this.onBeforeSend();
    const fname = this.filename || "TODO.md";
    const attachName = fname.replace(/[\\/]+/g, "_");
    const hasPrefix = this.projectName
      && !fname.startsWith(this.projectName + "/");
    const displayPath = hasPrefix ? `${this.projectName}/${fname}` : fname;
    const bt = "\x60";
    const prompt = `Fichier joint (${bt}${displayPath}${bt}) `
      + "— Liste des tâches à réaliser pour ce projet :";
    if (sendBtn) {
      sendBtn.disabled = true;
      sendBtn.textContent = "⏳ Dépôt...";
    }
    const attached = this.chat?.attacher?.dropFileVerified
      ? await this.chat.attacher.dropFileVerified(attachName, currentText)
      : Boolean(this.chat?.dropFile?.(attachName, currentText, false));
    if (sendBtn) sendBtn.disabled = false;
    if (!attached) {
      const barUi = (window as unknown as {
        GmcFileRequestBarUiHelper?: {
          copyFallbackToClipboard?: (text: string) => Promise<boolean>;
        };
      }).GmcFileRequestBarUiHelper;
      await barUi?.copyFallbackToClipboard?.(currentText);
      if (sendBtn) sendBtn.textContent = "⚠️ Copié (Ctrl+V)";
      return;
    }
    this.budget?.recordPayload?.(currentText + "\n" + prompt);
    this.chat?.insertPrompt?.(prompt, {
      minDelayMs: 600,
      maxWaitMs: 6000,
      waitForFile: attachName,
    });
    if (sendBtn) sendBtn.textContent = "✅ Envoyé à l'IA";
  }

  /** Construit la barre d'actions Enregistrer / Envoyer / Fermer. */
  buildActionsRow(): HTMLDivElement {
    const actions = document.createElement("div");
    actions.className = "gmc-git-panel-actions";
    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "gmc-git-btn-verify";
    saveBtn.textContent = "💾 Enregistrer";
    saveBtn.title = "Enregistrer directement les modifications dans TODO";
    saveBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.saveToDisk(saveBtn);
    });
    const sendBtn = document.createElement("button");
    sendBtn.type = "button";
    sendBtn.className = "gmc-git-btn-validate";
    sendBtn.textContent = "→ Envoyer à l'IA";
    sendBtn.disabled = !this.content.trim();
    sendBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      void this.sendToAi(sendBtn);
    });
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gmc-git-btn-close";
    closeBtn.textContent = "Fermer";
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.close();
    });
    actions.append(saveBtn, sendBtn, closeBtn);
    this.saveBtnEl = saveBtn;
    this.sendBtnEl = sendBtn;
    return actions;
  }

  /** Ouvre la popin déplaçable avec onglets permettant d'éditer TODO. */
  open(
    filename: string,
    content: string,
    projectName = "",
    files: TodoFileTab[] | null = null
  ): void {
    this.close();
    this.filename = String(filename || "TODO.md");
    this.content = String(content || "");
    this.projectName = String(projectName || "").trim();
    this.contentCache.clear();
    this.contentCache.set(this.filename, this.content);
    this.todoFiles = Array.isArray(files) && files.length > 0
      ? files
      : [{ path: this.filename, label: this.filename }];
    const panel = document.createElement("div");
    panel.className = "gmc-git-panel gmc-test-output-panel gmc-todo-panel";
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    const tabs = document.createElement("div");
    tabs.className = "gmc-todo-tabs";
    const editor = document.createElement("textarea");
    editor.className = "gmc-test-output-pre gmc-todo-editor";
    editor.value = this.content;
    editor.placeholder = "Saisir les tâches TODO...";
    editor.addEventListener("input", () => {
      this.content = editor.value;
      if (this.filename) this.contentCache.set(this.filename, this.content);
      if (this.sendBtnEl) this.sendBtnEl.disabled = !this.content.trim();
    });
    this.headerEl = header;
    this.tabsEl = tabs;
    this.editorEl = editor;
    this.updateHeaderTitle();
    this.renderTabs();
    panel.append(header, tabs, editor, this.buildActionsRow());
    document.body.appendChild(panel);
    PanelDragHelper.attach(panel, header, "todo_panel");
    this.panelEl = panel;
  }
}

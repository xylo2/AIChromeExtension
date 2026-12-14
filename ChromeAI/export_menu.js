// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Menu de sélection du type d'export, dossiers, TODO et interfaces.
 */
class ExportMenuManager {
  /** Initialise les modes d'export disponibles et le budget. */
  constructor(budgetManager = null) {
    this.budget = budgetManager;
    this.DEEPSEEK_SAFE_CHUNK_TOKENS = 22000;
    this.GOOGLE_AI_SAFE_CHUNK_TOKENS = 180000;
    this.menuEl = null;
    this.activeProject = "";
    this.lastPreviewModes = {};
    this.MODES = [
      {
        id: "skeleton",
        tone: "safe",
        label: "🦴 Squelette / Signatures 🟢",
        hint: "Uniquement les imports et signatures (~85% plus léger)"
      },
      {
        id: "code",
        tone: "warn",
        label: "💻 Code uniquement (sans tests) 🟡",
        hint: "Uniquement le code applicatif, sans les tests"
      },
      {
        id: "tests",
        tone: "warn",
        label: "🧪 Tests uniquement 🟡",
        hint: "Uniquement les suites de tests unitaires"
      },
      {
        id: "full",
        tone: "heavy",
        label: "📦 Export complet (code + tests) 🔴",
        hint: "Tous les fichiers sources et les tests"
      }
    ];
  }

  /** Délègue la détection d'hôte DeepSeek à GmcExportPromptHelper. */
  isDeepSeekHost() {
    return Boolean(window.GmcExportPromptHelper?.isDeepSeekHost());
  }

  /** Retourne le plafond de tokens par lot selon l'hôte actif. */
  getSafeChunkTokenLimit() {
    return this.isDeepSeekHost()
      ? this.DEEPSEEK_SAFE_CHUNK_TOKENS
      : this.GOOGLE_AI_SAFE_CHUNK_TOKENS;
  }

  /** Délègue l'estimation en tokens à GmcExportPromptHelper. */
  estimateTextTokens(text) {
    return window.GmcExportPromptHelper
      ? window.GmcExportPromptHelper.estimateTextTokens(text)
      : Math.ceil(String(text || "").length / 4);
  }
  /** Délègue le découpage en lots à GmcExportPromptHelper. */
  splitExportIntoChunks(content, filename, maxTokens = null) {
    const limit = Number(maxTokens) > 0
      ? Number(maxTokens)
      : this.getSafeChunkTokenLimit();
    if (window.GmcExportPromptHelper) {
      return window.GmcExportPromptHelper.splitExportIntoChunks(
        content,
        filename,
        limit
      );
    }
    return [{
      filename: filename || "project_export.txt",
      content: String(content || ""),
      tokens: this.estimateTextTokens(content),
      fileCount: 0,
      part: 1,
      totalParts: 1
    }];
  }

  /** Délègue le formatage du badge de volume à GmcExportPromptHelper. */
  formatTokenBadge(info) {
    return window.GmcExportPromptHelper
      ? window.GmcExportPromptHelper.formatTokenBadge(info)
      : "";
  }

  /** Délègue la construction du prompt d'export à GmcExportPromptHelper. */
  buildExportPrompt(
    mode,
    filename,
    fileCount,
    estTokens,
    subpaths = [],
    chunkInfo = null
  ) {
    if (window.GmcExportPromptHelper) {
      return window.GmcExportPromptHelper.buildExportPrompt(
        mode,
        filename,
        fileCount,
        estTokens,
        subpaths,
        chunkInfo
      );
    }
    const bt = "\x60";
    return `Fichier joint (${bt}${filename}${bt}) :`;
  }

  /** Ferme et détruit le panneau du menu d'export s'il est ouvert. */
  close() {
    if (this.menuEl) {
      this.menuEl.remove();
      this.menuEl = null;
    }
  }

  /** Extrait les sous-dossiers et éléments complémentaires cochés. */
  collectSelections(folderCheckboxes, extraCheckboxes) {
    const checked = folderCheckboxes
      .filter((c) => c.checked)
      .map((c) => c.dataset?.folder || c.getAttribute?.("data-folder") || "");
    const isPartial = folderCheckboxes.length > 0
      && checked.length < folderCheckboxes.length;
    const subpaths = isPartial ? checked.filter(Boolean) : [];
    const extras = extraCheckboxes.length > 0
      ? extraCheckboxes
        .filter((c) => c.checked)
        .map((c) => c.dataset?.extraId || c.getAttribute?.("data-extra-id") || "")
        .filter(Boolean)
      : undefined;
    return { subpaths, extras };
  }
  /** Interroge EXPORT_PREVIEW pour mettre à jour les estimations. */
  refreshDynamicEstimates(modeBtnsById, folderCheckboxes, extraCheckboxes = []) {
    const hasMsg = typeof chrome !== "undefined"
      && chrome.runtime?.id
      && typeof chrome.runtime.sendMessage === "function";
    if (!hasMsg) return;
    const { subpaths, extras } = this.collectSelections(
      folderCheckboxes,
      extraCheckboxes
    );
    const recMode = this.budget ? this.budget.getRecommendedExportMode() : "full";
    for (const item of this.MODES) {
      const btn = modeBtnsById[item.id];
      if (!btn) continue;
      btn.classList?.toggle("gmc-export-mode-recommended", item.id === recMode);
      const star = item.id === recMode ? "⭐ " : "";
      btn.textContent = `${star}${item.label} (…)`;
    }
    try {
      const extraObj = extras !== undefined ? { extras } : {};
      const msg = {
        type: "EXPORT_PREVIEW",
        project: this.activeProject,
        subpaths,
        ...extraObj
      };
      chrome.runtime.sendMessage(msg, (res) => {
        this.lastPreviewModes = res?.ok && res.modes ? res.modes : {};
        for (const item of this.MODES) {
          const btn = modeBtnsById[item.id];
          if (btn) {
            const star = item.id === recMode ? "⭐ " : "";
            const badge = this.formatTokenBadge(this.lastPreviewModes[item.id]);
            btn.textContent = `${star}${item.label}${badge}`;
          }
        }
      });
    } catch (_err) {}
  }

  /** Construit la grille des cases à cocher des sous-dossiers et TODO. */
  buildFolderSelector(
    folders,
    folderCheckboxes,
    extraCheckboxes,
    todoEntry,
    onChangeFn
  ) {
    const folderBox = document.createElement("div");
    folderBox.className = "gmc-export-folders-box";
    const list = Array.isArray(folders) ? folders : [];
    if (list.length === 0 && !todoEntry) return folderBox;
    const fTitle = document.createElement("div");
    fTitle.className = "gmc-export-sublabel";
    fTitle.textContent = "Dossiers du projet à inclure :";
    folderBox.appendChild(fTitle);
    const grid = document.createElement("div");
    grid.className = "gmc-export-folders-grid";
    for (const dirName of list) {
      const { lbl, cb } = window.GmcExportPromptHelper.createFilterChip(
        dirName,
        true,
        onChangeFn
      );
      cb.dataset.folder = dirName;
      folderCheckboxes.push(cb);
      grid.appendChild(lbl);
    }
    if (todoEntry) {
      const { lbl, cb } = window.GmcExportPromptHelper.createFilterChip(
        todoEntry.label || "TODO.md",
        todoEntry.default_checked,
        onChangeFn
      );
      cb.dataset.extraId = todoEntry.id;
      extraCheckboxes.push(cb);
      grid.appendChild(lbl);
    }
    folderBox.appendChild(grid);
    return folderBox;
  }
  /** Extrait le nom court du projet pour une entrée d'interface. */
  extractInterfaceProjectName(entry) {
    if (entry?.project) return String(entry.project).trim();
    const rawId = String(entry?.id || "");
    const m = rawId.match(/^\.\.\/([^/\\]+)\//);
    if (m) return m.at(1);
    const cleanLbl = String(entry?.label || rawId).replace(/^📄\s*/, "");
    return cleanLbl.split("/").at(0).trim();
  }

  /** Construit le bloc distinct « Interfaces » des projets frères. */
  buildInterfacesSelector(interfaceEntries, extraCheckboxes, onChangeFn) {
    const box = document.createElement("div");
    box.className = "gmc-export-extras-box";
    if (!Array.isArray(interfaceEntries) || interfaceEntries.length === 0) {
      return box;
    }
    const title = document.createElement("div");
    title.className = "gmc-export-extras-label";
    title.textContent = "📄 Interfaces :";
    box.appendChild(title);
    const grid = document.createElement("div");
    grid.className = "gmc-export-folders-grid";
    for (const entry of interfaceEntries) {
      const projName = this.extractInterfaceProjectName(entry);
      const { lbl, cb } = window.GmcExportPromptHelper.createFilterChip(
        projName,
        entry.default_checked,
        onChangeFn,
        "gmc-export-extra-chip",
        String(entry.id || projName)
      );
      cb.dataset.extraId = entry.id;
      extraCheckboxes.push(cb);
      grid.appendChild(lbl);
    }
    box.appendChild(grid);
    return box;
  }

  /** Construit la liste des boutons de modes d'export. */
  buildModesList(modeBtnsById, folderCheckboxes, extraCheckboxes, onSelectMode) {
    const list = document.createElement("div");
    list.className = "gmc-git-panel-list";
    const recMode = this.budget ? this.budget.getRecommendedExportMode() : "full";
    for (const item of this.MODES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `gmc-git-item-row gmc-export-mode-btn gmc-export-tone-${item.tone}`;
      btn.title = item.hint;
      btn.textContent = item.label;
      modeBtnsById[item.id] = btn;
      btn.addEventListener("click", (e) => {
        e?.stopPropagation?.();
        const est = Number(this.lastPreviewModes?.[item.id]?.tokens || 0);
        const { subpaths, extras } = this.collectSelections(
          folderCheckboxes,
          extraCheckboxes
        );
        this.close();
        const needsConfirm = item.id !== recMode
          && Boolean(this.budget?.shouldConfirmHeavyExport(est));
        const warnMsg = `Cet export pèse ~${(est / 1000).toFixed(1)}k tokens `
          + "et risque de saturer la conversation.\nContinuer quand même ?";
        if (needsConfirm && typeof window.confirm === "function" && !window.confirm(warnMsg)) {
          return;
        }
        onSelectMode(item.id, subpaths, extras);
      });
      list.appendChild(btn);
    }
    return list;
  }
  /** Construit l'en-tête et la barre d'actions de fermeture du menu. */
  _buildMenuChrome(projectName) {
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    const fmt = window.GmcPanelDragHelper?.formatProjectBadge;
    const projBadge = fmt ? fmt(projectName) : ` [${this.activeProject || "."}]`;
    header.textContent = `📦 Périmètre d'export${projBadge} (⭐ = recommandé)`;
    const actions = document.createElement("div");
    actions.className = "gmc-git-panel-actions";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gmc-git-btn-close";
    closeBtn.textContent = "Fermer";
    closeBtn.addEventListener("click", () => this.close());
    actions.appendChild(closeBtn);
    return { header, actions };
  }

  /** Assemble les sections de filtres et modes dans le panneau d'export. */
  _populateMenuSections(panel, header, actions, folders, extrasList, onSelectMode) {
    const folderCheckboxes = [];
    const extraCheckboxes = [];
    const modeBtnsById = {};
    /** Actualise les estimations de tokens à chaque filtre coché. */
    const onFilter = () => {
      this.refreshDynamicEstimates(modeBtnsById, folderCheckboxes, extraCheckboxes);
    };
    const items = Array.isArray(extrasList) ? extrasList : [];
    const todoEntry = items.find((e) => e?.kind === "todo" || e?.id === "TODO.md") || null;
    const folderBox = this.buildFolderSelector(
      folders, folderCheckboxes, extraCheckboxes, todoEntry, onFilter
    );
    const interfacesBox = this.buildInterfacesSelector(
      items.filter((e) => e && e !== todoEntry), extraCheckboxes, onFilter
    );
    const list = this.buildModesList(
      modeBtnsById, folderCheckboxes, extraCheckboxes, onSelectMode
    );
    panel.append(
      header,
      ...(folderBox.children.length > 0 ? [folderBox] : []),
      ...(interfacesBox.children.length > 0 ? [interfacesBox] : []),
      list, actions
    );
    return { modeBtnsById, folderCheckboxes, extraCheckboxes };
  }

  /** Ouvre ou ferme le panneau déplaçable de choix d'export. */
  toggle(onSelectMode, folders = [], projectName = "", extrasList = []) {
    if (this.menuEl) {
      this.close();
      return;
    }
    this.activeProject = String(projectName || "").trim();
    const panel = document.createElement("div");
    panel.className = "gmc-git-panel gmc-export-menu-panel";
    const { header, actions } = this._buildMenuChrome(projectName);
    const { modeBtnsById, folderCheckboxes, extraCheckboxes } =
      this._populateMenuSections(panel, header, actions, folders, extrasList, onSelectMode);
    document.body.appendChild(panel);
    window.GmcPanelDragHelper?.attach?.(panel, header, "export_menu");
    this.menuEl = panel;
    this.refreshDynamicEstimates(modeBtnsById, folderCheckboxes, extraCheckboxes);
  }
}
window.GmcExportMenuManager = ExportMenuManager;

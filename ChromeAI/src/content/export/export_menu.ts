// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { ExportChunk, ExportModeEstimate } from "./export_prompt_helper";
import { ExportPromptHelper } from "./export_prompt_helper";

/** Contrat minimal du gestionnaire de budget pour l'export. */
export interface ExportBudgetTarget {
  getRecommendedExportMode?: () => "skeleton" | "full" | string;
  shouldConfirmHeavyExport?: (estimatedTokens: number) => boolean;
}

/** Entrée d'élément complémentaire (TODO ou interface de projet frère). */
export interface ExportExtraEntry {
  id: string;
  kind?: "todo" | "interface" | string;
  label?: string;
  project?: string;
  default_checked?: boolean;
}

/** Callback déclenché lors de la sélection d'un mode d'export. */
export type ExportSelectCallback = (
  mode: string,
  subpaths: string[],
  extras?: string[]
) => void;

/** Menu de sélection du type d'export, dossiers, TODO et interfaces. */
export class ExportMenuManager {
  readonly budget: ExportBudgetTarget | null;
  readonly DEEPSEEK_SAFE_CHUNK_TOKENS = 22000;
  readonly GOOGLE_AI_SAFE_CHUNK_TOKENS = 180000;
  menuEl: HTMLElement | null = null;
  activeProject = "";
  lastPreviewModes: Record<string, ExportModeEstimate> = {};
  readonly MODES = [
    {
      id: "skeleton",
      tone: "safe",
      label: "🦴 Squelette / Signatures 🟢",
      hint: "Uniquement les imports et signatures (~85% plus léger)",
    },
    {
      id: "code",
      tone: "warn",
      label: "💻 Code uniquement (sans tests) 🟡",
      hint: "Uniquement le code applicatif, sans les tests",
    },
    {
      id: "tests",
      tone: "warn",
      label: "🧪 Tests uniquement 🟡",
      hint: "Uniquement les suites de tests unitaires",
    },
    {
      id: "full",
      tone: "heavy",
      label: "📦 Export complet (code + tests) 🔴",
      hint: "Tous les fichiers sources et les tests",
    },
  ] as const;

  constructor(budgetManager: ExportBudgetTarget | null = null) {
    this.budget = budgetManager;
  }

  /** Délègue la détection d'hôte DeepSeek à ExportPromptHelper. */
  isDeepSeekHost(): boolean {
    return ExportPromptHelper.isDeepSeekHost();
  }

  /** Retourne le plafond de tokens par lot selon l'adaptateur actif. */
  getSafeChunkTokenLimit(): number {
    const adapter = ExportPromptHelper.getSiteAdapter();
    if (adapter?.safeChunkTokenLimit) return adapter.safeChunkTokenLimit;
    return this.isDeepSeekHost()
      ? this.DEEPSEEK_SAFE_CHUNK_TOKENS
      : this.GOOGLE_AI_SAFE_CHUNK_TOKENS;
  }

  /** Délègue l'estimation en tokens à ExportPromptHelper. */
  estimateTextTokens(text: string): number {
    return ExportPromptHelper.estimateTextTokens(text);
  }

  /** Délègue le découpage en lots à ExportPromptHelper. */
  splitExportIntoChunks(
    content: string,
    filename: string,
    maxTokens: number | null = null
  ): ExportChunk[] {
    const limit = Number(maxTokens) > 0
      ? Number(maxTokens)
      : this.getSafeChunkTokenLimit();
    return ExportPromptHelper.splitExportIntoChunks(content, filename, limit);
  }
  /** Délègue le formatage du badge de volume à ExportPromptHelper. */
  formatTokenBadge(info?: ExportModeEstimate | null): string {
    return ExportPromptHelper.formatTokenBadge(info);
  }

  /** Délègue la construction du prompt d'export à ExportPromptHelper. */
  buildExportPrompt(
    mode: string,
    filename: string,
    fileCount?: number,
    estTokens = 0,
    subpaths: string[] = [],
    chunkInfo: Pick<ExportChunk, "part" | "totalParts"> | null = null
  ): string {
    return ExportPromptHelper.buildExportPrompt(
      mode,
      filename,
      fileCount,
      estTokens,
      subpaths,
      chunkInfo
    );
  }

  /** Ferme et détruit le panneau du menu d'export s'il est ouvert. */
  close(): void {
    if (this.menuEl) {
      this.menuEl.remove();
      this.menuEl = null;
    }
  }

  /** Extrait les sous-dossiers et éléments complémentaires cochés. */
  collectSelections(
    folderCheckboxes: HTMLInputElement[],
    extraCheckboxes: HTMLInputElement[]
  ): { subpaths: string[]; extras?: string[] } {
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
  refreshDynamicEstimates(
    modeBtnsById: Record<string, HTMLButtonElement>,
    folderCheckboxes: HTMLInputElement[],
    extraCheckboxes: HTMLInputElement[] = []
  ): void {
    const hasMsg = typeof chrome !== "undefined"
      && chrome.runtime?.id
      && typeof chrome.runtime.sendMessage === "function";
    if (!hasMsg) return;
    const { subpaths, extras } = this.collectSelections(
      folderCheckboxes,
      extraCheckboxes
    );
    const recMode = this.budget?.getRecommendedExportMode?.() || "full";
    for (const item of this.MODES) {
      const btn = modeBtnsById[item.id];
      if (!btn) continue;
      btn.classList?.toggle("gmc-export-mode-recommended", item.id === recMode);
      btn.textContent = `${item.id === recMode ? "⭐ " : ""}${item.label} (…)`;
    }
    try {
      const extraObj = extras !== undefined ? { extras } : {};
      const msg = {
        type: "EXPORT_PREVIEW",
        project: this.activeProject,
        subpaths,
        ...extraObj,
      };
      chrome.runtime.sendMessage(msg, (res?: { ok?: boolean; modes?: Record<string, ExportModeEstimate> }) => {
        this.lastPreviewModes = res?.ok && res.modes ? res.modes : {};
        for (const item of this.MODES) {
          const btn = modeBtnsById[item.id];
          if (btn) {
            const star = item.id === recMode ? "⭐ " : "";
            btn.textContent = `${star}${item.label}${this.formatTokenBadge(this.lastPreviewModes[item.id])}`;
          }
        }
      });
    } catch {}
  }

  /** Construit la grille des cases à cocher des sous-dossiers et TODO. */
  buildFolderSelector(
    folders: string[],
    folderCheckboxes: HTMLInputElement[],
    extraCheckboxes: HTMLInputElement[],
    todoEntry: ExportExtraEntry | null,
    onChangeFn: () => void
  ): HTMLDivElement {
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
      const { lbl, cb } = ExportPromptHelper.createFilterChip(dirName, true, onChangeFn);
      cb.dataset.folder = dirName;
      folderCheckboxes.push(cb);
      grid.appendChild(lbl);
    }
    if (todoEntry) {
      const { lbl, cb } = ExportPromptHelper.createFilterChip(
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
  extractInterfaceProjectName(entry: ExportExtraEntry): string {
    if (entry?.project) return String(entry.project).trim();
    const rawId = String(entry?.id || "");
    const m = rawId.match(/^\.\.\/([^/\\]+)\//);
    if (m) return m[1];
    return String(entry?.label || rawId).replace(/^📄\s*/, "").split("/")[0].trim();
  }

  /** Construit le bloc distinct « Interfaces » des projets frères. */
  buildInterfacesSelector(
    interfaceEntries: ExportExtraEntry[],
    extraCheckboxes: HTMLInputElement[],
    onChangeFn: () => void
  ): HTMLDivElement {
    const box = document.createElement("div");
    box.className = "gmc-export-extras-box";
    if (!Array.isArray(interfaceEntries) || interfaceEntries.length === 0) return box;
    const title = document.createElement("div");
    title.className = "gmc-export-extras-label";
    title.textContent = "📄 Interfaces :";
    box.appendChild(title);
    const grid = document.createElement("div");
    grid.className = "gmc-export-folders-grid";
    for (const entry of interfaceEntries) {
      const projName = this.extractInterfaceProjectName(entry);
      const { lbl, cb } = ExportPromptHelper.createFilterChip(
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
  buildModesList(
    modeBtnsById: Record<string, HTMLButtonElement>,
    folderCheckboxes: HTMLInputElement[],
    extraCheckboxes: HTMLInputElement[],
    onSelectMode: ExportSelectCallback
  ): HTMLDivElement {
    const list = document.createElement("div");
    list.className = "gmc-git-panel-list";
    const recMode = this.budget?.getRecommendedExportMode?.() || "full";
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
        const { subpaths, extras } = this.collectSelections(folderCheckboxes, extraCheckboxes);
        this.close();
        const needsConfirm = item.id !== recMode && Boolean(this.budget?.shouldConfirmHeavyExport?.(est));
        const warnMsg = `Cet export pèse ~${(est / 1000).toFixed(1)}k tokens et risque de saturer la conversation.\nContinuer quand même ?`;
        if (needsConfirm && typeof window.confirm === "function" && !window.confirm(warnMsg)) return;
        onSelectMode(item.id, subpaths, extras);
      });
      list.appendChild(btn);
    }
    return list;
  }

  /** Construit l'en-tête et la barre d'actions de fermeture du menu. */
  private _buildMenuChrome(projectName: string): { header: HTMLDivElement; actions: HTMLDivElement } {
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    const drag = (window as unknown as { GmcPanelDragHelper?: { formatProjectBadge?: (p: string) => string } }).GmcPanelDragHelper;
    header.textContent = `📦 Périmètre d'export${drag?.formatProjectBadge ? drag.formatProjectBadge(projectName) : ` [${this.activeProject || "."}]`} (⭐ = recommandé)`;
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
  private _populateMenuSections(
    panel: HTMLDivElement,
    header: HTMLDivElement,
    actions: HTMLDivElement,
    folders: string[],
    extrasList: ExportExtraEntry[],
    onSelectMode: ExportSelectCallback
  ) {
    const folderCheckboxes: HTMLInputElement[] = [];
    const extraCheckboxes: HTMLInputElement[] = [];
    const modeBtnsById: Record<string, HTMLButtonElement> = {};
    /** Actualise les estimations de tokens à chaque filtre coché. */
    const onFilter = () => this.refreshDynamicEstimates(modeBtnsById, folderCheckboxes, extraCheckboxes);
    const items = Array.isArray(extrasList) ? extrasList : [];
    const todoEntry = items.find((e) => e?.kind === "todo" || e?.id === "TODO.md") || null;
    const folderBox = this.buildFolderSelector(folders, folderCheckboxes, extraCheckboxes, todoEntry, onFilter);
    const interfacesBox = this.buildInterfacesSelector(items.filter((e) => e && e !== todoEntry), extraCheckboxes, onFilter);
    const list = this.buildModesList(modeBtnsById, folderCheckboxes, extraCheckboxes, onSelectMode);
    panel.append(
      header,
      ...(folderBox.children.length > 0 ? [folderBox] : []),
      ...(interfacesBox.children.length > 0 ? [interfacesBox] : []),
      list,
      actions
    );
    return { modeBtnsById, folderCheckboxes, extraCheckboxes };
  }

  /** Ouvre ou ferme le panneau déplaçable de choix d'export. */
  toggle(
    onSelectMode: ExportSelectCallback,
    folders: string[] = [],
    projectName = "",
    extrasList: ExportExtraEntry[] = []
  ): void {
    if (this.menuEl) { this.close(); return; }
    this.activeProject = String(projectName || "").trim();
    const panel = document.createElement("div");
    panel.className = "gmc-git-panel gmc-export-menu-panel";
    const { header, actions } = this._buildMenuChrome(projectName);
    const { modeBtnsById, folderCheckboxes, extraCheckboxes } = this._populateMenuSections(
      panel,
      header,
      actions,
      folders,
      extrasList,
      onSelectMode
    );
    document.body.appendChild(panel);
    const drag = (window as unknown as { GmcPanelDragHelper?: { attach?: (p: HTMLElement, h: HTMLElement, k: string) => void } }).GmcPanelDragHelper;
    drag?.attach?.(panel, header, "export_menu");
    this.menuEl = panel;
    this.refreshDynamicEstimates(modeBtnsById, folderCheckboxes, extraCheckboxes);
  }
}

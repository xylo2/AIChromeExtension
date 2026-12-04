// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Menu de sélection du type d'export, filtrage par dossiers, TODO, interfaces et budget.
 */
class ExportMenuManager {
  /** Initialise les modes d'export disponibles et le gestionnaire de budget associé. */
  constructor(budgetManager = null) {
    this.budget = budgetManager;
    this.DEEPSEEK_SAFE_CHUNK_TOKENS = 22000;
    this.menuEl = null;
    this.lastPreviewModes = {};
    this.MODES = [
      { id: "skeleton", tone: "safe", label: "🦴 Squelette / Signatures 🟢", hint: "Uniquement les imports et signatures (~85% plus léger)" },
      { id: "code", tone: "warn", label: "💻 Code uniquement (sans tests) 🟡", hint: "Uniquement le code applicatif, sans les suites de tests" },
      { id: "tests", tone: "warn", label: "🧪 Tests uniquement 🟡", hint: "Uniquement les suites de tests unitaires" },
      { id: "full", tone: "heavy", label: "📦 Export complet (code + tests) 🔴", hint: "Tous les fichiers sources et les tests (à réserver aux nouveaux chats)" }
    ];
  }

  /** Indique si l'hôte actif est DeepSeek (limite stricte ~25-30k tokens par pièce jointe). */
  isDeepSeekHost() {
    const h = typeof window !== "undefined" ? String(window.location?.hostname || "") : "";
    const dsRoot = ["deepseek", "com"].join(".");
    return h === dsRoot || h.endsWith("." + dsRoot);
  }

  /** Estime le volume en tokens d'une chaîne (~4 caractères par token). */
  estimateTextTokens(text) {
    const s = String(text || "");
    return s ? Math.max(1, Math.ceil(s.length / 4)) : 0;
  }

  /** Regroupe des sections de fichiers en lots ne dépassant pas maxTokens. */
  groupSectionsByTokenLimit(sections, maxTokens) {
    const groups = [];
    let currSecs = [], currToks = 0;
    for (const sec of sections) {
      const secToks = this.estimateTextTokens(sec);
      if (currSecs.length > 0 && currToks + secToks > maxTokens) {
        groups.push(currSecs);
        currSecs = [];
        currToks = 0;
      }
      currSecs.push(sec);
      currToks += secToks;
    }
    if (currSecs.length > 0) groups.push(currSecs);
    return groups;
  }

  /** Découpe un export consolidé en lots <= maxTokens aux frontières de fichiers. */
  splitExportIntoChunks(content, filename, maxTokens = this.DEEPSEEK_SAFE_CHUNK_TOKENS) {
    const raw = String(content || ""), fname = String(filename || "project_export.txt");
    if (!raw || this.estimateTextTokens(raw) <= maxTokens) {
      return [{ filename: fname, content: raw, tokens: this.estimateTextTokens(raw), fileCount: 0, part: 1, totalParts: 1 }];
    }
    const sections = [];
    let currBlock = [];
    const isFileSep = (ln) => /^===\s*FILE:\s*.+===\s*$/.test(ln) || /^---\s+\S.+\s+---\s*$/.test(ln);
    for (const ln of raw.split("\n")) {
      if (isFileSep(ln) && currBlock.length > 0) { sections.push(currBlock.join("\n") + "\n"); currBlock = []; }
      currBlock.push(ln);
    }
    if (currBlock.length > 0) sections.push(currBlock.join("\n"));
    const groups = this.groupSectionsByTokenLimit(sections, maxTokens);
    const totalParts = groups.length, stem = fname.replace(/\.txt$/i, "");
    return groups.map((secs, idx) => {
      const partNum = idx + 1;
      const partName = totalParts > 1 ? `${stem}_part${partNum}_of_${totalParts}.txt` : fname;
      const fullText = `=== LOT ${partNum}/${totalParts} (${secs.length} bloc(s)) ===\n\n` + secs.join("");
      return { filename: partName, content: fullText, tokens: this.estimateTextTokens(fullText), fileCount: secs.length, part: partNum, totalParts };
    });
  }

  /** Formate le badge de volume estimé en tokens et nombre de fichiers pour un mode. */
  formatTokenBadge(info) {
    if (!info || typeof info.tokens !== "number") return "";
    const tokStr = info.tokens >= 1000 ? `~${(info.tokens / 1000).toFixed(1)}k tok` : `~${info.tokens} tok`;
    return ` (${tokStr}${typeof info.files === "number" ? `, ${info.files} fic.` : ""})`;
  }
  /** Construit le message d'accompagnement envoyé avec le fichier d'export joint. */
  buildExportPrompt(mode, filename, fileCount, estTokens, subpaths = [], chunkInfo = null) {
    const cleanMode = ["full", "code", "tests", "modified", "skeleton"].includes(mode) ? mode : "full";
    const tokInfo = estTokens > 0 ? ` (~${estTokens >= 1000 ? `${(estTokens / 1000).toFixed(1)}k` : estTokens} tokens)` : "";
    const countInfo = Number(fileCount) > 0 ? `, ${fileCount} fichier(s)` : "";
    const subInfo = Array.isArray(subpaths) && subpaths.length > 0 ? ` [Dossiers : ${subpaths.join(", ")}]` : "";
    if (chunkInfo && chunkInfo.totalParts > 1) {
      const isLast = chunkInfo.part === chunkInfo.totalParts;
      const nextStep = isLast
        ? "C'est le dernier lot : tu disposes maintenant de 100 % du projet."
        : `Réponds simplement « Lot ${chunkInfo.part}/${chunkInfo.totalParts} reçu » en attendant le lot ${chunkInfo.part + 1}/${chunkInfo.totalParts} (ne réponds pas encore sur le fond).`;
      return `Fichier joint (\x60${filename}\x60 — Lot ${chunkInfo.part}/${chunkInfo.totalParts}${countInfo}${tokInfo})${subInfo} :\n${nextStep}`;
    }
    const labels = {
      modified: "Export partiel : FICHIERS MODIFIÉS GIT UNIQUEMENT", code: "Export partiel : CODE UNIQUEMENT (sans les fichiers de tests)",
      skeleton: "Export partiel : SQUELETTE / SIGNATURES UNIQUEMENT", tests: "Export partiel : TESTS UNIQUEMENT", full: "Export COMPLET du projet (code + tests)"
    };
    return `Fichier joint (\x60${filename}\x60${countInfo}${tokInfo})${subInfo} — **${labels[cleanMode]}** :`;
  }

  /** Ferme et détruit le panneau du menu d'export s'il est ouvert. */
  close() { if (this.menuEl) { this.menuEl.remove(); this.menuEl = null; } }

  /** Extrait les sous-dossiers et éléments complémentaires cochés. */
  collectSelections(folderCheckboxes, extraCheckboxes) {
    const checked = folderCheckboxes.filter((c) => c.checked).map((c) => c.dataset.folder);
    const subpaths = folderCheckboxes.length > 0 && checked.length < folderCheckboxes.length ? checked : [];
    const extras = extraCheckboxes.length > 0 ? extraCheckboxes.filter((c) => c.checked).map((c) => c.dataset.extraId) : undefined;
    return { subpaths, extras };
  }

  /** Interroge EXPORT_PREVIEW pour mettre à jour dynamiquement les estimations de tokens. */
  refreshDynamicEstimates(modeBtnsById, folderCheckboxes, extraCheckboxes = []) {
    if (typeof chrome === "undefined" || !chrome.runtime?.id || typeof chrome.runtime.sendMessage !== "function") return;
    const { subpaths, extras } = this.collectSelections(folderCheckboxes, extraCheckboxes);
    const recMode = this.budget ? this.budget.getRecommendedExportMode() : "full";
    for (const item of this.MODES) {
      const btn = modeBtnsById[item.id];
      if (!btn) continue;
      btn.classList?.toggle("gmc-export-mode-recommended", item.id === recMode);
      btn.textContent = `${item.id === recMode ? "⭐ " : ""}${item.label} (…)`;
    }
    try {
      chrome.runtime.sendMessage({ type: "EXPORT_PREVIEW", subpaths, ...(extras !== undefined ? { extras } : {}) }, (res) => {
        this.lastPreviewModes = res?.ok && res.modes ? res.modes : {};
        for (const item of this.MODES) {
          const btn = modeBtnsById[item.id];
          if (btn) btn.textContent = `${item.id === recMode ? "⭐ " : ""}${item.label}${this.formatTokenBadge(this.lastPreviewModes[item.id])}`;
        }
      });
    } catch (_err) {}
  }

  /** Construit la grille des cases à cocher des sous-dossiers et du TODO du projet actif. */
  buildFolderSelector(folders, folderCheckboxes, extraCheckboxes, todoEntry, onChangeFn) {
    const folderBox = document.createElement("div"); folderBox.className = "gmc-export-folders-box";
    const list = Array.isArray(folders) ? folders : [];
    if (list.length === 0 && !todoEntry) return folderBox;
    const fTitle = document.createElement("div"); fTitle.className = "gmc-export-sublabel"; fTitle.textContent = "Dossiers du projet à inclure :"; folderBox.appendChild(fTitle);
    const grid = document.createElement("div"); grid.className = "gmc-export-folders-grid";
    for (const dirName of list) {
      const lbl = document.createElement("label"); lbl.className = "gmc-export-folder-chip";
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = true; cb.dataset.folder = dirName;
      cb.addEventListener("change", onChangeFn);
      folderCheckboxes.push(cb); lbl.append(cb, document.createTextNode(` ${dirName}`)); grid.appendChild(lbl);
    }
    if (todoEntry) {
      const lbl = document.createElement("label"); lbl.className = "gmc-export-folder-chip";
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = Boolean(todoEntry.default_checked); cb.dataset.extraId = todoEntry.id;
      cb.addEventListener("change", onChangeFn);
      extraCheckboxes.push(cb); lbl.append(cb, document.createTextNode(` ${todoEntry.label || "TODO.md"}`)); grid.appendChild(lbl);
    }
    folderBox.appendChild(grid);
    return folderBox;
  }

  /** Extrait le nom court du projet pour une entrée de contrat d'interface. */
  extractInterfaceProjectName(entry) {
    if (entry?.project) return String(entry.project).trim();
    const rawId = String(entry?.id || "");
    const m = rawId.match(/^\.\.\/([^/\\]+)\//);
    if (m) return m.at(1);
    return String(entry?.label || rawId).replace(/^📄\s*/, "").split("/").at(0).trim();
  }

  /** Construit le bloc distinct « Interfaces » listant uniquement les projets frères. */
  buildInterfacesSelector(interfaceEntries, extraCheckboxes, onChangeFn) {
    const box = document.createElement("div"); box.className = "gmc-export-extras-box";
    if (!Array.isArray(interfaceEntries) || interfaceEntries.length === 0) return box;
    const title = document.createElement("div"); title.className = "gmc-export-extras-label"; title.textContent = "📄 Interfaces :"; box.appendChild(title);
    const grid = document.createElement("div"); grid.className = "gmc-export-folders-grid";
    for (const entry of interfaceEntries) {
      const projName = this.extractInterfaceProjectName(entry);
      const lbl = document.createElement("label"); lbl.className = "gmc-export-folder-chip gmc-export-extra-chip";
      lbl.title = String(entry.id || projName);
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = Boolean(entry.default_checked); cb.dataset.extraId = entry.id;
      cb.addEventListener("change", onChangeFn);
      extraCheckboxes.push(cb); lbl.append(cb, document.createTextNode(` ${projName}`)); grid.appendChild(lbl);
    }
    box.appendChild(grid);
    return box;
  }

  /** Ouvre ou ferme le panneau déplaçable de choix du périmètre et du mode d'export. */
  toggle(onSelectMode, folders = [], projectName = "", extrasList = []) {
    if (this.menuEl) { this.close(); return; }
    const panel = document.createElement("div"); panel.className = "gmc-git-panel gmc-export-menu-panel";
    const header = document.createElement("div"); header.className = "gmc-git-panel-header";
    const projBadge = window.GmcPanelDragHelper?.formatProjectBadge ? window.GmcPanelDragHelper.formatProjectBadge(projectName) : ` [${String(projectName || "").trim() || "."}]`;
    header.textContent = `📦 Périmètre d'export${projBadge} (⭐ = recommandé)`;
    const folderCheckboxes = [], extraCheckboxes = [], modeBtnsById = {};
    const onFilterChange = () => this.refreshDynamicEstimates(modeBtnsById, folderCheckboxes, extraCheckboxes);
    const items = Array.isArray(extrasList) ? extrasList : [];
    const todoEntry = items.find((e) => e?.kind === "todo" || e?.id === "TODO.md") || null;
    const interfaceEntries = items.filter((e) => e && e !== todoEntry);
    const folderBox = this.buildFolderSelector(folders, folderCheckboxes, extraCheckboxes, todoEntry, onFilterChange);
    const interfacesBox = this.buildInterfacesSelector(interfaceEntries, extraCheckboxes, onFilterChange);
    const list = document.createElement("div"); list.className = "gmc-git-panel-list";
    for (const item of this.MODES) {
      const btn = document.createElement("button"); btn.type = "button";
      btn.className = `gmc-git-item-row gmc-export-mode-btn gmc-export-tone-${item.tone}`;
      btn.title = item.hint; btn.textContent = item.label; modeBtnsById[item.id] = btn;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const est = Number(this.lastPreviewModes?.[item.id]?.tokens || 0);
        const { subpaths, extras } = this.collectSelections(folderCheckboxes, extraCheckboxes);
        this.close();
        if (this.budget?.shouldConfirmHeavyExport(est) && typeof window.confirm === "function" && !window.confirm(`Cet export pèse ~${(est / 1000).toFixed(1)}k tokens et risque de saturer la conversation.\nContinuer quand même ?`)) return;
        onSelectMode(item.id, subpaths, extras);
      });
      list.appendChild(btn);
    }
    const actions = document.createElement("div"); actions.className = "gmc-git-panel-actions";
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "gmc-git-btn-close"; closeBtn.textContent = "Fermer"; closeBtn.addEventListener("click", () => this.close());
    actions.appendChild(closeBtn);
    panel.append(header, ...(folderBox.children.length > 0 ? [folderBox] : []), ...(interfacesBox.children.length > 0 ? [interfacesBox] : []), list, actions);
    document.body.appendChild(panel);
    window.GmcPanelDragHelper?.attach?.(panel, header, "export_menu");
    this.menuEl = panel; this.refreshDynamicEstimates(modeBtnsById, folderCheckboxes, extraCheckboxes);
  }
}
window.GmcExportMenuManager = ExportMenuManager;

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Assistant centralisé permettant de déplacer et redimensionner à la souris toutes les popins
 * flottantes de l'extension (.gmc-git-panel) et de mémoriser leur position et taille.
 */
class PanelDragHelper {
  static positions = new Map();
  static sizes = new Map();

  /** Formate le badge de projet actif pour les en-têtes de popins. */
  static formatProjectBadge(projectName = "") {
    const clean = String(projectName || "").trim();
    return clean ? ` [${clean}]` : " [.]";
  }

  /** Installe une poignée de redimensionnement en bas à droite de panel. */
  static attachResizeHandle(panel, storageKey) {
    if (!panel || typeof document === "undefined" || typeof document.createElement !== "function") return;
    if (panel.querySelector?.(".gmc-panel-resize-handle")) return;
    const grip = document.createElement("div");
    grip.className = "gmc-panel-resize-handle";
    grip.title = "Cliquer-glisser pour agrandir ou redimensionner cette fenêtre";
    grip.addEventListener("mousedown", (ev) => {
      if (ev.button !== 0 || typeof panel.getBoundingClientRect !== "function") return;
      ev.preventDefault();
      ev.stopPropagation();
      const rect = panel.getBoundingClientRect();
      const startX = ev.clientX;
      const startY = ev.clientY;
      const startW = rect.width || 420;
      const startH = rect.height || 260;
      panel.style.left = `${rect.left}px`;
      panel.style.top = `${rect.top}px`;
      panel.style.right = "auto";
      panel.style.bottom = "auto";
      const onMove = (moveEv) => {
        const maxW = Math.max(300, (window.innerWidth || 1200) - rect.left - 8);
        const maxH = Math.max(160, (window.innerHeight || 800) - rect.top - 8);
        const nextW = Math.min(maxW, Math.max(300, Math.round(startW + (moveEv.clientX - startX))));
        const nextH = Math.min(maxH, Math.max(160, Math.round(startH + (moveEv.clientY - startY))));
        panel.style.width = `${nextW}px`;
        panel.style.height = `${nextH}px`;
        panel.style.maxWidth = "none";
        panel.style.maxHeight = "none";
        PanelDragHelper.sizes.set(storageKey, { width: nextW, height: nextH });
      };
      const onUp = () => {
        document.removeEventListener?.("mousemove", onMove);
        document.removeEventListener?.("mouseup", onUp);
      };
      document.addEventListener?.("mousemove", onMove);
      document.addEventListener?.("mouseup", onUp);
    });
    panel.appendChild?.(grip);
  }
  /** Restaure position et taille sauvegardées et rend panel déplaçable et redimensionnable. */
  static attach(panel, handle, storageKey = "default") {
    if (!panel || !handle || typeof handle.addEventListener !== "function") return;
    handle.title = handle.title || "Cliquer-glisser pour déplacer cette fenêtre";
    const saved = PanelDragHelper.positions.get(storageKey);
    if (saved) {
      panel.style.left = `${saved.left}px`;
      panel.style.top = `${saved.top}px`;
      panel.style.right = "auto";
      panel.style.bottom = "auto";
    }
    const savedSize = PanelDragHelper.sizes.get(storageKey);
    if (savedSize) {
      panel.style.width = `${savedSize.width}px`;
      panel.style.height = `${savedSize.height}px`;
      panel.style.maxWidth = "none";
      panel.style.maxHeight = "none";
    }
    PanelDragHelper.attachResizeHandle(panel, storageKey);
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
        PanelDragHelper.positions.set(storageKey, { left: nextLeft, top: nextTop });
      };
      const onUp = () => {
        document.removeEventListener?.("mousemove", onMove);
        document.removeEventListener?.("mouseup", onUp);
      };
      document.addEventListener?.("mousemove", onMove);
      document.addEventListener?.("mouseup", onUp);
    });
  }
}
window.GmcPanelDragHelper = PanelDragHelper;

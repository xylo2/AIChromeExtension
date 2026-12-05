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

  /** Borne les coordonnées (left, top) pour garder la popin entièrement dans la fenêtre. */
  static clampPosition(left, top, width, height) {
    const viewW = typeof window !== "undefined" && Number(window.innerWidth) > 0 ? window.innerWidth : 1200;
    const viewH = typeof window !== "undefined" && Number(window.innerHeight) > 0 ? window.innerHeight : 800;
    const safeW = Math.min(Math.max(260, Number(width) || 420), Math.max(260, viewW - 16));
    const safeH = Math.min(Math.max(120, Number(height) || 240), Math.max(120, viewH - 16));
    const maxLeft = Math.max(8, viewW - safeW - 8);
    const maxTop = Math.max(8, viewH - safeH - 8);
    return {
      left: Math.min(maxLeft, Math.max(8, Math.round(left))),
      top: Math.min(maxTop, Math.max(8, Math.round(top)))
    };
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
      const clampedStart = PanelDragHelper.clampPosition(rect.left, rect.top, startW, startH);
      panel.style.left = `${clampedStart.left}px`;
      panel.style.top = `${clampedStart.top}px`;
      panel.style.right = "auto";
      panel.style.bottom = "auto";
      const onMove = (moveEv) => {
        const maxW = Math.max(300, (window.innerWidth || 1200) - clampedStart.left - 8);
        const maxH = Math.max(160, (window.innerHeight || 800) - clampedStart.top - 8);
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

  /** Restaure position et taille bornées et rend panel déplaçable (en-tête ou Alt+clic). */
  static attach(panel, handle, storageKey = "default") {
    if (!panel || !handle || typeof handle.addEventListener !== "function") return;
    handle.title = handle.title || "Cliquer-glisser pour déplacer cette fenêtre (ou Alt + glisser)";
    const savedSize = PanelDragHelper.sizes.get(storageKey);
    if (savedSize) {
      panel.style.width = `${savedSize.width}px`;
      panel.style.height = `${savedSize.height}px`;
      panel.style.maxWidth = "none";
      panel.style.maxHeight = "none";
    }
    const saved = PanelDragHelper.positions.get(storageKey);
    if (saved) {
      const rect = typeof panel.getBoundingClientRect === "function" ? panel.getBoundingClientRect() : null;
      const clamped = PanelDragHelper.clampPosition(saved.left, saved.top, savedSize?.width || rect?.width || 420, savedSize?.height || rect?.height || 260);
      panel.style.left = `${clamped.left}px`;
      panel.style.top = `${clamped.top}px`;
      panel.style.right = "auto";
      panel.style.bottom = "auto";
      PanelDragHelper.positions.set(storageKey, clamped);
    }
    PanelDragHelper.attachResizeHandle(panel, storageKey);
    const startDrag = (ev) => {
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
        const curRect = panel.getBoundingClientRect();
        const clamped = PanelDragHelper.clampPosition(
          moveEv.clientX - offsetX,
          moveEv.clientY - offsetY,
          curRect.width || rect.width || 420,
          curRect.height || rect.height || 260
        );
        panel.style.left = `${clamped.left}px`;
        panel.style.top = `${clamped.top}px`;
        PanelDragHelper.positions.set(storageKey, clamped);
      };
      const onUp = () => {
        document.removeEventListener?.("mousemove", onMove);
        document.removeEventListener?.("mouseup", onUp);
      };
      document.addEventListener?.("mousemove", onMove);
      document.addEventListener?.("mouseup", onUp);
    };
    handle.addEventListener("mousedown", startDrag);
    panel.addEventListener?.("mousedown", (ev) => { if (ev.altKey) startDrag(ev); });
  }
}
window.GmcPanelDragHelper = PanelDragHelper;

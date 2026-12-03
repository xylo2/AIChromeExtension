// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Assistant centralisé permettant de déplacer à la souris toutes les popins
 * flottantes de l'extension (.gmc-git-panel) et de mémoriser leur position.
 */
class PanelDragHelper {
  static positions = new Map();

  /** Formate le badge de projet actif pour les en-têtes de popins. */
  static formatProjectBadge(projectName = "") {
    const clean = String(projectName || "").trim();
    return clean ? ` [${clean}]` : " [.]";
  }

  /** Restaure la position sauvegardée et rend panel déplaçable via handle. */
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

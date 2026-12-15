// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Déplacement souris et redimensionnement 8 directions des popins.
 */
class PanelDragHelper {
  static positions = new Map();
  static sizes = new Map();
  static EDGE_MARGIN_PX = 8;
  static MIN_WIDTH_PX = 300;
  static MIN_HEIGHT_PX = 160;

  /** Formate le badge de projet actif pour les en-têtes de popins. */
  static formatProjectBadge(projectName = "") {
    const clean = String(projectName || "").trim();
    return clean ? ` [${clean}]` : " [.]";
  }

  /** Indique si la cible du clic est un contrôle interactif natif. */
  static isInteractiveTarget(target) {
    if (!target) return false;
    const tag = String(target.tagName || "").toUpperCase();
    const interactive = [
      "SELECT", "OPTION", "BUTTON", "INPUT", "TEXTAREA", "LABEL", "A"
    ];
    if (interactive.includes(tag)) return true;
    const sel = [
      "select", "button", "input", "textarea",
      "label", "a", "[role='button']", "[role='combobox']"
    ].join(", ");
    return Boolean(target.closest?.(sel));
  }

  /** Réinitialise le positionnement inline vers l'ancrage CSS. */
  static resetToDefaultCorner(panel, storageKey = "floating_bar") {
    if (!panel?.style) return;
    PanelDragHelper.positions.delete(storageKey);
    PanelDragHelper.sizes.delete(storageKey);
    panel.style.left = "";
    panel.style.top = "";
    panel.style.right = "";
    panel.style.bottom = "";
    panel.style.transform = "";
    panel.style.margin = "";
    panel.style.width = "";
    panel.style.height = "";
    panel.style.maxWidth = "";
    panel.style.maxHeight = "";
  }
  /** Borne les coordonnées (left, top) pour garder la popin visible. */
  static clampPosition(left, top, width, height) {
    if (window.GmcPanelResizeMathHelper) {
      return window.GmcPanelResizeMathHelper.clampPosition(
        left, top, width, height
      );
    }
    const viewW = window.innerWidth || 1200;
    const viewH = window.innerHeight || 800;
    const maxL = Math.max(8, viewW - Math.max(260, width || 420) - 8);
    const maxT = Math.max(8, viewH - Math.max(120, height || 240) - 8);
    return {
      left: Math.min(maxL, Math.max(8, Math.round(left))),
      top: Math.min(maxT, Math.max(8, Math.round(top)))
    };
  }

  /** Détecte le bord ou coin survolé ('n','s','e','w','ne','nw','se','sw'). */
  static detectResizeEdge(rect, clientX, clientY) {
    if (window.GmcPanelResizeMathHelper) {
      return window.GmcPanelResizeMathHelper.detectResizeEdge(
        rect, clientX, clientY
      );
    }
    return "";
  }

  /** Retourne le curseur CSS associé à la direction de redimensionnement. */
  static getCursorForEdge(edge) {
    if (window.GmcPanelResizeMathHelper) {
      return window.GmcPanelResizeMathHelper.getCursorForEdge(edge);
    }
    return "";
  }

  /** Calcule le nouveau rectangle borné en gardant le bord opposé fixe. */
  static computeResizedRect(startRect, edge, dx, dy) {
    if (window.GmcPanelResizeMathHelper) {
      return window.GmcPanelResizeMathHelper.computeResizedRect(
        startRect, edge, dx, dy
      );
    }
    let { left, top, right, bottom } = startRect;
    if (edge.includes("w")) left = Math.min(right - 220, left + dx);
    else if (edge.includes("e")) right = Math.max(left + 220, right + dx);
    if (edge.includes("n")) top = Math.min(bottom - 120, top + dy);
    else if (edge.includes("s")) bottom = Math.max(top + 120, bottom + dy);
    return {
      left: Math.round(left),
      top: Math.round(top),
      width: Math.round(right - left),
      height: Math.round(bottom - top)
    };
  }

  /** Applique le positionnement absolu explicite (sans transform). */
  static applyExplicitFrame(panel, left, top, width = null, height = null) {
    panel.style.transform = "none";
    panel.style.margin = "0";
    panel.style.right = "auto";
    panel.style.bottom = "auto";
    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${Math.round(top)}px`;
    if (width !== null && height !== null) {
      panel.style.width = `${Math.round(width)}px`;
      panel.style.height = `${Math.round(height)}px`;
      panel.style.maxWidth = "none";
      panel.style.maxHeight = "none";
    }
  }
  /** Démarre le redimensionnement omnidirectionnel par bords ou coins. */
  static beginEdgeResize(panel, storageKey, edge, downEv) {
    if (typeof panel.getBoundingClientRect !== "function") return;
    downEv.preventDefault?.();
    downEv.stopPropagation?.();
    const r = panel.getBoundingClientRect();
    const startRect = {
      left: r.left,
      top: r.top,
      right: r.left + (r.width || 420),
      bottom: r.top + (r.height || 260)
    };
    const startX = downEv.clientX;
    const startY = downEv.clientY;
    PanelDragHelper.applyExplicitFrame(
      panel, startRect.left, startRect.top,
      startRect.right - startRect.left, startRect.bottom - startRect.top
    );
    /** Met à jour la taille et la position pendant le glissement. */
    const onMove = (ev) => {
      const next = PanelDragHelper.computeResizedRect(
        startRect, edge, ev.clientX - startX, ev.clientY - startY
      );
      PanelDragHelper.applyExplicitFrame(
        panel, next.left, next.top, next.width, next.height
      );
      PanelDragHelper.positions.set(storageKey, {
        left: next.left, top: next.top
      });
      PanelDragHelper.sizes.set(storageKey, {
        width: next.width, height: next.height
      });
    };
    /** Termine le redimensionnement au relâchement de la souris. */
    const onUp = () => {
      document.removeEventListener?.("mousemove", onMove);
      document.removeEventListener?.("mouseup", onUp);
    };
    document.addEventListener?.("mousemove", onMove);
    document.addEventListener?.("mouseup", onUp);
  }

  /** Démarre le déplacement fluide à la souris sans transform CSS. */
  static beginPanelDrag(panel, storageKey, downEv) {
    if (PanelDragHelper.isInteractiveTarget(downEv?.target)) return;
    if (typeof panel.getBoundingClientRect !== "function") return;
    downEv.preventDefault?.();
    downEv.stopPropagation?.();
    const rect = panel.getBoundingClientRect();
    const offsetX = downEv.clientX - rect.left;
    const offsetY = downEv.clientY - rect.top;
    PanelDragHelper.applyExplicitFrame(panel, rect.left, rect.top);
    /** Déplace la popin en la maintenant bornée dans la fenêtre. */
    const onMove = (ev) => {
      const cur = panel.getBoundingClientRect();
      const clamped = PanelDragHelper.clampPosition(
        ev.clientX - offsetX,
        ev.clientY - offsetY,
        cur.width || rect.width || 420,
        cur.height || rect.height || 260
      );
      PanelDragHelper.applyExplicitFrame(panel, clamped.left, clamped.top);
      PanelDragHelper.positions.set(storageKey, clamped);
    };
    /** Termine le déplacement au relâchement de la souris. */
    const onUp = () => {
      document.removeEventListener?.("mousemove", onMove);
      document.removeEventListener?.("mouseup", onUp);
    };
    document.addEventListener?.("mousemove", onMove);
    document.addEventListener?.("mouseup", onUp);
  }

  /** Installe la zone d'angle SE invisible et le repli au resize. */
  static attachCornerAndResize(panel, storageKey) {
    if (typeof window !== "undefined" && !panel._gmcResizeBound) {
      panel._gmcResizeBound = true;
      window.addEventListener?.("resize", () => {
        if (!panel.isConnected || !panel.style?.left) return;
        const r = panel.getBoundingClientRect?.();
        if (!r || r.width <= 0) return;
        const c = PanelDragHelper.clampPosition(r.left, r.top, r.width, r.height);
        PanelDragHelper.applyExplicitFrame(panel, c.left, c.top);
        PanelDragHelper.positions.set(storageKey, c);
      });
    }
    if (typeof document === "undefined" || panel.querySelector?.(".gmc-panel-resize-handle")) {
      return;
    }
    const corner = document.createElement("div");
    corner.className = "gmc-panel-resize-handle";
    corner.addEventListener("mousedown", (ev) => {
      if (ev.button === 0) PanelDragHelper.beginEdgeResize(panel, storageKey, "se", ev);
    });
    panel.appendChild?.(corner);
  }

  /** Restaure position/taille et câble déplacement/redimensionnement. */
  static attach(panel, handle, storageKey = "default") {
    if (!panel || !handle || typeof handle.addEventListener !== "function") {
      return;
    }
    handle.title = handle.title
      || "Cliquer-glisser pour déplacer cette fenêtre (ou Alt + glisser)";
    const savedSize = PanelDragHelper.sizes.get(storageKey);
    if (savedSize) {
      panel.style.width = `${savedSize.width}px`;
      panel.style.height = `${savedSize.height}px`;
      panel.style.maxWidth = "none";
      panel.style.maxHeight = "none";
    }
    const saved = PanelDragHelper.positions.get(storageKey);
    if (saved) {
      const rect = panel.getBoundingClientRect?.();
      const c = PanelDragHelper.clampPosition(
        saved.left, saved.top,
        savedSize?.width || rect?.width || 420,
        savedSize?.height || rect?.height || 260
      );
      PanelDragHelper.applyExplicitFrame(panel, c.left, c.top);
      PanelDragHelper.positions.set(storageKey, c);
    }
    PanelDragHelper.attachCornerAndResize(panel, storageKey);
    panel.addEventListener?.("mousemove", (ev) => {
      if (typeof panel.getBoundingClientRect !== "function" || !panel.style) {
        return;
      }
      const edge = PanelDragHelper.detectResizeEdge(
        panel.getBoundingClientRect(), ev.clientX, ev.clientY
      );
      panel.style.cursor = PanelDragHelper.getCursorForEdge(edge);
    });
    panel.addEventListener?.("mousedown", (ev) => {
      if (ev.button !== 0 || typeof panel.getBoundingClientRect !== "function") {
        return;
      }
      const edge = PanelDragHelper.detectResizeEdge(
        panel.getBoundingClientRect(), ev.clientX, ev.clientY
      );
      if (edge) {
        PanelDragHelper.beginEdgeResize(panel, storageKey, edge, ev);
        return;
      }
      if (ev.altKey) PanelDragHelper.beginPanelDrag(panel, storageKey, ev);
    });
    handle.addEventListener("mousedown", (ev) => {
      if (ev.button === 0) {
        PanelDragHelper.beginPanelDrag(panel, storageKey, ev);
      }
    });
  }
}
window.GmcPanelDragHelper = PanelDragHelper;

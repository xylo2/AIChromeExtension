// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Déplacement souris et redimensionnement omnidirectionnel (8 directions)
 * pour toutes les popins flottantes (.gmc-git-panel) avec mémorisation.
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

  /** Borne les coordonnées (left, top) pour garder la popin visible. */
  static clampPosition(left, top, width, height) {
    const hasWin = typeof window !== "undefined";
    const viewW = hasWin && Number(window.innerWidth) > 0
      ? window.innerWidth
      : 1200;
    const viewH = hasWin && Number(window.innerHeight) > 0
      ? window.innerHeight
      : 800;
    const safeW = Math.min(
      Math.max(260, Number(width) || 420),
      Math.max(260, viewW - 16)
    );
    const safeH = Math.min(
      Math.max(120, Number(height) || 240),
      Math.max(120, viewH - 16)
    );
    const maxLeft = Math.max(8, viewW - safeW - 8);
    const maxTop = Math.max(8, viewH - safeH - 8);
    return {
      left: Math.min(maxLeft, Math.max(8, Math.round(left))),
      top: Math.min(maxTop, Math.max(8, Math.round(top)))
    };
  }
  /** Détecte le bord ou coin survolé ('n','s','e','w','ne','nw','se','sw'). */
  static detectResizeEdge(rect, clientX, clientY) {
    if (!rect || rect.width <= 0 || rect.height <= 0) return "";
    const right = Number.isFinite(rect.right)
      ? rect.right
      : (rect.left + rect.width);
    const bottom = Number.isFinite(rect.bottom)
      ? rect.bottom
      : (rect.top + rect.height);
    const m = PanelDragHelper.EDGE_MARGIN_PX;
    const onLeft = clientX >= rect.left - 2 && clientX <= rect.left + m;
    const onRight = clientX <= right + 2 && clientX >= right - m;
    const onTop = clientY >= rect.top - 2 && clientY <= rect.top + m;
    const onBottom = clientY <= bottom + 2 && clientY >= bottom - m;
    const v = onTop ? "n" : (onBottom ? "s" : "");
    const h = onLeft ? "w" : (onRight ? "e" : "");
    return v + h;
  }

  /** Retourne le curseur CSS associé à la direction de redimensionnement. */
  static getCursorForEdge(edge) {
    if (edge === "n" || edge === "s") return "ns-resize";
    if (edge === "e" || edge === "w") return "ew-resize";
    if (edge === "nw" || edge === "se") return "nwse-resize";
    if (edge === "ne" || edge === "sw") return "nesw-resize";
    return "";
  }

  /** Calcule le nouveau rectangle borné en gardant le bord opposé fixe. */
  static computeResizedRect(startRect, edge, dx, dy) {
    const hasWin = typeof window !== "undefined";
    const viewW = hasWin && Number(window.innerWidth) > 0
      ? window.innerWidth
      : 1200;
    const viewH = hasWin && Number(window.innerHeight) > 0
      ? window.innerHeight
      : 800;
    const minW = Math.min(
      PanelDragHelper.MIN_WIDTH_PX,
      Math.max(220, viewW - 16)
    );
    const minH = Math.min(
      PanelDragHelper.MIN_HEIGHT_PX,
      Math.max(120, viewH - 16)
    );
    let { left, top, right, bottom } = startRect;
    if (edge.includes("w")) {
      left = Math.max(8, Math.min(right - minW, startRect.left + dx));
    } else if (edge.includes("e")) {
      right = Math.min(viewW - 8, Math.max(left + minW, startRect.right + dx));
    }
    if (edge.includes("n")) {
      top = Math.max(8, Math.min(bottom - minH, startRect.top + dy));
    } else if (edge.includes("s")) {
      bottom = Math.min(viewH - 8, Math.max(top + minH, startRect.bottom + dy));
    }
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
      panel,
      startRect.left,
      startRect.top,
      startRect.right - startRect.left,
      startRect.bottom - startRect.top
    );
    /** Met à jour la taille et la position pendant le glissement. */
    const onMove = (moveEv) => {
      const next = PanelDragHelper.computeResizedRect(
        startRect,
        edge,
        moveEv.clientX - startX,
        moveEv.clientY - startY
      );
      PanelDragHelper.applyExplicitFrame(
        panel,
        next.left,
        next.top,
        next.width,
        next.height
      );
      PanelDragHelper.positions.set(storageKey, {
        left: next.left,
        top: next.top
      });
      PanelDragHelper.sizes.set(storageKey, {
        width: next.width,
        height: next.height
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
    if (typeof panel.getBoundingClientRect !== "function") return;
    downEv.preventDefault?.();
    downEv.stopPropagation?.();
    const rect = panel.getBoundingClientRect();
    const offsetX = downEv.clientX - rect.left;
    const offsetY = downEv.clientY - rect.top;
    PanelDragHelper.applyExplicitFrame(panel, rect.left, rect.top);
    /** Déplace la popin en la maintenant bornée dans la fenêtre. */
    const onMove = (moveEv) => {
      const curRect = panel.getBoundingClientRect();
      const clamped = PanelDragHelper.clampPosition(
        moveEv.clientX - offsetX,
        moveEv.clientY - offsetY,
        curRect.width || rect.width || 420,
        curRect.height || rect.height || 260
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

  /** Installe la zone d'angle SE invisible pour redimensionnement coin. */
  static attachCornerZone(panel, storageKey) {
    const canCreate = panel
      && typeof document !== "undefined"
      && typeof document.createElement === "function";
    if (!canCreate || panel.querySelector?.(".gmc-panel-resize-handle")) {
      return;
    }
    const corner = document.createElement("div");
    corner.className = "gmc-panel-resize-handle";
    corner.addEventListener("mousedown", (ev) => {
      if (ev.button === 0) {
        PanelDragHelper.beginEdgeResize(panel, storageKey, "se", ev);
      }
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
      const rect = typeof panel.getBoundingClientRect === "function"
        ? panel.getBoundingClientRect()
        : null;
      const clamped = PanelDragHelper.clampPosition(
        saved.left,
        saved.top,
        savedSize?.width || rect?.width || 420,
        savedSize?.height || rect?.height || 260
      );
      PanelDragHelper.applyExplicitFrame(panel, clamped.left, clamped.top);
      PanelDragHelper.positions.set(storageKey, clamped);
    }
    if (typeof window !== "undefined" && !panel._gmcResizeBound) {
      panel._gmcResizeBound = true;
      window.addEventListener?.("resize", () => {
        if (!panel.isConnected || !panel.style.left) return;
        const r = panel.getBoundingClientRect?.();
        if (!r || r.width <= 0) return;
        const clamped = PanelDragHelper.clampPosition(
          r.left, r.top, r.width, r.height
        );
        PanelDragHelper.applyExplicitFrame(panel, clamped.left, clamped.top);
        PanelDragHelper.positions.set(storageKey, clamped);
      });
    }
    PanelDragHelper.attachCornerZone(panel, storageKey);
    panel.addEventListener?.("mousemove", (ev) => {
      if (typeof panel.getBoundingClientRect !== "function" || !panel.style) {
        return;
      }
      const edge = PanelDragHelper.detectResizeEdge(
        panel.getBoundingClientRect(),
        ev.clientX,
        ev.clientY
      );
      panel.style.cursor = PanelDragHelper.getCursorForEdge(edge);
    });
    panel.addEventListener?.("mousedown", (ev) => {
      if (ev.button !== 0 || typeof panel.getBoundingClientRect !== "function") {
        return;
      }
      const edge = PanelDragHelper.detectResizeEdge(
        panel.getBoundingClientRect(),
        ev.clientX,
        ev.clientY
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

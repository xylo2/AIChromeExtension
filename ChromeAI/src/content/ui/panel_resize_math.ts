// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Coordonnées bornées (left, top). */
export interface PanelPosition {
  left: number;
  top: number;
}

/** Rectangle géométrique complet d'une popin. */
export interface PanelRect {
  left: number;
  top: number;
  width: number;
  height: number;
  right?: number;
  bottom?: number;
}

/**
 * Calculs géométriques de bornage, bords et redimensionnement 8 directions.
 */
export class PanelResizeMathHelper {
  static readonly EDGE_MARGIN_PX = 8;
  static readonly MIN_WIDTH_PX = 300;
  static readonly MIN_HEIGHT_PX = 160;

  /** Retourne les dimensions courantes de la fenêtre navigateur. */
  static getViewportSize(): { w: number; h: number } {
    const hasWin = typeof window !== "undefined";
    const w = hasWin && Number(window.innerWidth) > 0
      ? window.innerWidth
      : 1200;
    const h = hasWin && Number(window.innerHeight) > 0
      ? window.innerHeight
      : 800;
    return { w, h };
  }

  /** Borne les coordonnées (left, top) pour garder la popin visible. */
  static clampPosition(
    left: number,
    top: number,
    width: number,
    height: number
  ): PanelPosition {
    const { w: viewW, h: viewH } = PanelResizeMathHelper.getViewportSize();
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
      top: Math.min(maxTop, Math.max(8, Math.round(top))),
    };
  }
  /** Détecte le bord ou coin survolé ('n','s','e','w','ne','nw','se','sw'). */
  static detectResizeEdge(
    rect: PanelRect | null | undefined,
    clientX: number,
    clientY: number
  ): string {
    if (!rect || rect.width <= 0 || rect.height <= 0) return "";
    const right = Number.isFinite(rect.right)
      ? Number(rect.right)
      : rect.left + rect.width;
    const bottom = Number.isFinite(rect.bottom)
      ? Number(rect.bottom)
      : rect.top + rect.height;
    const m = PanelResizeMathHelper.EDGE_MARGIN_PX;
    const onLeft = clientX >= rect.left - 2 && clientX <= rect.left + m;
    const onRight = clientX <= right + 2 && clientX >= right - m;
    const onTop = clientY >= rect.top - 2 && clientY <= rect.top + m;
    const onBottom = clientY <= bottom + 2 && clientY >= bottom - m;
    const v = onTop ? "n" : onBottom ? "s" : "";
    const h = onLeft ? "w" : onRight ? "e" : "";
    return v + h;
  }

  /** Retourne le curseur CSS associé à la direction de redimensionnement. */
  static getCursorForEdge(edge: string): string {
    if (edge === "n" || edge === "s") return "ns-resize";
    if (edge === "e" || edge === "w") return "ew-resize";
    if (edge === "nw" || edge === "se") return "nwse-resize";
    if (edge === "ne" || edge === "sw") return "nesw-resize";
    return "";
  }

  /** Calcule le nouveau rectangle borné en gardant le bord opposé fixe. */
  static computeResizedRect(
    startRect: Required<Pick<PanelRect, "left" | "top" | "right" | "bottom">>,
    edge: string,
    dx: number,
    dy: number
  ): PanelRect {
    const { w: viewW, h: viewH } = PanelResizeMathHelper.getViewportSize();
    const minW = Math.min(
      PanelResizeMathHelper.MIN_WIDTH_PX,
      Math.max(220, viewW - 16)
    );
    const minH = Math.min(
      PanelResizeMathHelper.MIN_HEIGHT_PX,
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
      height: Math.round(bottom - top),
    };
  }
}

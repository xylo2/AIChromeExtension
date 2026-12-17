// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { PanelPosition, PanelRect } from "./panel_resize_math";
import { PanelResizeMathHelper } from "./panel_resize_math";

/** Dimensions mémorisées d'une popin. */
export interface PanelSize {
  width: number;
  height: number;
}

/**
 * Déplacement souris et redimensionnement 8 directions des popins.
 */
export class PanelDragHelper {
  static positions = new Map<string, PanelPosition>();
  static sizes = new Map<string, PanelSize>();
  static readonly EDGE_MARGIN_PX = 8;
  static readonly MIN_WIDTH_PX = 300;
  static readonly MIN_HEIGHT_PX = 160;

  /** Formate le badge de projet actif pour les en-têtes de popins. */
  static formatProjectBadge(projectName = ""): string {
    const clean = String(projectName || "").trim();
    return clean ? ` [${clean}]` : " [.]";
  }

  /** Indique si la cible du clic est un contrôle interactif natif. */
  static isInteractiveTarget(target: EventTarget | null): boolean {
    const el = target as Element | null;
    if (!el) return false;
    const tag = String(el.tagName || "").toUpperCase();
    const interactive = [
      "SELECT", "OPTION", "BUTTON", "INPUT", "TEXTAREA", "LABEL", "A",
    ];
    if (interactive.includes(tag)) return true;
    const sel = [
      "select", "button", "input", "textarea",
      "label", "a", "[role='button']", "[role='combobox']",
    ].join(", ");
    return Boolean(el.closest?.(sel));
  }

  /** Réinitialise le positionnement inline vers l'ancrage CSS. */
  static resetToDefaultCorner(
    panel: HTMLElement | null,
    storageKey = "floating_bar"
  ): void {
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
  static clampPosition(
    left: number,
    top: number,
    width: number,
    height: number
  ): PanelPosition {
    return PanelResizeMathHelper.clampPosition(left, top, width, height);
  }

  /** Détecte le bord ou coin survolé ('n','s','e','w','ne','nw','se','sw'). */
  static detectResizeEdge(
    rect: PanelRect | null | undefined,
    clientX: number,
    clientY: number
  ): string {
    return PanelResizeMathHelper.detectResizeEdge(rect, clientX, clientY);
  }

  /** Retourne le curseur CSS associé à la direction de redimensionnement. */
  static getCursorForEdge(edge: string): string {
    return PanelResizeMathHelper.getCursorForEdge(edge);
  }

  /** Calcule le nouveau rectangle borné en gardant le bord opposé fixe. */
  static computeResizedRect(
    startRect: Required<Pick<PanelRect, "left" | "top" | "right" | "bottom">>,
    edge: string,
    dx: number,
    dy: number
  ): PanelRect {
    return PanelResizeMathHelper.computeResizedRect(startRect, edge, dx, dy);
  }

  /** Applique le positionnement absolu explicite (sans transform). */
  static applyExplicitFrame(
    panel: HTMLElement,
    left: number,
    top: number,
    width: number | null = null,
    height: number | null = null
  ): void {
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
  static beginEdgeResize(
    panel: HTMLElement,
    storageKey: string,
    edge: string,
    downEv: MouseEvent
  ): void {
    if (typeof panel.getBoundingClientRect !== "function") return;
    downEv.preventDefault?.();
    downEv.stopPropagation?.();
    const r = panel.getBoundingClientRect();
    const startRect = {
      left: r.left,
      top: r.top,
      right: r.left + (r.width || 420),
      bottom: r.top + (r.height || 260),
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
    const onMove = (ev: MouseEvent) => {
      const next = PanelDragHelper.computeResizedRect(
        startRect,
        edge,
        ev.clientX - startX,
        ev.clientY - startY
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
        top: next.top,
      });
      PanelDragHelper.sizes.set(storageKey, {
        width: next.width,
        height: next.height,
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
  static beginPanelDrag(
    panel: HTMLElement,
    storageKey: string,
    downEv: MouseEvent
  ): void {
    if (PanelDragHelper.isInteractiveTarget(downEv?.target)) return;
    if (typeof panel.getBoundingClientRect !== "function") return;
    downEv.preventDefault?.();
    downEv.stopPropagation?.();
    const rect = panel.getBoundingClientRect();
    const offsetX = downEv.clientX - rect.left;
    const offsetY = downEv.clientY - rect.top;
    PanelDragHelper.applyExplicitFrame(panel, rect.left, rect.top);
    /** Déplace la popin en la maintenant bornée dans la fenêtre. */
    const onMove = (ev: MouseEvent) => {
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
  static attachCornerAndResize(
    panel: HTMLElement & { _gmcResizeBound?: boolean },
    storageKey: string
  ): void {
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
    if (
      typeof document === "undefined"
      || panel.querySelector?.(".gmc-panel-resize-handle")
    ) {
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
  static attach(
    panel: HTMLElement | null,
    handle: HTMLElement | null,
    storageKey = "default"
  ): void {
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
        saved.left,
        saved.top,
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

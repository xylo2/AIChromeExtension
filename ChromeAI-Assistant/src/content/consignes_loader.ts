// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Descripteur d'une consigne chargée depuis prompts/*.md. */
export interface ConsigneEntry {
  id: string;
  label: string;
  content: string;
}

/** Charge dynamiquement les fichiers prompts/*.md via prompts/index.json. */
export class ConsignesMdLoader {
  private cache: ConsigneEntry[] | null = null;
  private menuEl: HTMLDivElement | null = null;

  /** Parse le titre (# Titre) et le corps d'un fichier Markdown. */
  parseMarkdown(filename: string, raw: string): ConsigneEntry {
    const lines = String(raw || "").replace(/\r\n?/g, "\n").split("\n");
    const stem = filename.replace(/\.md$/i, "");
    const first = lines[0]?.trim() || "";
    const hasTitle = first.startsWith("# ");
    const label = hasTitle ? first.slice(2).trim() : stem;
    const bodyLines = hasTitle ? lines.slice(1) : lines;
    return {
      id: stem,
      label,
      content: bodyLines.join("\n").trim(),
    };
  }

  /** Charge la liste depuis prompts/index.json puis chaque fichier .md. */
  async loadAll(): Promise<ConsigneEntry[]> {
    if (this.cache) {
      return this.cache;
    }
    const getUrl = chrome?.runtime?.getURL;
    if (typeof getUrl !== "function" || typeof fetch !== "function") {
      return [];
    }

    let files: string[] = [];
    try {
      const idxRes = await fetch(getUrl("prompts/index.json"), { cache: "no-store" });
      if (idxRes.ok) {
        const parsed = await idxRes.json();
        if (Array.isArray(parsed)) {
          files = parsed.map(String);
        }
      }
    } catch {}

    const loaded: ConsigneEntry[] = [];
    for (const file of files) {
      try {
        const res = await fetch(getUrl(`prompts/${file}`), { cache: "no-store" });
        if (res.ok) {
          loaded.push(this.parseMarkdown(file, await res.text()));
        }
      } catch {}
    }
    this.cache = loaded;
    return loaded;
  }
  /** Ferme le menu déroulant des consignes s'il est ouvert. */
  closeMenu(): void {
    this.menuEl?.remove();
    this.menuEl = null;
  }

  /** Positionne le menu flottant juste au-dessus du bouton d'ancrage. */
  private positionMenu(menu: HTMLDivElement, anchor: HTMLElement): void {
    const rect = anchor.getBoundingClientRect?.();
    if (!rect || !menu.style) {
      return;
    }
    const leftPx = Math.max(8, Math.round(rect.left || 16));
    const viewH = window.innerHeight || 800;
    const topRef = rect.top > 0 ? rect.top : Math.round(viewH * 0.75);
    const bottomPx = Math.max(48, Math.round(viewH - topRef + 6));
    const maxH = Math.max(120, Math.min(320, Math.round(topRef - 16)));
    menu.style.left = `${leftPx}px`;
    menu.style.bottom = `${bottomPx}px`;
    menu.style.maxHeight = `${maxH}px`;
    menu.style.overflowY = "auto";
  }

  /** Ouvre ou ferme le menu au-dessus du bouton Consignes et insère sans envoyer. */
  async toggleMenu(
    anchor: HTMLElement,
    insertFn: (text: string, autoSubmit: boolean) => boolean
  ): Promise<void> {
    if (this.menuEl) {
      this.closeMenu();
      return;
    }
    const items = await this.loadAll();
    if (items.length === 0) {
      return;
    }

    const menu = document.createElement("div");
    menu.className = "gmc-consignes-menu";
    for (const item of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gmc-consignes-item";
      btn.textContent = item.label;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.closeMenu();
        insertFn(item.content, false);
      });
      menu.appendChild(btn);
    }

    this.positionMenu(menu, anchor);
    document.body.appendChild(menu);
    this.menuEl = menu;
  }
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Registre isolé par onglet (`tabId -> activeProject`) persisté
 * dans `chrome.storage.session` avec repli en mémoire.
 */
export class TabProjectStore {
  static readonly STORAGE_KEY = "gmcTabProjects";
  private memoryMap: Record<string, string> = {};

  /** Lit la carte complète `tabId -> project` depuis la session. */
  async getAll(): Promise<Record<string, string>> {
    const sess = typeof chrome !== "undefined" ? chrome.storage?.session : undefined;
    if (!sess?.get) return { ...this.memoryMap };
    try {
      const raw = await sess.get([TabProjectStore.STORAGE_KEY]);
      const stored = raw?.[TabProjectStore.STORAGE_KEY];
      if (stored && typeof stored === "object") {
        this.memoryMap = { ...(stored as Record<string, string>) };
      }
    } catch {}
    return { ...this.memoryMap };
  }

  /** Écrit la carte complète dans `chrome.storage.session`. */
  private async saveAll(nextMap: Record<string, string>): Promise<void> {
    this.memoryMap = { ...nextMap };
    const sess = typeof chrome !== "undefined" ? chrome.storage?.session : undefined;
    if (!sess?.set) return;
    try {
      await sess.set({ [TabProjectStore.STORAGE_KEY]: nextMap });
    } catch {}
  }

  /** Retourne le projet associé à un onglet, ou `null` si non défini. */
  async getTabProject(tabId?: number | null): Promise<string | null> {
    if (typeof tabId !== "number" || tabId < 0) return null;
    const all = await this.getAll();
    const key = String(tabId);
    return Object.prototype.hasOwnProperty.call(all, key) ? all[key] : null;
  }

  /** Associe un sous-projet actif à un `tabId` donné. */
  async setTabProject(tabId: number | null | undefined, project: string): Promise<void> {
    if (typeof tabId !== "number" || tabId < 0) return;
    const all = await this.getAll();
    all[String(tabId)] = String(project || "").trim();
    await this.saveAll(all);
  }

  /** Supprime l'entrée d'un onglet fermé. */
  async removeTab(tabId: number): Promise<void> {
    if (typeof tabId !== "number" || tabId < 0) return;
    const all = await this.getAll();
    const key = String(tabId);
    if (!Object.prototype.hasOwnProperty.call(all, key)) return;
    delete all[key];
    await this.saveAll(all);
  }
}

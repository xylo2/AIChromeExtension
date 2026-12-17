// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Réinjection contrôlée du bundle dist/content.js sur les onglets IA ouverts
 * dont le runtimeId diffère de l'instance active.
 */
export class TabReinjector {
  /** Retourne la liste des bundles content scripts déclarés. */
  static getContentScriptsList(): string[] {
    if (typeof chrome !== "undefined" && chrome.runtime?.getManifest) {
      const jsList = chrome.runtime.getManifest()?.content_scripts?.[0]?.js;
      if (Array.isArray(jsList) && jsList.length > 0) return jsList;
    }
    return ["dist/content.js"];
  }

  /** Nettoie toute instance précédente et réinjecte le bundle isolé. */
  static async injectTabIfNeeded(tabId: number, scripts: string[]): Promise<void> {
    const runtimeId = typeof chrome !== "undefined" ? String(chrome.runtime?.id || "") : "";
    const probe = await chrome.scripting.executeScript({
      target: { tabId },
      world: "ISOLATED",
      args: [runtimeId],
      func: (expectedId: string) => {
        const win = window as unknown as Record<string, unknown>;
        if (win.__gmcInitialized === true && Boolean(expectedId) && win.__gmcRuntimeId === expectedId) {
          return "skip";
        }
        if (typeof win.__gmcStopPreviousInstance === "function") {
          try {
            (win.__gmcStopPreviousInstance as () => void)();
          } catch {}
        }
        win.__gmcInitialized = false;
        win.__gmcRuntimeId = null;
        const staleSel = [
          ".gmc-floating-bar", ".gmc-composer-quick-group",
          ".gmc-budget-pill", ".gmc-file-req-bar",
          ".gmc-prompt-queue-pill", ".gmc-git-panel",
        ].join(", ");
        document.querySelectorAll(staleSel).forEach((n) => n.remove());
        return "inject";
      },
    });
    if (probe?.[0]?.result === "skip") return;
    await chrome.scripting.insertCSS({ target: { tabId }, files: ["styles.css"] });
    await chrome.scripting.executeScript({ target: { tabId }, world: "ISOLATED", files: scripts });
  }

  /** Réinjecte le bundle sur tous les onglets IA supportés. */
  static async reinjectAll(): Promise<void> {
    if (!chrome.scripting) return;
    const proto = "*:/" + "/";
    const gRoot = ["google", "com"].join(".");
    const gFr = ["google", "fr"].join(".");
    const dsRoot = ["deepseek", "com"].join(".");
    const urls = [`${proto}*.${gRoot}/*`, `${proto}*.${gFr}/*`, `${proto}${dsRoot}/*`, `${proto}*.${dsRoot}/*`];
    const scripts = TabReinjector.getContentScriptsList();
    try {
      let tabs = await chrome.tabs.query({ url: urls });
      if (!Array.isArray(tabs) || tabs.length === 0) {
        const allTabs = await chrome.tabs.query({});
        tabs = (allTabs || []).filter((t) => {
          const u = String(t?.url || "");
          return u.includes("google.") || u.includes(dsRoot);
        });
      }
      for (const tab of tabs) {
        if (!tab.id) continue;
        try {
          await TabReinjector.injectTabIfNeeded(tab.id, scripts);
        } catch {}
      }
    } catch {}
  }
}

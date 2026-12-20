// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const TARGET_PATTERNS = [
  "*://*.google." + "com/*",
  "*://*.google." + "fr/*",
  "*://deepseek." + "com/*",
  "*://*.deepseek." + "com/*",
];

/** Enregistre dynamiquement les content scripts sur Google et DeepSeek. */
async function registerDynamicScripts() {
  if (!chrome.scripting?.registerContentScripts) {
    return;
  }
  try {
    await chrome.scripting.unregisterContentScripts({ ids: ["gmc-assistant"] }).catch(() => {});
    await chrome.scripting.registerContentScripts([
      {
        id: "gmc-assistant",
        matches: TARGET_PATTERNS,
        js: ["dist/content.js"],
        css: ["styles.css"],
        runAt: "document_idle",
        allFrames: false,
      },
    ]);
  } catch {}
}

/** Réinjecte le script et le CSS dans les onglets IA déjà ouverts. */
async function injectIntoExistingTabs() {
  if (!chrome.tabs?.query || !chrome.scripting) {
    return;
  }
  const tabs = await chrome.tabs.query({ url: TARGET_PATTERNS });
  for (const tab of tabs) {
    if (!tab.id) continue;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          window.__gmcAssistantInit = false;
          document
            .querySelectorAll(
              ".gmc-assistant-card, .gmc-composer-quick-group, .gmc-consignes-menu, .gmc-assistant-trailing"
            )
            .forEach((el) => el.remove());
          document
            .querySelectorAll(".gmc-assistant-collapsed, .gmc-assistant-hidden")
            .forEach((el) =>
              el.classList.remove("gmc-assistant-collapsed", "gmc-assistant-hidden")
            );
        },
      });
      await chrome.scripting.insertCSS({
        target: { tabId: tab.id },
        files: ["styles.css"],
      });
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["dist/content.js"],
      });
    } catch {}
  }
}

/** Initialise l'état par défaut, enregistre les scripts et active sur les onglets ouverts. */
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage?.local?.get(["gmcAssistantEnabled"], (res) => {
    if (res?.gmcAssistantEnabled === undefined) {
      chrome.storage?.local?.set({ gmcAssistantEnabled: true });
    }
  });
  void registerDynamicScripts();
  void injectIntoExistingTabs();
});

chrome.runtime.onStartup?.addListener(() => {
  void registerDynamicScripts();
  void injectIntoExistingTabs();
});

// Déclenche aussi à chaque réactivation (toggle OFF -> ON) ou réveil du service worker.
void injectIntoExistingTabs();

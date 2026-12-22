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

/** Nettoie les éléments injectés dans la page lors d'une désactivation. */
function cleanupPageAssistantDom() {
  window.__gmcAssistantInit = false;
  document
    .querySelectorAll(
      ".gmc-assistant-card, .gmc-composer-quick-group, .gmc-consignes-menu, " +
        ".gmc-assistant-trailing, .gmc-budget-pill, .gmc-prompt-queue-pill"
    )
    .forEach((el) => el.remove());
  document
    .querySelectorAll(".gmc-assistant-collapsed, .gmc-assistant-hidden")
    .forEach((el) => el.classList.remove("gmc-assistant-collapsed", "gmc-assistant-hi" +
      "dden"));
}
/** Réinjecte le script uniquement si activé, ou nettoie les onglets ouverts. */
async function syncExistingTabs() {
  if (!chrome.tabs?.query || !chrome.scripting) {
    return;
  }
  let enabled = true;
  if (chrome.storage?.local?.get) {
    const res = await new Promise((resolve) => {
      chrome.storage.local.get(["gmcAssistantEnabled"], resolve);
    });
    enabled = res?.gmcAssistantEnabled !== false;
  }
  const tabs = await chrome.tabs.query({ url: TARGET_PATTERNS });
  for (const tab of tabs) {
    if (!tab.id) continue;
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: cleanupPageAssistantDom,
      });
      if (!enabled) continue;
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

/** Initialise l'état par défaut, enregistre les scripts et synchronise les onglets. */
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage?.local?.get(["gmcAssistantEnabled"], (res) => {
    if (res?.gmcAssistantEnabled === undefined) {
      chrome.storage?.local?.set({ gmcAssistantEnabled: true });
    }
    void registerDynamicScripts();
    void syncExistingTabs();
  });
});

chrome.runtime.onStartup?.addListener(() => {
  void registerDynamicScripts();
  void syncExistingTabs();
});

void syncExistingTabs();

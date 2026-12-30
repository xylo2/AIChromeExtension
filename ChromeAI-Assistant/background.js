// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const TARGET_PATTERNS = [
  "*://*.google." + "com/*",
  "*://*.google." + "fr/*",
  "*://deepseek." + "com/*",
  "*://*.deepseek." + "com/*",
];

/** Retourne l'URL Google AI Mode cible si l'URL est un /webhp bloqué. */
function resolveWebhpRedirectUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const isGoogle = host.endsWith(".google." + "com")
      || host.endsWith(".google." + "fr")
      || host === "google." + "com"
      || host === "google." + "fr";
    if (!isGoogle || parsed.pathname !== "/webhp") return null;
    const target = new URL("https://" + parsed.hostname + "/search");
    target.searchParams.set("udm", "50");
    const hl = parsed.searchParams.get("hl");
    if (hl) target.searchParams.set("hl", hl);
    return target.toString();
  } catch {
    return null;
  }
}

/** Enregistre dynamiquement les content scripts sur Google et DeepSeek. */
async function registerDynamicScripts() {
  if (typeof chrome === "undefined" || !chrome.scripting?.registerContentScripts) {
    return;
  }
  try {
    await chrome.scripting
      .unregisterContentScripts({ ids: ["gmc-assistant"] })
      .catch(() => {});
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
  const sel = ".gmc-assistant-card, .gmc-composer-quick-group, "
    + ".gmc-consignes-menu, .gmc-assistant-trailing, "
    + ".gmc-budget-pill, .gmc-prompt-queue-pill";
  document.querySelectorAll(sel).forEach((el) => el.remove());
  const clsSel = ".gmc-assistant-collapsed, .gmc-assistant-hidden";
  document.querySelectorAll(clsSel).forEach((el) => {
    el.classList.remove("gmc-assistant-collapsed", "gmc-assistant-hidden");
  });
}
/** Réinjecte le script uniquement si activé, ou nettoie les onglets ouverts. */
async function syncExistingTabs() {
  if (typeof chrome === "undefined" || !chrome.tabs?.query || !chrome.scripting) {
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

/** Gère la redirection automatique d'un onglet /webhp vers Google AI Mode. */
function handleTabUpdated(tabId, changeInfo, tab) {
  const candidateUrl = changeInfo?.url || tab?.url || "";
  const redirectUrl = resolveWebhpRedirectUrl(candidateUrl);
  if (!redirectUrl || typeof chrome === "undefined" || !chrome.tabs?.update) return;
  chrome.storage?.local?.get(["gmcAssistantEnabled"], (res) => {
    if (res?.gmcAssistantEnabled !== false) {
      chrome.tabs.update(tabId, { url: redirectUrl });
    }
  });
}

if (typeof chrome !== "undefined" && chrome.runtime) {
  chrome.tabs?.onUpdated?.addListener(handleTabUpdated);
  chrome.runtime.onInstalled?.addListener(() => {
    chrome.storage?.local?.get(["gmcAssistantEnabled"], (res) => {
      if (res?.gmcAssistantEnabled === undefined) {
        chrome.storage?.local.set({ gmcAssistantEnabled: true });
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
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    resolveWebhpRedirectUrl,
    registerDynamicScripts,
    cleanupPageAssistantDom,
    syncExistingTabs,
    handleTabUpdated,
  };
}

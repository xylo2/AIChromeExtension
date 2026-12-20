// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Maintient l'identifiant d'extension accessible pour la fenêtre d'options. */
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage?.local?.get(["gmcAssistantEnabled"], (res) => {
    if (res?.gmcAssistantEnabled === undefined) {
      chrome.storage?.local?.set({ gmcAssistantEnabled: true });
    }
  });
});

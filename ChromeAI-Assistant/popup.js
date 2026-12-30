// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Construit l'URL cible de Google AI Mode. */
function getGoogleAiModeUrl() {
  const host = ["www", "google", "com"].join(".");
  return "https://" + host + "/search?udm=50";
}

/** Initialise les boutons de la popup ChromeAI-Assistant. */
function initAssistantPopup() {
  if (typeof document === "undefined") return;
  const toggleBtn = document.getElementById("toggleBtn");
  const openAiBtn = document.getElementById("openAiBtn");
  if (openAiBtn) {
    openAiBtn.addEventListener("click", () => {
      chrome?.tabs?.create?.({ url: getGoogleAiModeUrl() });
    });
  }
  if (!toggleBtn || !chrome?.storage?.local) return;
  chrome.storage.local.get(["gmcAssistantEnabled"], (res) => {
    let isEnabled = res?.gmcAssistantEnabled !== false;
    /** Met à jour le libellé du bouton selon l'état actif. */
    const syncLabel = () => {
      toggleBtn.textContent = isEnabled
        ? "Extension activée"
        : "Extension désactivée";
    };
    syncLabel();
    toggleBtn.addEventListener("click", () => {
      isEnabled = !isEnabled;
      chrome.storage.local.set({ gmcAssistantEnabled: isEnabled }, syncLabel);
    });
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getGoogleAiModeUrl, initAssistantPopup };
} else {
  initAssistantPopup();
}

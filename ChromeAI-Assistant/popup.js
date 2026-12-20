// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Initialise le bouton d'activation/désactivation de ChromeAI-Assistant. */
function initAssistantPopup() {
  const btn = document.getElementById("toggleBtn");
  if (!btn || !chrome?.storage?.local) return;
  chrome.storage.local.get(["gmcAssistantEnabled"], (res) => {
    let isEnabled = res?.gmcAssistantEnabled !== false;
    /** Met à jour le libellé du bouton selon l'état actif. */
    const syncLabel = () => {
      btn.textContent = isEnabled ? "Extension activée" : "Extension désactivée";
    };
    syncLabel();
    btn.addEventListener("click", () => {
      isEnabled = !isEnabled;
      chrome.storage.local.set({ gmcAssistantEnabled: isEnabled }, syncLabel);
    });
  });
}

initAssistantPopup();

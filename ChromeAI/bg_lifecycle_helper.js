// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Gestion événementielle du service worker sans polling permanent. */
class BgLifecycleHelper {
  /** Démarre les écouteurs de messages et le cycle de vie sans minuterie. */
  static start(service) {
    /** Réinitialise l'état au démarrage sans lancer de polling en boucle. */
    const boot = (reinject = false) => {
      service.resetColdStartState();
      chrome.alarms?.clear?.(service.ALARM_NAME);
      if (reinject) {
        service.nativeHelper?.reinjectContentScripts();
      }
    };
    if (service.pollTimer) {
      clearInterval(service.pollTimer);
      service.pollTimer = null;
    }
    chrome.alarms?.clear?.(service.ALARM_NAME);
    chrome.runtime.onConnect?.addListener((port) => {
      if (port?.name === "gmc-keepalive") {
        port.onDisconnect?.addListener?.(() => void chrome.runtime?.lastError);
      }
    });
    chrome.runtime.onInstalled.addListener(() => boot(true));
    chrome.runtime.onStartup.addListener(() => boot(false));
    chrome.runtime.onMessage.addListener(
      (msg, _sender, sendResponse) => service.handleMessage(msg, sendResponse)
    );
  }
}

globalThis.GmcBgLifecycleHelper = BgLifecycleHelper;

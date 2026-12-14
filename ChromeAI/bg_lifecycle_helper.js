// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Gestion du cycle de vie, alarmes et écouteurs du service worker. */
class BgLifecycleHelper {
  /** Démarre les boucles de scrutin et écouteurs du service worker. */
  static start(service) {
    /** Force une vérification immédiate du statut watcher. */
    const refresh = () => service.checkStatus(true);
    /** Réinitialise l'état au démarrage puis interroge /status. */
    const boot = (reinject = false) => {
      service.resetColdStartState().then(refresh);
      chrome.alarms.create(service.ALARM_NAME, { periodInMinutes: 0.5 });
      if (reinject) {
        service.nativeHelper?.reinjectContentScripts();
      }
    };
    if (service.pollTimer) {
      clearInterval(service.pollTimer);
    }
    service.pollTimer = setInterval(
      () => service.checkStatus(), service.FAST_POLL_INTERVAL_MS
    );
    chrome.alarms.create(service.ALARM_NAME, { periodInMinutes: 0.5 });
    refresh();
    chrome.runtime.onConnect?.addListener((port) => {
      if (port?.name === "gmc-keepalive") {
        port.onDisconnect?.addListener?.(() => void chrome.runtime?.lastError);
      }
    });
    chrome.runtime.onInstalled.addListener(() => boot(true));
    chrome.runtime.onStartup.addListener(() => boot(false));
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === service.ALARM_NAME) refresh();
    });
    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onUpdated?.addListener((_id, info) => {
      if (info.status === "complete") refresh();
    });
    chrome.windows.onFocusChanged.addListener((wid) => {
      if (wid !== chrome.windows.WINDOW_ID_NONE) refresh();
    });
    chrome.runtime.onMessage.addListener(
      (msg, _sender, sendResponse) => service.handleMessage(msg, sendResponse)
    );
  }
}

globalThis.GmcBgLifecycleHelper = BgLifecycleHelper;

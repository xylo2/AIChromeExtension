// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Service Worker Manifest V3 pilotant watch_clipboard, le routage HTTP
 * et la réinjection contrôlée des onglets.
 */
if (typeof importScripts === "function") {
  importScripts("bg_tab_reinjector.js", "bg_native_helper.js", "bg_status_helper.js", "bg_routes.js");
}

class WatcherBackgroundService {
  /** Initialise les URLs locales, les délais de scrutin et les assistants. */
  constructor() {
    this.HOST_LOOPBACK = ["127", "0", "0", "1"].join(".");
    this.BASE_URL = "http://" + this.HOST_LOOPBACK + ":18765";
    this.ALARM_NAME = "pollWatchClipboardStatus";
    this.NATIVE_HOST_NAME = "com.watch_clipboard.host";
    this.FAST_POLL_INTERVAL_MS = 2500;
    this.MAX_CONSECUTIVE_STATUS_FAILURES = 6;
    this.DEFAULT_ROOT_DIR = "C:\\git";
    this.DEFAULT_TEST_RUNNER = "tools/run_tests_clip.py";
    this.nativeHelper = globalThis.GmcBgNativeHelper
      ? new globalThis.GmcBgNativeHelper(this.NATIVE_HOST_NAME, this.DEFAULT_ROOT_DIR)
      : null;
    this.router = globalThis.GmcBgMessageRouter
      ? new globalThis.GmcBgMessageRouter(this)
      : null;
    this.lastKnownSignature = "";
    this.isChecking = false;
    this.isStopping = false;
    this.consecutiveStatusFailures = 0;
    this.lastOnlineState = null;
  }

  /** Déduit la racine du workspace parent à partir du chemin cible actif. */
  extractWorkspaceRoot(fullPath, runnerPath = "") {
    if (globalThis.GmcBgStatusHelper) {
      return globalThis.GmcBgStatusHelper.extractWorkspaceRoot(fullPath, runnerPath);
    }
    return fullPath ? String(fullPath).replace(/[\\/]+$/, "") : null;
  }

  /** Lit le jeton d'authentification HTTP stocké localement par l'extension. */
  async getApiToken() {
    return (await chrome.storage.local.get("watcherApiToken")).watcherApiToken || "";
  }

  /** Lit le sous-dossier projet sélectionné dans l'interface web. */
  async getActiveProject(explicitProject = null) {
    if (typeof explicitProject === "string") return explicitProject.trim();
    const stored = await chrome.storage.local.get("activeWorkspaceProject");
    return (stored.activeWorkspaceProject || "").trim();
  }
  /** Ajoute le paramètre ?project=... à une URL HTTP locale si un projet est actif. */
  appendProjectQuery(endpoint, project) {
    const clean = (project || "").trim();
    if (!clean) return endpoint;
    const sep = endpoint.includes("?") ? "&" : "?";
    return endpoint + sep + "project=" + encodeURIComponent(clean);
  }

  /** Diffuse le nouvel état du watcher uniquement aux onglets IA supportés. */
  async broadcastStateToTabs(state) {
    try {
      const dsApex = ["*://deepseek", "com/*"].join(".");
      const dsSub = ["*://*", "deepseek", "com/*"].join(".");
      const urls = [...["com/*", "fr/*"].map((tld) => `*://*.google.${tld}`), dsApex, dsSub];
      for (const tab of await chrome.tabs.query({ url: urls })) {
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, { type: "WATCHER_STATE_CHANGED", state }).catch(() => {});
        }
      }
    } catch (_err) {
      // Ignorer les erreurs d'onglets inactifs
    }
  }

  /** Délègue l'appel HTTP avec resynchronisation du jeton au routeur dédié. */
  async fetchWithTokenFallback(url, options, apiToken) {
    if (this.router) return this.router.fetchWithTokenFallback(url, options, apiToken);
    const headers = {
      ...(options.headers || {}),
      ...(apiToken ? { "X-Watcher-Token": apiToken } : {})
    };
    return fetch(url, { ...options, headers });
  }

  /** Met à jour le texte (ON/OFF) et la couleur du badge de l'icône d'extension. */
  updateBadge(isRunning) {
    chrome.action?.setBadgeText?.({ text: isRunning ? "ON" : "OFF" });
    chrome.action?.setBadgeBackgroundColor?.({ color: isRunning ? "#16a34a" : "#dc2626" });
  }

  /** Réinitialise immédiatement l'état persistant à OFF au démarrage du navigateur. */
  async resetColdStartState() {
    const coldState = { running: false, targetDir: null, activeProject: "", pid: null, checkedAt: "" };
    this.lastKnownSignature = "";
    this.consecutiveStatusFailures = this.MAX_CONSECUTIVE_STATUS_FAILURES;
    this.lastOnlineState = null;
    this.nativeHelper?.closeLifecyclePort?.();
    this.updateBadge(false);
    await chrome.storage?.local?.set?.({ watchClipboardState: coldState });
    await this.broadcastStateToTabs(coldState);
  }

  /** Applique les données reçues depuis /status à l'objet d'état local. */
  async applyRemoteStatusData(state, data, activeProject) {
    if (globalThis.GmcBgStatusHelper) {
      await globalThis.GmcBgStatusHelper.applyRemoteStatusData(state, data, activeProject);
      return;
    }
    state.running = true;
    state.targetDir = data.target_dir || "";
    state.activeProject = data.active_project ?? activeProject;
    state.pid = data.pid || null;
  }
  /** Applique la tolérance de 6 échecs /status consécutifs avant bascule OFF. */
  resolveGracefulStatus(state, activeProject) {
    if (state.running) {
      this.consecutiveStatusFailures = 0;
      this.lastOnlineState = { ...state };
      return state;
    }
    if (this.lastOnlineState && this.consecutiveStatusFailures + 1 < this.MAX_CONSECUTIVE_STATUS_FAILURES) {
      this.consecutiveStatusFailures += 1;
      return { ...this.lastOnlineState, activeProject, checkedAt: state.checkedAt };
    }
    this.consecutiveStatusFailures = this.MAX_CONSECUTIVE_STATUS_FAILURES;
    this.lastOnlineState = null;
    return state;
  }

  /** Interroge /status sur le serveur local, persiste l'état et notifie les onglets. */
  async checkStatus(forceBroadcast = false, explicitProject = null) {
    if (this.isChecking && explicitProject === null) {
      return (await chrome.storage.local.get("watchClipboardState")).watchClipboardState || { running: false };
    }
    this.isChecking = true;
    const prefs = await chrome.storage.local.get(["savedTestRunner", "watcherApiToken", "activeWorkspaceProject"]);
    const customRunner = (prefs.savedTestRunner || "").trim();
    const activeProject = typeof explicitProject === "string"
      ? explicitProject.trim()
      : (prefs.activeWorkspaceProject || "").trim();
    let state = globalThis.GmcBgStatusHelper
      ? globalThis.GmcBgStatusHelper.createDefaultState(activeProject, customRunner, this.DEFAULT_TEST_RUNNER)
      : { running: false, targetDir: null, activeProject, checkedAt: new Date().toLocaleTimeString() };
    try {
      const params = [
        customRunner && "test_runner=" + encodeURIComponent(customRunner),
        activeProject && "project=" + encodeURIComponent(activeProject)
      ].filter(Boolean);
      const q = params.length > 0 ? "?" + params.join("&") : "";
      const res = await this.fetchWithTokenFallback(
        this.BASE_URL + "/status" + q,
        { signal: AbortSignal.timeout(10000), cache: "no-store" },
        prefs.watcherApiToken || ""
      );
      if (res.ok) {
        const data = await res.json();
        if (data?.status === "running") await this.applyRemoteStatusData(state, data, activeProject);
      }
    } catch (_err) {
      state.running = false;
    } finally {
      this.isChecking = false;
    }
    state = this.resolveGracefulStatus(state, activeProject);
    if (state.running && !this.isStopping) this.nativeHelper?.ensureLifecyclePort?.();
    else this.nativeHelper?.closeLifecyclePort?.();
    const sig = globalThis.GmcBgStatusHelper ? globalThis.GmcBgStatusHelper.computeSignature(state) : String(state.running);
    if (explicitProject === null) {
      await chrome.storage.local.set({ watchClipboardState: state });
      this.updateBadge(state.running);
      if (forceBroadcast || this.lastKnownSignature !== sig) {
        this.lastKnownSignature = sig;
        await this.broadcastStateToTabs(state);
      }
    }
    return state;
  }
  /** Attend que le watcher atteigne l'état attendu (ON ou OFF). */
  async waitForExpectedState(expectedRunning, maxWaitMs = 8500) {
    const deadline = Date.now() + maxWaitMs;
    let state = await this.checkStatus(true);
    while (state.running !== expectedRunning && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 250));
      state = await this.checkStatus(true);
    }
    return state;
  }

  /** Démarre watch_clipboard via Native Messaging sur la racine du workspace. */
  startWatcher(targetDir, extraArgs, browserCloseTimeoutSec = null) {
    if (!this.nativeHelper) return Promise.resolve({ ok: false, error: "Assistant natif indisponible." });
    if (typeof this.nativeHelper.startWatcherFlow === "function") {
      return this.nativeHelper.startWatcherFlow(this, targetDir, extraArgs, browserCloseTimeoutSec);
    }
    return new Promise((resolve) => {
      this.nativeHelper.sendStartNativeMessage(String(targetDir || "."), extraArgs, "", resolve, browserCloseTimeoutSec);
    });
  }

  /** Arrête le serveur local watch_clipboard via POST /shutdown. */
  async stopWatcher() {
    if (this.nativeHelper?.stopWatcherFlow) return this.nativeHelper.stopWatcherFlow(this);
    await chrome.storage.local.remove("watcherApiToken");
    return this.waitForExpectedState(false, 2500);
  }

  /** Délègue le routage des messages au routeur dédié. */
  handleMessage(message, sendResponse) {
    return this.router ? this.router.handleMessage(message, sendResponse) : false;
  }

  /** Démarre les boucles de scrutin et écouteurs d'événements du Service Worker. */
  start() {
    const refresh = () => this.checkStatus(true);
    const boot = (reinject = false) => {
      this.resetColdStartState().then(refresh);
      chrome.alarms.create(this.ALARM_NAME, { periodInMinutes: 0.5 });
      if (reinject) this.nativeHelper?.reinjectContentScripts();
    };
    setInterval(() => this.checkStatus(), this.FAST_POLL_INTERVAL_MS);
    chrome.alarms.create(this.ALARM_NAME, { periodInMinutes: 0.5 });
    refresh();
    chrome.runtime.onConnect?.addListener((port) => {
      if (port?.name === "gmc-keepalive") {
        port.onDisconnect?.addListener?.(() => { void chrome.runtime?.lastError; });
      }
    });
    chrome.runtime.onInstalled.addListener(() => boot(true));
    chrome.runtime.onStartup.addListener(() => boot(false));
    chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === this.ALARM_NAME) refresh(); });
    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onUpdated?.addListener((_tabId, info) => { if (info.status === "complete") refresh(); });
    chrome.windows.onFocusChanged.addListener((wid) => { if (wid !== chrome.windows.WINDOW_ID_NONE) refresh(); });
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => this.handleMessage(msg, sendResponse));
  }
}
globalThis.GmcBackgroundService = WatcherBackgroundService;
if (typeof chrome !== "undefined" && chrome.runtime?.id) {
  new WatcherBackgroundService().start();
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Service Worker Manifest V3 pilotant watch_clipboard. */
if (typeof importScripts === "function") {
  importScripts(
    "bg_tab_reinjector.js", "bg_native_helper.js",
    "bg_status_helper.js", "bg_routes.js"
  );
}

class WatcherBackgroundService {
  /** Initialise les URLs locales, délais et assistants. */
  constructor() {
    this.HOST_LOOPBACK = ["127", "0", "0", "1"].join(".");
    this.BASE_URL = "http://" + this.HOST_LOOPBACK + ":18765";
    this.ALARM_NAME = "pollWatchClipboardStatus";
    this.NATIVE_HOST_NAME = "com.watch_clipboard.host";
    this.FAST_POLL_INTERVAL_MS = 2500;
    this.MAX_CONSECUTIVE_STATUS_FAILURES = 6;
    this.DEFAULT_ROOT_DIR = "C:\\git";
    this.DEFAULT_TEST_RUNNER = "tools/run_tests_clip.py";
    const Native = globalThis.GmcBgNativeHelper;
    this.nativeHelper = Native
      ? new Native(this.NATIVE_HOST_NAME, this.DEFAULT_ROOT_DIR) : null;
    const Router = globalThis.GmcBgMessageRouter;
    this.router = Router ? new Router(this) : null;
    this.lastKnownSignature = "";
    this.isChecking = false;
    this.isStopping = false;
    this.consecutiveStatusFailures = 0;
    this.lastOnlineState = null;
  }

  /** Déduit la racine du workspace depuis le chemin actif. */
  extractWorkspaceRoot(fullPath, runnerPath = "") {
    const helper = globalThis.GmcBgStatusHelper;
    if (helper) return helper.extractWorkspaceRoot(fullPath, runnerPath);
    return fullPath ? String(fullPath).replace(/[\\/]+$/, "") : null;
  }

  /** Lit le jeton d'authentification HTTP stocké localement. */
  async getApiToken() {
    const saved = await chrome.storage.local.get("watcherApiToken");
    return saved.watcherApiToken || "";
  }

  /** Lit le sous-dossier projet sélectionné dans l'onglet. */
  async getActiveProject(explicitProject = null) {
    if (typeof explicitProject === "string") return explicitProject.trim();
    const saved = await chrome.storage.local.get("activeWorkspaceProject");
    return (saved.activeWorkspaceProject || "").trim();
  }

  /** Ajoute le paramètre ?project=... à une URL locale. */
  appendProjectQuery(endpoint, project) {
    const clean = (project || "").trim();
    if (!clean) return endpoint;
    const sep = endpoint.includes("?") ? "&" : "?";
    return endpoint + sep + "project=" + encodeURIComponent(clean);
  }
  /** Diffuse le nouvel état aux onglets IA supportés. */
  async broadcastStateToTabs(state) {
    try {
      const dsApex = ["*://deepseek", "com/*"].join(".");
      const dsSub = ["*://*", "deepseek", "com/*"].join(".");
      const gUrls = ["com/*", "fr/*"].map((t) => `*://*.google.${t}`);
      const msg = { type: "WATCHER_STATE_CHANGED", state };
      const tabs = await chrome.tabs.query({ url: [...gUrls, dsApex, dsSub] });
      for (const tab of tabs) {
        if (tab.id) chrome.tabs.sendMessage(tab.id, msg).catch(() => {});
      }
    } catch (_err) {
      // Onglets inactifs ignorés volontairement.
    }
  }

  /** Délègue l'appel HTTP avec resynchronisation du jeton. */
  async fetchWithTokenFallback(url, options, apiToken) {
    if (this.router) {
      return this.router.fetchWithTokenFallback(url, options, apiToken);
    }
    const auth = apiToken ? { "X-Watcher-Token": apiToken } : {};
    return fetch(url, { ...options, headers: { ...options.headers, ...auth } });
  }

  /** Met à jour le texte (ON/OFF) et la couleur du badge. */
  updateBadge(isRunning) {
    const color = isRunning ? "#16a34a" : "#dc2626";
    chrome.action?.setBadgeText?.({ text: isRunning ? "ON" : "OFF" });
    chrome.action?.setBadgeBackgroundColor?.({ color });
  }

  /** Réinitialise l'état persistant à OFF au démarrage. */
  async resetColdStartState() {
    const cold = {
      running: false, targetDir: null, activeProject: "", pid: null, checkedAt: ""
    };
    this.lastKnownSignature = "";
    this.consecutiveStatusFailures = this.MAX_CONSECUTIVE_STATUS_FAILURES;
    this.lastOnlineState = null;
    this.nativeHelper?.closeLifecyclePort?.();
    this.updateBadge(false);
    await chrome.storage?.local?.set?.({ watchClipboardState: cold });
    await this.broadcastStateToTabs(cold);
  }

  /** Applique les données /status à l'état local. */
  async applyRemoteStatusData(state, data, activeProject) {
    const helper = globalThis.GmcBgStatusHelper;
    if (helper) {
      await helper.applyRemoteStatusData(state, data, activeProject);
      return;
    }
    state.running = true;
    state.targetDir = data.target_dir || "";
    state.activeProject = data.active_project ?? activeProject;
    state.pid = data.pid || null;
  }

  /** Applique la tolérance de 6 échecs avant bascule OFF. */
  resolveGracefulStatus(state, activeProject) {
    if (state.running) {
      this.consecutiveStatusFailures = 0;
      this.lastOnlineState = { ...state };
      return state;
    }
    const next = this.consecutiveStatusFailures + 1;
    if (this.lastOnlineState && next < this.MAX_CONSECUTIVE_STATUS_FAILURES) {
      this.consecutiveStatusFailures = next;
      return { ...this.lastOnlineState, activeProject, checkedAt: state.checkedAt };
    }
    this.consecutiveStatusFailures = this.MAX_CONSECUTIVE_STATUS_FAILURES;
    this.lastOnlineState = null;
    return state;
  }

  /** Interroge /status sur le serveur local authentifié. */
  async fetchRemoteStatus(state, runner, project, token) {
    const params = [
      runner && "test_runner=" + encodeURIComponent(runner),
      project && "project=" + encodeURIComponent(project)
    ].filter(Boolean);
    const query = params.length > 0 ? "?" + params.join("&") : "";
    const opts = { signal: AbortSignal.timeout(10000), cache: "no-store" };
    try {
      const url = this.BASE_URL + "/status" + query;
      const res = await this.fetchWithTokenFallback(url, opts, token);
      const data = res.ok ? await res.json() : null;
      if (data?.status === "running") {
        await this.applyRemoteStatusData(state, data, project);
      }
    } catch (_err) {
      state.running = false;
    }
  }

  /** Vérifie /status, persiste l'état et notifie les onglets. */
  async checkStatus(forceBroadcast = false, explicitProject = null) {
    if (this.isChecking && explicitProject === null) {
      const saved = await chrome.storage.local.get("watchClipboardState");
      return saved.watchClipboardState || { running: false };
    }
    this.isChecking = true;
    const keys = ["savedTestRunner", "watcherApiToken", "activeWorkspaceProject"];
    const prefs = await chrome.storage.local.get(keys);
    const runner = (prefs.savedTestRunner || "").trim();
    const project = typeof explicitProject === "string"
      ? explicitProject.trim() : (prefs.activeWorkspaceProject || "").trim();
    const h = globalThis.GmcBgStatusHelper;
    const fallback = {
      running: false, targetDir: null, activeProject: project,
      checkedAt: new Date().toLocaleTimeString()
    };
    let state = h
      ? h.createDefaultState(project, runner, this.DEFAULT_TEST_RUNNER) : fallback;
    try {
      await this.fetchRemoteStatus(state, runner, project, prefs.watcherApiToken || "");
    } finally {
      this.isChecking = false;
    }
    state = this.resolveGracefulStatus(state, project);
    if (state.running && !this.isStopping) this.nativeHelper?.ensureLifecyclePort?.();
    else this.nativeHelper?.closeLifecyclePort?.();
    const sig = h ? h.computeSignature(state) : String(state.running);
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

  /** Attend que le watcher atteigne l'état attendu. */
  async waitForExpectedState(expectedRunning, maxWaitMs = 8500) {
    const deadline = Date.now() + maxWaitMs;
    let state = await this.checkStatus(true);
    while (state.running !== expectedRunning && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 250));
      state = await this.checkStatus(true);
    }
    return state;
  }

  /** Démarre watch_clipboard via Native Messaging. */
  startWatcher(targetDir, extraArgs, browserCloseTimeoutSec = null) {
    if (!this.nativeHelper) {
      return Promise.resolve({ ok: false, error: "Assistant natif indisponible." });
    }
    if (typeof this.nativeHelper.startWatcherFlow === "function") {
      return this.nativeHelper.startWatcherFlow(
        this, targetDir, extraArgs, browserCloseTimeoutSec
      );
    }
    return new Promise((resolve) => {
      this.nativeHelper.sendStartNativeMessage(
        String(targetDir || "."), extraArgs, "", resolve, browserCloseTimeoutSec
      );
    });
  }

  /** Arrête le serveur local via POST /shutdown. */
  async stopWatcher() {
    if (this.nativeHelper?.stopWatcherFlow) {
      return this.nativeHelper.stopWatcherFlow(this);
    }
    await chrome.storage.local.remove("watcherApiToken");
    return this.waitForExpectedState(false, 2500);
  }

  /** Délègue le routage des messages au routeur dédié. */
  handleMessage(message, sendResponse) {
    return this.router ? this.router.handleMessage(message, sendResponse) : false;
  }

  /** Démarre les boucles de scrutin et écouteurs du worker. */
  start() {
    /** Force une vérification immédiate du statut watcher. */
    const refresh = () => this.checkStatus(true);
    /** Réinitialise l'état au démarrage et réinjecte si besoin. */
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
        port.onDisconnect?.addListener?.(() => void chrome.runtime?.lastError);
      }
    });
    chrome.runtime.onInstalled.addListener(() => boot(true));
    chrome.runtime.onStartup.addListener(() => boot(false));
    chrome.alarms.onAlarm.addListener((a) => {
      if (a.name === this.ALARM_NAME) refresh();
    });
    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onUpdated?.addListener((_id, info) => {
      if (info.status === "complete") refresh();
    });
    chrome.windows.onFocusChanged.addListener((wid) => {
      if (wid !== chrome.windows.WINDOW_ID_NONE) refresh();
    });
    chrome.runtime.onMessage.addListener(
      (msg, _sender, sendResponse) => this.handleMessage(msg, sendResponse)
    );
  }
}
globalThis.GmcBackgroundService = WatcherBackgroundService;
if (typeof chrome !== "undefined" && chrome.runtime?.id) {
  new WatcherBackgroundService().start();
}

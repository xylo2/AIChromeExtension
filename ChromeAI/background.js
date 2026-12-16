// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Service Worker Manifest V3 pilotant watch_clipboard. */
if (typeof importScripts === "function") {
  importScripts(
    "bg_tab_reinjector.js",
    "bg_native_flow.js",
    "bg_native_helper.js",
    "bg_status_helper.js",
    "bg_status_poller.js",
    "bg_route_files.js",
    "bg_route_actions.js",
    "bg_routes.js",
    "bg_lifecycle_helper.js"
  );
}

class WatcherBackgroundService {
  /** Initialise les URLs locales, port par défaut et assistants. */
  constructor() {
    this.HOST_LOOPBACK = ["127", "0", "0", "1"].join(".");
    this.DEFAULT_PORT = 18765;
    this.activePort = this.DEFAULT_PORT;
    this.BASE_URL = "http://" + this.HOST_LOOPBACK + ":" + this.DEFAULT_PORT;
    this.ALARM_NAME = "pollWatchClipboardStatus";
    this.NATIVE_HOST_NAME = "com.watch_clipboard.host";
    this.DEFAULT_ROOT_DIR = "C:\\git";
    this.DEFAULT_TEST_RUNNER = "tools/run_tests_clip.py";
    const Native = globalThis.GmcBgNativeHelper;
    this.nativeHelper = Native
      ? new Native(this.NATIVE_HOST_NAME, this.DEFAULT_ROOT_DIR)
      : null;
    const Router = globalThis.GmcBgMessageRouter;
    this.router = Router ? new Router(this) : null;
    this.lastKnownSignature = "";
    this.isChecking = false;
    this.isStopping = false;
    this.ensureReadyPromise = null;
  }

  /** Déduit la racine du workspace depuis le chemin actif. */
  extractWorkspaceRoot(fullPath, runnerPath = "") {
    const helper = globalThis.GmcBgStatusHelper;
    if (helper) {
      return helper.extractWorkspaceRoot(fullPath, runnerPath);
    }
    return fullPath ? String(fullPath).replace(/[\\/]+$/, "") : null;
  }

  /** Lit le jeton d'authentification HTTP stocké localement. */
  async getApiToken() {
    const saved = await chrome.storage.local.get("watcherApiToken");
    return saved.watcherApiToken || "";
  }

  /** Lit le sous-dossier projet sélectionné dans l'onglet. */
  async getActiveProject(explicitProject = null) {
    if (typeof explicitProject === "string") {
      return explicitProject.trim();
    }
    const saved = await chrome.storage.local.get("activeWorkspaceProject");
    return (saved.activeWorkspaceProject || "").trim();
  }

  /** Ajoute le paramètre ?project=... à une URL locale. */
  appendProjectQuery(endpoint, project) {
    const clean = (project || "").trim();
    if (!clean) {
      return endpoint;
    }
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
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, msg).catch(() => {});
        }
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
    const color = isRunning ? "#16a34a" : "#64748b";
    chrome.action?.setBadgeText?.({ text: isRunning ? "ON" : "" });
    chrome.action?.setBadgeBackgroundColor?.({ color });
  }

  /** Réinitialise l'état persistant au démarrage. */
  async resetColdStartState() {
    const saved = await chrome.storage?.local?.get?.(["gmcExtensionEnabled", "watcherPort"]);
    const port = Number(saved?.watcherPort) || this.DEFAULT_PORT;
    this.activePort = port;
    this.BASE_URL = `http://${this.HOST_LOOPBACK}:${port}`;
    const cold = {
      running: false,
      extensionEnabled: saved?.gmcExtensionEnabled !== false,
      port,
      targetDir: null,
      activeProject: "",
      pid: null,
      checkedAt: ""
    };
    this.lastKnownSignature = "";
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

  /** Interroge /status sur le serveur local authentifié. */
  async fetchRemoteStatus(state, runner, project, token) {
    const params = [
      runner && "test_runner=" + encodeURIComponent(runner),
      project && "project=" + encodeURIComponent(project)
    ].filter(Boolean);
    const query = params.length > 0 ? "?" + params.join("&") : "";
    const opts = { signal: AbortSignal.timeout(4000), cache: "no-store" };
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

  /** Garantit que watch_clipboard est réveillé avant une action. */
  async ensureWatcherReady(autoStart = true) {
    if (globalThis.GmcBgStatusPoller?.ensureWatcherReady) {
      return globalThis.GmcBgStatusPoller.ensureWatcherReady(this, autoStart);
    }
    return { ok: true, port: this.activePort };
  }

  /** Vérifie ponctuellement /status et notifie les onglets si modifié. */
  async checkStatus(
    forceBroadcast = false, explicitProject = null, softRefresh = false
  ) {
    if (globalThis.GmcBgStatusPoller) {
      return globalThis.GmcBgStatusPoller.checkStatus(
        this, forceBroadcast, explicitProject, softRefresh
      );
    }
    const proj = explicitProject || "";
    const state = { running: false, activeProject: proj, port: this.activePort };
    await this.fetchRemoteStatus(state, "", proj, "");
    return state;
  }

  /** Attend que le watcher atteigne l'état attendu. */
  async waitForExpectedState(expectedRunning, maxWaitMs = 8500) {
    if (globalThis.GmcBgStatusPoller) {
      return globalThis.GmcBgStatusPoller.waitForExpectedState(
        this, expectedRunning, maxWaitMs
      );
    }
    return this.checkStatus(true);
  }

  /** Démarre watch_clipboard via Native Messaging. */
  startWatcher(targetDir, extraArgs, browserCloseTimeoutSec = 0) {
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

  /** Démarre les écouteurs du service worker. */
  start() {
    globalThis.GmcBgLifecycleHelper?.start(this);
  }
}

globalThis.GmcBackgroundService = WatcherBackgroundService;
if (typeof chrome !== "undefined" && chrome.runtime?.id) {
  new WatcherBackgroundService().start();
}

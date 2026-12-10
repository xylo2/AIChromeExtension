// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Service Worker Manifest V3 pilotant watch_clipboard, le routage HTTP
 * et la réinjection contrôlée des onglets.
 */
if (typeof importScripts === "function") {
  importScripts("bg_native_helper.js", "bg_routes.js");
}

class WatcherBackgroundService {
  /** Initialise les URLs locales, les délais de scrutin et les assistants. */
  constructor() {
    this.HOST_LOOPBACK = ["127", "0", "0", "1"].join(".");
    this.BASE_URL = "http://" + this.HOST_LOOPBACK + ":18765";
    this.ALARM_NAME = "pollWatchClipboardStatus";
    this.NATIVE_HOST_NAME = "com.watch_clipboard.host";
    this.FAST_POLL_INTERVAL_MS = 2500;
    this.MAX_CONSECUTIVE_STATUS_FAILURES = 3;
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
    this.activeStartPromise = null;
    this.consecutiveStatusFailures = 0;
    this.lastOnlineState = null;
  }

  /** Déduit la racine du workspace parent à partir du chemin cible actif. */
  extractWorkspaceRoot(fullPath, runnerPath = "") {
    if (!fullPath || typeof fullPath !== "string") return null;
    const normalized = fullPath.replace(/[\\/]+$/, "");
    const parts = normalized.split(/[\\/]/).filter(Boolean);
    if (parts.length <= 1) return normalized || null;
    const runnerClean = String(runnerPath || "").replace(/\\/g, "/");
    const subMatch = runnerClean.match(/^([^/]+)\/run_tests_clip\.py$/i);
    const tailName = parts.at(-1) || "";
    if (subMatch && tailName.toLowerCase() === subMatch.at(1).toLowerCase()) {
      const idx = normalized.lastIndexOf(tailName);
      if (idx > 0) return normalized.slice(0, idx).replace(/[\\/]+$/, "") || null;
    }
    return normalized || null;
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
        if (tab.id) chrome.tabs.sendMessage(tab.id, { type: "WATCHER_STATE_CHANGED", state }).catch(() => {});
      }
    } catch (_err) {}
  }

  /** Délègue l'appel HTTP avec resynchronisation du jeton au routeur dédié. */
  async fetchWithTokenFallback(url, options, apiToken) {
    if (this.router) return this.router.fetchWithTokenFallback(url, options, apiToken);
    return fetch(url, { ...options, headers: { ...(options.headers || {}), ...(apiToken ? { "X-Watcher-Token": apiToken } : {}) } });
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
    this.updateBadge(false);
    await chrome.storage?.local?.set?.({ watchClipboardState: coldState });
    await this.broadcastStateToTabs(coldState);
  }

  /** Applique les données reçues depuis /status à l'objet d'état local. */
  async applyRemoteStatusData(state, data, activeProject) {
    Object.assign(state, {
      running: true, targetDir: data.target_dir || "", activeProject: data.active_project ?? activeProject,
      pid: data.pid || null, command: data.command || null,
      hasRunTestsClip: Boolean(data.has_run_tests_clip), hasExporter: Boolean(data.has_exporter),
      hasBuildPackage: Boolean(data.has_build_package), hasGit: Boolean(data.has_git),
      hasTodo: Boolean(data.has_todo), hasSyntaxError: Boolean(data.has_syntax_error),
      hasPathError: Boolean(data.has_path_error), hasHeaderError: Boolean(data.has_header_error),
      testRunnerPath: data.test_runner_path || null, lastEvent: data.last_event || null,
      recentEvents: Array.isArray(data.recent_events) ? data.recent_events : new Array(),
      eventTimestamps: data.event_timestamps && typeof data.event_timestamps === "object" ? data.event_timestamps : {},
      prevFiles: Array.isArray(data.prev_files) ? data.prev_files : new Array(),
      lockedFiles: Array.isArray(data.locked_files) ? data.locked_files : new Array(),
      stagedFiles: Array.isArray(data.staged_files) ? data.staged_files : new Array(),
      processedHeaders: Array.isArray(data.processed_headers) ? data.processed_headers : new Array(),
      processedHeaderCounts: data.processed_header_counts && typeof data.processed_header_counts === "object" ? data.processed_header_counts : {},
      processedSeq: Number(data.processed_seq || 0)
    });
    if (data.configured_test_runner) state.configuredTestRunner = data.configured_test_runner;
    const root = this.extractWorkspaceRoot(state.targetDir, state.testRunnerPath || state.configuredTestRunner);
    if (root) await chrome.storage.local.set({ savedRootDir: root });
  }
  /** Applique la tolérance de 3 échecs /status consécutifs avant bascule OFF. */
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
  async checkStatus(forceBroadcast = false) {
    if (this.isChecking) {
      return (await chrome.storage.local.get("watchClipboardState")).watchClipboardState || { running: false };
    }
    this.isChecking = true;
    const prefs = await chrome.storage.local.get(["savedTestRunner", "watcherApiToken", "activeWorkspaceProject"]);
    const customRunner = (prefs.savedTestRunner || "").trim();
    const activeProject = (prefs.activeWorkspaceProject || "").trim();
    let state = {
      running: false, targetDir: null, activeProject, pid: null, command: null,
      hasRunTestsClip: false, hasExporter: false, hasBuildPackage: false,
      hasGit: false, hasTodo: false, hasSyntaxError: false, hasPathError: false, hasHeaderError: false,
      testRunnerPath: null, lastEvent: null, recentEvents: new Array(), eventTimestamps: {},
      prevFiles: new Array(), lockedFiles: new Array(), stagedFiles: new Array(),
      processedHeaders: new Array(), processedHeaderCounts: {}, processedSeq: 0,
      configuredTestRunner: customRunner || this.DEFAULT_TEST_RUNNER, checkedAt: new Date().toLocaleTimeString()
    };
    try {
      const params = [
        customRunner && "test_runner=" + encodeURIComponent(customRunner),
        activeProject && "project=" + encodeURIComponent(activeProject)
      ].filter(Boolean);
      const q = params.length > 0 ? "?" + params.join("&") : "";
      const res = await this.fetchWithTokenFallback(this.BASE_URL + "/status" + q, { signal: AbortSignal.timeout(10000), cache: "no-store" }, prefs.watcherApiToken || "");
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
    const sig = JSON.stringify([state.running, state.targetDir, state.activeProject, state.pid, state.hasRunTestsClip, state.hasExporter, state.hasBuildPackage, state.hasGit, state.hasTodo, state.hasSyntaxError, state.hasPathError, state.hasHeaderError, state.lastEvent, state.recentEvents, state.eventTimestamps, state.prevFiles, state.lockedFiles, state.stagedFiles, state.processedSeq]);
    await chrome.storage.local.set({ watchClipboardState: state });
    this.updateBadge(state.running);
    if (forceBroadcast || this.lastKnownSignature !== sig) {
      this.lastKnownSignature = sig;
      await this.broadcastStateToTabs(state);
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
  startWatcher(_targetDir, extraArgs) {
    if (this.activeStartPromise) return this.activeStartPromise;
    this.activeStartPromise = (async () => {
      try {
        const current = await this.checkStatus(false);
        if (current?.running) return { ok: true, alreadyRunning: true, state: current };
        const apiToken = this.nativeHelper ? this.nativeHelper.generateSessionToken() : "";
        await chrome.storage.local.set({ watcherApiToken: apiToken });
        return await new Promise((resolve) => {
          this.nativeHelper.sendStartNativeMessage(".", extraArgs, apiToken, async (res) => {
            if (!res.ok) { await chrome.storage.local.remove("watcherApiToken"); resolve(res); return; }
            const finalState = await this.waitForExpectedState(true, 8500);
            if (finalState?.running) await chrome.storage.local.set({ watcherApiToken: apiToken });
            resolve({ ok: true, response: res.response, state: finalState });
          });
        });
      } finally { this.activeStartPromise = null; }
    })();
    return this.activeStartPromise;
  }

  /** Arrête le serveur local watch_clipboard via POST /shutdown. */
  async stopWatcher() {
    this.isStopping = true;
    this.nativeHelper?.closeLifecyclePort?.();
    let stopError = "";
    try {
      const tok = await this.getApiToken();
      const res = await this.fetchWithTokenFallback(this.BASE_URL + "/shutdown", { method: "POST", signal: AbortSignal.timeout(2500) }, tok);
      if (res && !res.ok && res.status !== 404) stopError = "HTTP " + res.status + " lors de l'arrêt.";
    } catch (err) { stopError = err?.message || "Serveur local injoignable."; }
    this.consecutiveStatusFailures = this.MAX_CONSECUTIVE_STATUS_FAILURES;
    this.lastOnlineState = null;
    await chrome.storage.local.remove("watcherApiToken");
    const finalState = await this.waitForExpectedState(false, 2500);
    this.isStopping = false;
    if (finalState?.running) return { ...finalState, ok: false, error: stopError || "Le processus watch_clipboard est toujours actif." };
    return { ...finalState, ok: true };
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
      if (port?.name === "gmc-keepalive") port.onDisconnect?.addListener?.(() => { void chrome.runtime?.lastError; });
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
if (typeof chrome !== "undefined" && chrome.runtime?.id) new WatcherBackgroundService().start();

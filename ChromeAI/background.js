// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

try {
  if (typeof importScripts === "function") {
    importScripts("bg_native_helper.js", "bg_routes.js");
  }
} catch (_err) {}

/**
 * Service Worker orienté objet pilotant watch_clipboard et la réinjection des onglets.
 */
class WatcherBackgroundService {
  /** Initialise les URLs locales, les délais de scrutin et l'assistant Native Messaging. */
  constructor() {
    this.HOST_LOOPBACK = ["127", "0", "0", "1"].join(".");
    this.BASE_URL = "http://" + this.HOST_LOOPBACK + ":18765";
    this.ALARM_NAME = "pollWatchClipboardStatus";
    this.NATIVE_HOST_NAME = "com.watch_clipboard.host";
    this.FAST_POLL_INTERVAL_MS = 1500;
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
    this.activeStartPromise = null;
  }

  /** Déduit la racine du workspace parent à partir du chemin cible actif du watcher. */
  extractWorkspaceRoot(fullPath) {
    if (!fullPath || typeof fullPath !== "string") return null;
    const normalized = fullPath.replace(/[\\/]+$/, "");
    const toolsIdx = normalized.search(/[\\/]tools(?:[\\/]|$)/i);
    if (toolsIdx > 0) return normalized.slice(0, toolsIdx);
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
  /** Diffuse le nouvel état du watcher à tous les onglets ouverts du navigateur. */
  async broadcastStateToTabs(state) {
    try {
      for (const tab of await chrome.tabs.query({})) {
        if (tab.id) {
          chrome.tabs.sendMessage(tab.id, { type: "WATCHER_STATE_CHANGED", state }).catch(() => {});
        }
      }
    } catch (_err) {}
  }

  /** Resynchronise le jeton API depuis l'hôte natif lorsqu'un décalage est détecté. */
  async resyncApiToken(currentToken) {
    if (!this.nativeHelper || typeof this.nativeHelper.fetchSessionToken !== "function") return null;
    const nativeTok = await this.nativeHelper.fetchSessionToken();
    if (nativeTok === null || nativeTok === currentToken) return null;
    if (nativeTok) await chrome.storage.local.set({ watcherApiToken: nativeTok });
    else await chrome.storage.local.remove("watcherApiToken");
    return nativeTok;
  }

  /** Exécute une requête HTTP locale avec resynchronisation du jeton sur HTTP 401. */
  async fetchWithTokenFallback(url, options, apiToken) {
    const sendWith = (tok) => fetch(url, {
      ...options,
      headers: { ...(options.headers || {}), ...(tok ? { "X-Watcher-Token": tok } : {}) }
    });
    let response = await sendWith(apiToken);
    if (response.status !== 401) return response;
    const syncedToken = await this.resyncApiToken(apiToken);
    if (syncedToken !== null) {
      response = await sendWith(syncedToken);
      if (response.status !== 401) return response;
    }
    if (apiToken) {
      response = await sendWith("");
      if (response.ok) await chrome.storage.local.remove("watcherApiToken");
    }
    return response;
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
    this.updateBadge(false);
    await chrome.storage?.local?.set?.({ watchClipboardState: coldState });
    await this.broadcastStateToTabs(coldState);
  }
  /** Interroge /status sur le serveur local, persiste l'état et notifie les onglets. */
  async checkStatus(forceBroadcast = false) {
    if (this.isChecking) {
      const cached = await chrome.storage.local.get("watchClipboardState");
      return cached.watchClipboardState || { running: false };
    }
    this.isChecking = true;
    const keys = ["savedTestRunner", "watcherApiToken", "activeWorkspaceProject"];
    const prefs = await chrome.storage.local.get(keys);
    const customRunner = (prefs.savedTestRunner || "").trim();
    const activeProject = (prefs.activeWorkspaceProject || "").trim();
    const state = {
      running: false, targetDir: null, activeProject, pid: null, command: null,
      hasRunTestsClip: false, hasExporter: false, hasBuildPackage: false,
      hasGit: false, hasTodo: false, hasSyntaxError: false, testRunnerPath: null,
      lastEvent: null, recentEvents: [],
      configuredTestRunner: customRunner || this.DEFAULT_TEST_RUNNER,
      checkedAt: new Date().toLocaleTimeString()
    };
    try {
      const params = [];
      if (customRunner) params.push("test_runner=" + encodeURIComponent(customRunner));
      if (activeProject) params.push("project=" + encodeURIComponent(activeProject));
      const q = params.length > 0 ? "?" + params.join("&") : "";
      const opts = { signal: AbortSignal.timeout(4500), cache: "no-store" };
      const res = await this.fetchWithTokenFallback(
        this.BASE_URL + "/status" + q, opts, prefs.watcherApiToken || ""
      );
      if (res.ok) {
        const data = await res.json();
        if (data?.status === "running") {
          Object.assign(state, {
            running: true, targetDir: data.target_dir || "",
            activeProject: data.active_project ?? activeProject,
            pid: data.pid || null, command: data.command || null,
            hasRunTestsClip: Boolean(data.has_run_tests_clip),
            hasExporter: Boolean(data.has_exporter),
            hasBuildPackage: Boolean(data.has_build_package),
            hasGit: Boolean(data.has_git),
            hasTodo: Boolean(data.has_todo),
            hasSyntaxError: Boolean(data.has_syntax_error),
            testRunnerPath: data.test_runner_path || null,
            lastEvent: data.last_event || null,
            recentEvents: Array.isArray(data.recent_events) ? data.recent_events : []
          });
          if (data.configured_test_runner) {
            state.configuredTestRunner = data.configured_test_runner;
          }
          const root = this.extractWorkspaceRoot(state.targetDir);
          if (root) await chrome.storage.local.set({ savedRootDir: root });
        }
      }
    } catch (_err) { state.running = false; } finally { this.isChecking = false; }
    const sig = [
      state.running, state.targetDir, state.activeProject, state.pid,
      state.hasRunTestsClip, state.hasExporter, state.hasBuildPackage,
      state.hasGit, state.hasTodo, state.hasSyntaxError, state.lastEvent,
      state.recentEvents.join(";")
    ].join("|");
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
            if (!res.ok) {
              await chrome.storage.local.remove("watcherApiToken");
              resolve(res);
              return;
            }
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
    try {
      const tok = await this.getApiToken();
      const opts = { method: "POST", signal: AbortSignal.timeout(1500) };
      await this.fetchWithTokenFallback(this.BASE_URL + "/shutdown", opts, tok);
    } catch (_err) {}
    await chrome.storage.local.remove("watcherApiToken");
    return this.waitForExpectedState(false, 2000);
  }

  /** Récupère les arguments CLI du script de tests actif. */
  async getTestRunnerArgs() {
    const stored = await chrome.storage.local.get(["savedTestRunner", "activeWorkspaceProject"]);
    const runner = (stored.savedTestRunner || "").trim();
    const project = (stored.activeWorkspaceProject || "").trim();
    const params = [];
    if (runner) params.push("test_runner=" + encodeURIComponent(runner));
    if (project) params.push("project=" + encodeURIComponent(project));
    const q = params.length ? "?" + params.join("&") : "";
    return this.router ? this.router.getJson("/test-runner-args" + q, 6000) : { ok: false };
  }
  /** Démarre les tests unitaires en streaming sur le projet actif. */
  async startProjectTests(failedTests, extraArgs) {
    const stored = await chrome.storage.local.get(["savedTestRunner", "activeWorkspaceProject"]);
    const body = {
      test_runner: (stored.savedTestRunner || "").trim(),
      project: (stored.activeWorkspaceProject || "").trim()
    };
    if (Array.isArray(failedTests) && failedTests.length > 0) body.failed_tests = failedTests;
    if (Array.isArray(extraArgs) && extraArgs.length > 0) body.extra_args = extraArgs;
    return this.router ? this.router.postJson("/run-tests-start", body, 10000) : { ok: false };
  }

  /** Exécute les tests de manière synchrone et insère le rapport dans l'onglet actif. */
  async runTests(injectIntoActiveTab = true, failedTests = [], extraArgs = []) {
    const stored = await chrome.storage.local.get(["savedTestRunner", "activeWorkspaceProject"]);
    const body = {
      test_runner: (stored.savedTestRunner || "").trim(),
      project: (stored.activeWorkspaceProject || "").trim()
    };
    if (Array.isArray(failedTests) && failedTests.length > 0) body.failed_tests = failedTests;
    if (Array.isArray(extraArgs) && extraArgs.length > 0) body.extra_args = extraArgs;
    const result = this.router ? await this.router.postJson("/run-tests", body, 185000) : { ok: false };
    if (result?.ok && result.output && injectIntoActiveTab) {
      const activeTab = (await chrome.tabs.query({ active: true, currentWindow: true }))?.at(0);
      if (activeTab?.id) {
        try {
          const msg = { type: "INSERT_TEST_RESULT", output: result.output, passed: Boolean(result.passed) };
          result.insertedInPage = Boolean((await chrome.tabs.sendMessage(activeTab.id, msg))?.inserted);
        } catch (_err) { result.insertedInPage = false; }
      }
    }
    return result;
  }

  /** Délègue le routage des messages au routeur dédié. */
  handleMessage(message, sendResponse) {
    return this.router ? this.router.handleMessage(message, sendResponse) : false;
  }

  /** Démarre les boucles de scrutin et écouteurs d'événements du Service Worker. */
  start() {
    setInterval(() => this.checkStatus(), this.FAST_POLL_INTERVAL_MS);
    this.resetColdStartState().then(() => this.checkStatus(true));
    chrome.runtime.onInstalled.addListener(() => {
      this.resetColdStartState().then(() => this.checkStatus(true));
      chrome.alarms.create(this.ALARM_NAME, { periodInMinutes: 0.5 });
      this.nativeHelper?.reinjectContentScripts();
    });
    chrome.runtime.onStartup.addListener(() => {
      this.resetColdStartState().then(() => this.checkStatus(true));
      chrome.alarms.create(this.ALARM_NAME, { periodInMinutes: 0.5 });
    });
    chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === this.ALARM_NAME) this.checkStatus(true); });
    chrome.tabs.onActivated.addListener(() => this.checkStatus(true));
    chrome.tabs.onUpdated?.addListener((_tabId, info) => { if (info.status === "complete") this.checkStatus(true); });
    chrome.windows.onFocusChanged.addListener((windowId) => {
      if (windowId !== chrome.windows.WINDOW_ID_NONE) this.checkStatus(true);
    });
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => this.handleMessage(msg, sendResponse));
  }
}
globalThis.GmcBackgroundService = WatcherBackgroundService;
if (typeof chrome !== "undefined" && chrome.runtime?.id) new WatcherBackgroundService().start();

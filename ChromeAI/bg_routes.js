// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Assistant de requêtes HTTP authentifiées avec wakeup et routage des messages.
 */
class GmcBgMessageRouter {
  /** Initialise le routeur avec le service de fond parent. */
  constructor(service) {
    this.svc = service;
    this.bgLog = [];
  }

  /** Ajoute un événement de diagnostic interne en mémoire (max 80 entrées). */
  pushLocalEvent(tag, message) {
    const now = new Date().toTimeString().slice(0, 8);
    this.bgLog.unshift({
      ts: now,
      source: "extension",
      tag: String(tag || "EXT"),
      message: String(message || "").trim(),
      line: `${now} [${tag || "EXT"}] ${message || ""}`.trim(),
    });
    if (this.bgLog.length > 80) {
      this.bgLog.length = 80;
    }
  }

  /** Exécute fetch avec délai maximal sans laisser d'exception non gérée. */
  async safeFetch(url, options, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  /** Réveille le service watch_clipboard avant un appel HTTP local. */
  async ensureReadyForHttp() {
    if (typeof this.svc.ensureWatcherReady !== "function") {
      return { ok: true };
    }
    return this.svc.ensureWatcherReady(true);
  }

  /** Exécute une requête POST JSON authentifiée après wakeup. */
  async postJson(
    endpoint, bodyObj, timeoutMs = 15000, errFallback = "Erreur serveur."
  ) {
    const ready = await this.ensureReadyForHttp();
    if (!ready?.ok) {
      return { ok: false, error: ready?.error || errFallback };
    }
    try {
      const tok = await this.svc.getApiToken();
      const opts = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyObj),
      };
      const res = await this.fetchWithTokenFallback(
        this.svc.BASE_URL + endpoint, opts, tok, timeoutMs
      );
      const data = await res.json();
      return res.ok ? data : { ok: false, error: data.error || errFallback };
    } catch (err) {
      const msg = err?.message || errFallback;
      this.pushLocalEvent("HTTP_ERR", `${endpoint} : ${msg}`);
      return { ok: false, error: msg };
    }
  }
  /** Exécute une requête GET JSON authentifiée (sans réveil forcé si passive). */
  async getJson(
    endpoint, timeoutMs = 10000, errFallback = "Erreur lecture.", wakeUp = true
  ) {
    const ready = wakeUp
      ? await this.ensureReadyForHttp()
      : { ok: true };
    if (!ready?.ok) {
      return { ok: false, error: ready?.error || errFallback };
    }
    try {
      const tok = await this.svc.getApiToken();
      const opts = { cache: "no-store" };
      const res = await this.fetchWithTokenFallback(
        this.svc.BASE_URL + endpoint, opts, tok, timeoutMs
      );
      const data = await res.json();
      return res.ok ? data : { ok: false, error: data.error || errFallback };
    } catch (err) {
      const msg = err?.message || errFallback;
      if (wakeUp) this.pushLocalEvent("HTTP_ERR", `${endpoint} : ${msg}`);
      return { ok: false, error: msg };
    }
  }

  /** Exécute GET JSON en ajoutant le sous-dossier projet actif. */
  async getWithProject(endpoint, explicitProject = null, timeoutMs = 10000) {
    const proj = await this.svc.getActiveProject(explicitProject);
    const url = this.svc.appendProjectQuery(endpoint, proj);
    return this.getJson(url, timeoutMs);
  }

  /** Exécute POST JSON en injectant le sous-dossier projet actif. */
  async postWithProject(
    endpoint, bodyObj, timeoutMs = 15000, errFallback = "Erreur serveur.",
    explicitProject = null
  ) {
    const proj = await this.svc.getActiveProject(explicitProject);
    const merged = { ...bodyObj };
    if (proj && !merged.project) {
      merged.project = proj;
    }
    const url = this.svc.appendProjectQuery(endpoint, proj);
    return this.postJson(url, merged, timeoutMs, errFallback);
  }
  /** Récupère la liste des options CLI du lanceur de tests configuré. */
  async getTestRunnerArgs(explicitProject = null) {
    const saved = await chrome.storage.local.get("savedTestRunner");
    const runner = String(saved.savedTestRunner || "").trim();
    const q = runner ? `?test_runner=${encodeURIComponent(runner)}` : "";
    return this.getWithProject(`/test-runner-args${q}`, explicitProject, 10000);
  }

  /** Construit le corps JSON de requête pour l'exécution des tests. */
  async buildTestRequestBody(msg, explicitProject = null) {
    const saved = await chrome.storage.local.get(["savedTestRunner", "savedExtraArgs"]);
    const proj = await this.svc.getActiveProject(explicitProject);
    return {
      project: proj,
      test_runner: String(saved.savedTestRunner || "").trim(),
      extra_args: Array.isArray(msg.extraArgs) ? msg.extraArgs : [],
      failed_tests: Array.isArray(msg.failedTests) ? msg.failedTests : [],
      saved_extra_args: String(saved.savedExtraArgs || "").trim(),
    };
  }

  /** Exécute les tests du projet (mode synchrone ou streaming). */
  async runTests(msg, explicitProject = null) {
    const body = await this.buildTestRequestBody(msg, explicitProject);
    const isStart = msg.type === "START_PROJECT_TESTS";
    const endpoint = isStart ? "/run-tests-start" : "/run-tests";
    return this.postWithProject(
      endpoint, body, isStart ? 15000 : 120000, "Échec exécution tests.", explicitProject
    );
  }

  /** Relaye une requête HTTP en rafraîchissant le jeton sur HTTP 401. */
  async fetchWithTokenFallback(url, options, apiToken, timeoutMs = 15000) {
    const fileRoutes = globalThis.GmcBgRouteFiles;
    if (fileRoutes?.fetchWithTokenFallback) {
      return fileRoutes.fetchWithTokenFallback(this, url, options, apiToken);
    }
    const auth = apiToken ? { "X-Watcher-Token": apiToken } : {};
    return this.safeFetch(
      url, { ...options, headers: { ...(options.headers || {}), ...auth } },
      timeoutMs
    );
  }

  /** Retourne les logs d'activité fusionnés sans réveiller un démon arrêté. */
  async fetchActivityLog(clear = false, systemOnly = false) {
    if (clear) {
      this.bgLog = [];
      await this.getJson("/activity-log?clear=1", 5000, "Erreur lecture.", false).catch(() => {});
      return { ok: true, entries: [] };
    }
    const params = systemOnly ? "?system_only=1" : "";
    const res = await this.getJson("/activity-log" + params, 5000, "Erreur lecture.", false);
    const srv = Array.isArray(res?.entries) ? res.entries : [];
    const merged = [...srv, ...this.bgLog]
      .sort((a, b) => String(a.ts).localeCompare(String(b.ts)))
      .slice(-100);
    return { ok: true, entries: merged };
  }

  /** Enregistre la configuration active dans chrome.storage.local. */
  async saveDiagConfig(msg) {
    const act = globalThis.GmcBgRouteActions;
    if (act?.saveDiagConfig) return act.saveDiagConfig(this.svc, msg);
    const cleanRoot = String(msg.savedRootDir || msg.rootDir || "").trim();
    const rootValue = cleanRoot === "." ? "" : cleanRoot;
    const rawPort = Number(msg.watcherPort);
    const portVal = Number.isInteger(rawPort) && rawPort >= 1024 && rawPort <= 65530
      ? rawPort
      : 18765;
    const data = {
      savedTestRunner: String(msg.testRunner || "").trim(),
      savedExtraArgs: String(msg.extraArgs || "").trim(),
      watcherPort: portVal,
      activeWatcherPort: portVal,
    };
    if (cleanRoot) {
      data.savedRootDir = rootValue;
      data.customRootDir = rootValue;
    }
    await chrome.storage.local.set(data);
    return { ok: true, state: await this.svc.checkStatus(true) };
  }

  /** Construit les routes d'activation, wakeup et projet. */
  _buildWakeupAndProjectRoutes(message, msgProj) {
    /** Mémorise le projet actif et rafraîchit l'état global. */
    const setProj = async () => {
      const p = String(message.project || "").trim();
      await chrome.storage.local.set({ activeWorkspaceProject: p });
      const state = await this.svc.checkStatus(true, p);
      return { ok: true, activeProject: state?.activeProject || p, state };
    };
    return {
      WAKEUP_WATCHER: async () => {
        const res = await this.svc.ensureWatcherReady(message.autoStart !== false);
        const state = res.ok ? await this.svc.checkStatus(true, msgProj) : null;
        return { ...res, state };
      },
      SET_EXTENSION_ENABLED: async () => {
        const enabled = message.enabled !== false;
        await chrome.storage.local.set({ gmcExtensionEnabled: enabled });
        if (enabled && typeof this.svc.ensureWatcherReady === "function") {
          this.svc.ensureWatcherReady(true).catch(() => {});
        }
        const state = await this.svc.checkStatus(true, msgProj);
        if (state) state.extensionEnabled = enabled;
        await this.svc.broadcastStateToTabs(state || { running: false, extensionEnabled: enabled });
        return { ok: true, enabled, state };
      },
      GET_STATUS: () => this.svc.checkStatus(false, msgProj),
      REFRESH_STATUS: () => this.svc.checkStatus(
        message.forceBroadcast !== false, msgProj, Boolean(message.softRefresh)
      ),
      SET_ACTIVE_PROJECT: setProj,
      SET_PROJECT: setProj,
    };
  }

  /** Construit les routes de cycle de vie, logs et dossiers workspace. */
  _buildSessionRoutes(message, msgProj) {
    return {
      ...this._buildWakeupAndProjectRoutes(message, msgProj),
      START_WATCHER: () => {
        this.pushLocalEvent("START", "Réveil du service demandé");
        return this.svc.startWatcher(message.targetDir || ".", message.extraArgs, 0);
      },
      STOP_WATCHER: () => {
        this.pushLocalEvent("STOP", "Arrêt du service demandé");
        return this.svc.stopWatcher();
      },
      LOG_LOCAL_EVENT: async () => {
        this.pushLocalEvent(message.category || "ERR", message.message || "");
        return { ok: true };
      },
      GET_ACTIVITY_LOG: () => this.fetchActivityLog(
        Boolean(message.clear), Boolean(message.systemOnly)
      ),
      SAVE_DIAG_CONFIG: () => this.saveDiagConfig(message),
      LIST_WORKSPACE_PROJECTS: () => this.getWithProject(
        "/workspace-projects", msgProj
      ),
    };
  }

  /** Route les messages provenant de la popup et des content scripts. */
  handleMessage(message, sendResponse) {
    if (!message) return false;
    const rawProj = typeof message.project === "string" ? message.project : "";
    const msgProj = rawProj.trim() || null;
    const files = globalThis.GmcBgRouteFiles;
    const actions = globalThis.GmcBgRouteActions;
    const routes = {
      ...this._buildSessionRoutes(message, msgProj),
      ...(files ? files.buildFileErrorRoutes(this, message, msgProj) : {}),
      ...(files ? files.buildFileProtectionRoutes(this, message, msgProj) : {}),
      ...(actions ? actions.buildExportAndBuildRoutes(this, message, msgProj) : {}),
      ...(actions ? actions.buildGitAndTestRoutes(this, message, msgProj) : {}),
    };
    if (!routes[message.type]) return false;
    routes[message.type]().then(sendResponse);
    return true;
  }
}

globalThis.GmcBgMessageRouter = GmcBgMessageRouter;

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Assistant de requêtes HTTP authentifiées et de routage des messages.
 */
class GmcBgMessageRouter {
  /** Initialise le routeur avec le service principal et le journal local. */
  constructor(service) {
    this.svc = service;
    this.bgLog = [];
  }

  /** Ajoute une entrée horodatée au journal local de l'extension. */
  pushLocalEvent(cat, msg) {
    const ts = new Date().toTimeString().slice(0, 8);
    this.bgLog.push({ ts, category: `EXT:${cat}`, message: String(msg || "") });
    if (this.bgLog.length > 80) {
      this.bgLog.shift();
    }
  }

  /** Resynchronise le jeton API depuis l'hôte natif sur décalage. */
  async resyncApiToken(currentToken) {
    if (globalThis.GmcBgRouteFiles) {
      return globalThis.GmcBgRouteFiles.resyncApiToken(this, currentToken);
    }
    return null;
  }

  /** Exécute une requête HTTP locale avec resynchronisation sur HTTP 401. */
  async fetchWithTokenFallback(url, options, apiToken) {
    if (globalThis.GmcBgRouteFiles) {
      return globalThis.GmcBgRouteFiles.fetchWithTokenFallback(
        this, url, options, apiToken
      );
    }
    const auth = apiToken ? { "X-Watcher-Token": apiToken } : {};
    return fetch(url, {
      ...options,
      headers: { ...(options?.headers || {}), ...auth },
    });
  }
  /** Exécute une requête POST JSON authentifiée vers le serveur local. */
  async postJson(
    endpoint, bodyObj, timeoutMs = 15000, errFallback = "Erreur serveur."
  ) {
    try {
      const tok = await this.svc.getApiToken();
      const opts = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyObj),
        signal: AbortSignal.timeout(timeoutMs),
      };
      const res = await this.fetchWithTokenFallback(
        this.svc.BASE_URL + endpoint, opts, tok
      );
      return await res.json();
    } catch (err) {
      const detail = err?.message || "réseau";
      return { ok: false, error: `${errFallback} (${detail})` };
    }
  }

  /** Exécute une requête GET JSON authentifiée vers le serveur local. */
  async getJson(endpoint, timeoutMs = 10000, errFallback = "Erreur lecture.") {
    try {
      const tok = await this.svc.getApiToken();
      const opts = { signal: AbortSignal.timeout(timeoutMs), cache: "no-store" };
      const res = await this.fetchWithTokenFallback(
        this.svc.BASE_URL + endpoint, opts, tok
      );
      return await res.json();
    } catch (_err) {
      return { ok: false, error: errFallback };
    }
  }

  /** Exécute une requête GET avec le paramètre ?project= du projet actif. */
  async getWithProject(path, explicitProject = null) {
    const proj = await this.svc.getActiveProject(explicitProject);
    return this.getJson(this.svc.appendProjectQuery(path, proj), 15000);
  }

  /** Exécute une requête POST JSON incluant le projet actif dans le corps. */
  async postWithProject(path, body, timeoutMs, errMsg, explicitProject = null) {
    const proj = await this.svc.getActiveProject(explicitProject);
    return this.postJson(path, { ...body, project: proj }, timeoutMs, errMsg);
  }
  /** Construit la charge utile JSON des requêtes d'exécution de tests. */
  async buildTestRequestBody(
    failedTests = [], extraArgs = [], explicitProject = null
  ) {
    if (globalThis.GmcBgRouteActions) {
      return globalThis.GmcBgRouteActions.buildTestRequestBody(
        this.svc, failedTests, extraArgs, explicitProject
      );
    }
    const stored = await chrome.storage.local.get(
      ["savedTestRunner", "activeWorkspaceProject"]
    );
    const proj = await this.svc.getActiveProject(
      explicitProject ?? stored.activeWorkspaceProject
    );
    const body = {
      test_runner: (stored.savedTestRunner || "").trim(),
      project: proj,
    };
    if (Array.isArray(failedTests) && failedTests.length > 0) {
      body.failed_tests = failedTests;
    }
    if (Array.isArray(extraArgs) && extraArgs.length > 0) {
      body.extra_args = extraArgs;
    }
    return body;
  }

  /** Récupère les arguments CLI du script de tests actif. */
  async getTestRunnerArgs(explicitProject = null) {
    const body = await this.buildTestRequestBody([], [], explicitProject);
    const params = [
      body.test_runner && "test_runner=" + encodeURIComponent(body.test_runner),
      body.project && "project=" + encodeURIComponent(body.project),
    ].filter(Boolean);
    const q = params.length ? "?" + params.join("&") : "";
    return this.getJson("/test-runner-args" + q, 6000);
  }

  /** Exécute les tests et insère le rapport dans l'onglet actif. */
  async runTests(
    injectIntoActiveTab = true, failedTests = [],
    extraArgs = [], explicitProject = null
  ) {
    if (globalThis.GmcBgRouteActions) {
      return globalThis.GmcBgRouteActions.runTests(
        this, injectIntoActiveTab, failedTests, extraArgs, explicitProject
      );
    }
    const body = await this.buildTestRequestBody(
      failedTests, extraArgs, explicitProject
    );
    return this.postJson("/run-tests", body, 185000);
  }

  /** Fusionne les erreurs techniques et locales du journal d'activité. */
  async fetchActivityLog(clear = false, systemOnly = false) {
    if (globalThis.GmcBgRouteActions) {
      return globalThis.GmcBgRouteActions.fetchActivityLog(
        this, clear, systemOnly
      );
    }
    return { ok: true, entries: this.bgLog };
  }
  /** Enregistre la configuration active dans chrome.storage.local. */
  async saveDiagConfig(msg) {
    if (globalThis.GmcBgRouteActions) {
      return globalThis.GmcBgRouteActions.saveDiagConfig(this.svc, msg);
    }
    const cleanRoot = String(msg.savedRootDir || msg.rootDir || "").trim();
    const rootValue = cleanRoot === "." ? "" : cleanRoot;
    const rawT = msg.browserCloseTimeoutSec;
    const timeoutVal = Number.isFinite(Number(rawT))
      ? Math.max(0, Number(rawT))
      : 60;
    const data = {
      savedTestRunner: String(msg.testRunner || "").trim(),
      savedExtraArgs: String(msg.extraArgs || "").trim(),
      browserCloseTimeoutSec: timeoutVal,
    };
    if (cleanRoot) {
      data.savedRootDir = rootValue;
      data.customRootDir = rootValue;
    }
    await chrome.storage.local.set(data);
    return { ok: true, state: await this.svc.checkStatus(true) };
  }

  /** Construit les routes de statut, projet et cycle de vie watcher. */
  _buildSessionRoutes(message, msgProj) {
    /** Mémorise le projet actif et rafraîchit l'état global. */
    const setProj = async () => {
      const activeWorkspaceProject = String(message.project || "").trim();
      await chrome.storage.local.set({ activeWorkspaceProject });
      return this.svc.checkStatus(true, msgProj);
    };
    return {
      GET_STATUS: () => this.svc.checkStatus(false, msgProj),
      REFRESH_STATUS: () => this.svc.checkStatus(
        true, msgProj, Boolean(message.softRefresh)
      ),
      SET_ACTIVE_PROJECT: setProj,
      SET_PROJECT: setProj,
      START_WATCHER: () => {
        this.pushLocalEvent("START", "Démarrage demandé");
        return this.svc.startWatcher(
          message.targetDir || ".", message.extraArgs, message.browserCloseTimeoutSec
        );
      },
      STOP_WATCHER: () => {
        this.pushLocalEvent("STOP", "Arrêt demandé");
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
      LIST_WORKSPACE_PROJECTS: () => this.getJson("/workspace-projects", 6000),
      LIST_WORKSPACE_FOLDERS: () => (
        this.svc.nativeHelper
          ? this.svc.nativeHelper.listWorkspaceFolders(message.rootDir)
          : Promise.resolve({ ok: false, folders: [] })
      ),
    };
  }

  /** Route les messages provenant de la popup et des content scripts. */
  handleMessage(message, sendResponse) {
    if (!message) return false;
    const msgProj = typeof message.project === "string" ? message.project : null;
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

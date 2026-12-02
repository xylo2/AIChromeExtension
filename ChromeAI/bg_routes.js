// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Assistant de requêtes HTTP et de routage des messages pour le Service Worker.
 */
class BgMessageRouter {
  /** Initialise le routeur avec la référence au service principal. */
  constructor(service) {
    this.svc = service;
  }

  /** Exécute une requête POST JSON authentifiée vers le serveur local. */
  async postJson(endpoint, bodyObj, timeoutMs = 15000, errFallback = "Erreur serveur.") {
    try {
      const tok = await this.svc.getApiToken();
      const opts = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyObj),
        signal: AbortSignal.timeout(timeoutMs)
      };
      const res = await this.svc.fetchWithTokenFallback(this.svc.BASE_URL + endpoint, opts, tok);
      return await res.json();
    } catch (err) {
      return { ok: false, error: errFallback + " (" + (err?.message || "réseau") + ")" };
    }
  }

  /** Exécute une requête GET JSON authentifiée vers le serveur local. */
  async getJson(endpoint, timeoutMs = 10000, errFallback = "Erreur lecture.") {
    try {
      const tok = await this.svc.getApiToken();
      const opts = { signal: AbortSignal.timeout(timeoutMs), cache: "no-store" };
      const res = await this.svc.fetchWithTokenFallback(this.svc.BASE_URL + endpoint, opts, tok);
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

  /** Route les messages provenant de la popup et des content scripts. */
  handleMessage(message, sendResponse) {
    if (!message) return false;
    const enc = encodeURIComponent;
    const subList = Array.isArray(message.subpaths) ? message.subpaths : [];
    const subQuery = subList.length ? "?subpaths=" + enc(subList.join(",")) : "";
    const msgProj = typeof message.project === "string" ? message.project : null;
    const routes = {
      REFRESH_STATUS: () => this.svc.checkStatus(true),
      SET_ACTIVE_PROJECT: async () => {
        await chrome.storage.local.set({ activeWorkspaceProject: String(message.project || "").trim() });
        return this.svc.checkStatus(true);
      },
      START_WATCHER: () => this.svc.startWatcher(".", message.extraArgs),
      STOP_WATCHER: () => this.svc.stopWatcher(),
      LIST_WORKSPACE_PROJECTS: () => this.getJson("/workspace-projects", 6000, "Projets indisponibles."),
      LIST_WORKSPACE_FOLDERS: () => (this.svc.nativeHelper ? this.svc.nativeHelper.listWorkspaceFolders(message.rootDir) : Promise.resolve({ ok: false, folders: [] })),
      GET_TODO_FILE: () => this.getWithProject("/todo-file", msgProj),
      GET_TEST_RUNNER_ARGS: () => this.svc.getTestRunnerArgs(),
      BUILD_PACKAGE: () => this.postWithProject("/build-package", {}, 185000, "Erreur build_package.py", msgProj),
      START_BUILD_PACKAGE: () => this.postWithProject("/build-package-start", {}, 10000, "Démarrage build KO.", msgProj),
      POLL_BUILD_STREAM: () => this.getJson("/build-stream?offset=" + Number(message.offset || 0), 5000, "Flux KO."),
      STOP_BUILD_PACKAGE: () => this.postJson("/build-package-stop", {}, 8000, "Arrêt build KO."),
      GET_SYNTAX_ERROR: () => this.getJson("/last-syntax-error", 5000, "Erreur syntaxe indisponible."),
      READ_SAVED_FILE: () => this.getJson("/read-file?header=" + enc(message.header || ""), 5000, "Lecture KO."),
      EXPORT_FOLDERS: () => this.getWithProject("/export-folders", msgProj),
      EXPORT_PREVIEW: () => this.getWithProject("/export-preview" + subQuery, msgProj),
      EXPORT_PROJECT: () => this.postWithProject("/export-project", { mode: message.mode || "full", subpaths: subList }, 65000, "Erreur export.", msgProj),
      GIT_STATUS: () => this.getWithProject("/git-status", msgProj),
      GIT_DIFF_SELECTED: () => this.postWithProject("/git-diff", { files: Array.isArray(message.files) ? message.files : [] }, 25000, "Erreur diff.", msgProj),
      GIT_COMMIT: () => this.postWithProject("/git-commit", { action: "commit", message: message.message || "", files: Array.isArray(message.files) ? message.files : [] }, 30000, "Erreur commit.", msgProj),
      POLL_TEST_STREAM: () => this.getJson("/test-stream?offset=" + Number(message.offset || 0), 5000, "Flux KO."),
      STOP_PROJECT_TESTS: () => this.postJson("/run-tests-stop", {}, 8000, "Arrêt tests KO."),
      RUN_PROJECT_TESTS: () => this.svc.runTests(message.injectIntoActiveTab !== false, message.failedTests || [], message.extraArgs || []),
      START_PROJECT_TESTS: () => this.svc.startProjectTests(message.failedTests, message.extraArgs),
      GIT_PUSH: () => this.postWithProject("/git-push", { remote: message.remote || "origin", branch: message.branch || "HEAD" }, 65000, "Erreur git push.", msgProj)
    };
    if (!routes[message.type]) return false;
    routes[message.type]().then(sendResponse);
    return true;
  }
}
globalThis.GmcBgMessageRouter = BgMessageRouter;

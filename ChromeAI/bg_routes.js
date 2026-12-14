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
    if (this.bgLog.length > 80) this.bgLog.shift();
  }

  /** Resynchronise le jeton API depuis l'hôte natif sur décalage. */
  async resyncApiToken(currentToken) {
    const helper = this.svc.nativeHelper;
    if (!helper || typeof helper.fetchSessionToken !== "function") return null;
    const nativeTok = await helper.fetchSessionToken();
    if (nativeTok === null || nativeTok === currentToken) return null;
    if (nativeTok) {
      await chrome.storage.local.set({ watcherApiToken: nativeTok });
    } else {
      await chrome.storage.local.remove("watcherApiToken");
    }
    return nativeTok;
  }

  /** Exécute une requête HTTP locale avec resynchronisation sur HTTP 401. */
  async fetchWithTokenFallback(url, options, apiToken) {
    /** Envoie la requête HTTP munie du jeton fourni. */
    const sendWith = (tok) => fetch(url, {
      ...options,
      headers: {
        ...(options?.headers || {}),
        ...(tok ? { "X-Watcher-Token": tok } : {})
      }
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
  /** Exécute une requête POST JSON authentifiée vers le serveur local. */
  async postJson(
    endpoint,
    bodyObj,
    timeoutMs = 15000,
    errFallback = "Erreur serveur."
  ) {
    try {
      const tok = await this.svc.getApiToken();
      const opts = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyObj),
        signal: AbortSignal.timeout(timeoutMs)
      };
      const url = this.svc.BASE_URL + endpoint;
      const res = await this.fetchWithTokenFallback(url, opts, tok);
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
      const url = this.svc.BASE_URL + endpoint;
      const res = await this.fetchWithTokenFallback(url, opts, tok);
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
    failedTests = [],
    extraArgs = [],
    explicitProject = null
  ) {
    const keys = ["savedTestRunner", "activeWorkspaceProject"];
    const stored = await chrome.storage.local.get(keys);
    const proj = await this.svc.getActiveProject(
      explicitProject ?? stored.activeWorkspaceProject
    );
    const body = {
      test_runner: (stored.savedTestRunner || "").trim(),
      project: proj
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
      body.project && "project=" + encodeURIComponent(body.project)
    ].filter(Boolean);
    const q = params.length ? "?" + params.join("&") : "";
    return this.getJson("/test-runner-args" + q, 6000);
  }

  /** Exécute les tests et insère le rapport dans l'onglet actif. */
  async runTests(
    injectIntoActiveTab = true,
    failedTests = [],
    extraArgs = [],
    explicitProject = null
  ) {
    const body = await this.buildTestRequestBody(
      failedTests,
      extraArgs,
      explicitProject
    );
    const result = await this.postJson("/run-tests", body, 185000);
    if (result?.ok && result.output && injectIntoActiveTab) {
      const tabs = await chrome.tabs.query({
        active: true,
        currentWindow: true
      });
      const activeTab = tabs?.at(0);
      if (activeTab?.id) {
        try {
          const msg = {
            type: "INSERT_TEST_RESULT",
            output: result.output,
            passed: Boolean(result.passed)
          };
          const reply = await chrome.tabs.sendMessage(activeTab.id, msg);
          result.insertedInPage = Boolean(reply?.inserted);
        } catch (_err) {
          result.insertedInPage = false;
        }
      }
    }
    return result;
  }

  /** Fusionne les erreurs techniques et locales du journal d'activité. */
  async fetchActivityLog(clear = false, systemOnly = false) {
    if (clear) this.bgLog = [];
    const params = [
      clear && "clear=1",
      systemOnly && "system_only=1"
    ].filter(Boolean);
    const q = params.length > 0 ? "?" + params.join("&") : "";
    const res = await this.getJson("/activity-log" + q, 5000);
    const srv = Array.isArray(res?.entries) ? res.entries : [];
    const merged = [...srv, ...this.bgLog]
      .sort((a, b) => String(a.ts).localeCompare(String(b.ts)))
      .slice(-100);
    return { ok: true, entries: merged };
  }
  /** Enregistre la configuration active dans chrome.storage.local. */
  async saveDiagConfig(msg) {
    const cleanRoot = String(msg.savedRootDir || msg.rootDir || "").trim();
    const rootValue = cleanRoot === "." ? "" : cleanRoot;
    const rawTimeout = msg.browserCloseTimeoutSec;
    const validNum = rawTimeout !== undefined
      && rawTimeout !== null
      && Number.isFinite(Number(rawTimeout));
    const timeoutVal = validNum ? Math.max(0, Number(rawTimeout)) : 60;
    const rootUpdates = cleanRoot
      ? { savedRootDir: rootValue, customRootDir: rootValue }
      : {};
    const updates = {
      ...rootUpdates,
      savedTestRunner: String(msg.testRunner || "").trim(),
      savedExtraArgs: String(msg.extraArgs || "").trim(),
      browserCloseTimeoutSec: timeoutVal
    };
    await chrome.storage.local.set(updates);
    return { ok: true, state: await this.svc.checkStatus(true) };
  }

  /** Construit les routes liées au projet, aux fichiers et aux erreurs. */
  buildCoreRoutes(message, msgProj) {
    const enc = encodeURIComponent;
    const hasFile = typeof message.file === "string" && message.file.trim();
    const todoFile = hasFile ? "?file=" + enc(message.file.trim()) : "";
    const subjVal = String(message.file || message.subject || "");
    const onlySubj = String(message.subject || "");
    return {
      GET_STATUS: () => this.svc.checkStatus(false, msgProj),
      REFRESH_STATUS: () => this.svc.checkStatus(true, msgProj),
      SET_ACTIVE_PROJECT: async () => {
        const activeWorkspaceProject = String(message.project || "").trim();
        await chrome.storage.local.set({ activeWorkspaceProject });
        return this.svc.checkStatus(true, msgProj);
      },
      SET_PROJECT: async () => {
        const activeWorkspaceProject = String(message.project || "").trim();
        await chrome.storage.local.set({ activeWorkspaceProject });
        return this.svc.checkStatus(true, msgProj);
      },
      START_WATCHER: () => {
        this.pushLocalEvent("START", "Démarrage demandé");
        return this.svc.startWatcher(
          message.targetDir || ".",
          message.extraArgs,
          message.browserCloseTimeoutSec
        );
      },
      STOP_WATCHER: () => {
        this.pushLocalEvent("STOP", "Arrêt demandé");
        return this.svc.stopWatcher();
      },
      GET_ACTIVITY_LOG: () => this.fetchActivityLog(
        Boolean(message.clear),
        Boolean(message.systemOnly)
      ),
      SAVE_DIAG_CONFIG: () => this.saveDiagConfig(message),
      LIST_WORKSPACE_PROJECTS: () => this.getJson(
        "/workspace-projects",
        6000,
        "Projets indisponibles."
      ),
      LIST_WORKSPACE_FOLDERS: () => (
        this.svc.nativeHelper
          ? this.svc.nativeHelper.listWorkspaceFolders(message.rootDir)
          : Promise.resolve({ ok: false, folders: [] })
      ),
      GET_PROMPT_TEMPLATES: () => this.getWithProject(
        "/prompt-templates",
        msgProj
      ),
      GET_TODO_FILE: () => this.getWithProject("/todo-file" + todoFile, msgProj),
      SAVE_TODO_FILE: () => {
        const extraFile = message.file
          ? { file: String(message.file).trim() }
          : {};
        const body = { content: String(message.content || ""), ...extraFile };
        return this.postWithProject(
          "/todo-file",
          body,
          10000,
          "Erreur sauvegarde TODO.",
          msgProj
        );
      },
      GET_SYNTAX_ERROR: () => this.getJson(
        "/last-syntax-error",
        5000,
        "Erreur syntaxe indisponible."
      ),
      GET_PATH_ERROR: () => this.getJson(
        "/last-path-error",
        5000,
        "Erreur emplacement indisponible."
      ),
      GET_HEADER_ERROR: () => this.getJson(
        "/last-header-error",
        5000,
        "Erreur en-tête indisponible."
      ),
      GET_FILE_PREV_DIFF: () => this.getJson(
        "/diff-file-prev?file=" + enc(subjVal),
        5000,
        "Diff .prev indisponible."
      ),
      RESTORE_FILE_PREV: () => this.postJson(
        "/restore-file-prev",
        { file: subjVal },
        5000,
        "Restauration .prev KO."
      ),
      TOGGLE_FILE_LOCK: () => this.postJson(
        "/toggle-file-lock",
        { file: subjVal },
        5000,
        "Verrouillage KO."
      ),
      PROCESS_CLIPBOARD_DIRECT: () => this.postJson(
        "/process-clipboard",
        { text: String(message.text || "") },
        6000,
        "Assemblage direct KO."
      ),
      RESET_FILE_EVENT: () => this.postJson(
        "/reset-file-event",
        { subject: onlySubj },
        5000,
        "Réinitialisation KO."
      ),
      IGNORE_FILE_EVENT: () => this.postJson(
        "/ignore-file-event",
        { subject: onlySubj },
        5000,
        "Ignorer KO."
      ),
      READ_SAVED_FILE: () => this.getJson(
        "/read-file?header=" + enc(message.header || ""),
        5000,
        "Lecture KO."
      ),
      RESOLVE_REQUESTED_FILES: () => this.postWithProject(
        "/resolve-requested-files",
        {
          paths: Array.isArray(message.paths) ? message.paths : [],
          include_tests: Boolean(message.includeTests)
        },
        10000,
        "Résolution fichiers KO.",
        msgProj
      )
    };
  }

  /** Construit les routes liées à l'export, Git, aux tests et au build. */
  buildWorkflowRoutes(message, msgProj) {
    const enc = encodeURIComponent;
    const subList = Array.isArray(message.subpaths) ? message.subpaths : [];
    const hasExtras = Array.isArray(message.extras);
    const prevParams = [
      subList.length && "subpaths=" + enc(subList.join(",")),
      hasExtras && "extras=" + enc(message.extras.join(","))
    ].filter(Boolean);
    const prevQuery = prevParams.length ? "?" + prevParams.join("&") : "";
    const extraObj = hasExtras ? { extras: message.extras } : {};
    const exportBody = {
      mode: message.mode || "full",
      subpaths: subList,
      ...extraObj
    };
    const fileList = Array.isArray(message.files) ? message.files : [];
    const streamOff = Number(message.offset || 0);
    return {
      GET_TEST_RUNNER_ARGS: () => this.getTestRunnerArgs(msgProj),
      BUILD_PACKAGE: () => this.postWithProject(
        "/build-package",
        {},
        185000,
        "Erreur build_package.py",
        msgProj
      ),
      START_BUILD_PACKAGE: () => this.postWithProject(
        "/build-package-start",
        {},
        10000,
        "Démarrage build KO.",
        msgProj
      ),
      POLL_BUILD_STREAM: () => this.getJson(
        this.svc.appendProjectQuery(
          "/build-stream?offset=" + streamOff,
          msgProj || ""
        ),
        5000,
        "Flux KO."
      ),
      STOP_BUILD_PACKAGE: () => this.postWithProject(
        "/build-package-stop",
        {},
        8000,
        "Arrêt build KO.",
        msgProj
      ),
      EXPORT_FOLDERS: () => this.getWithProject("/export-folders", msgProj),
      EXPORT_PREVIEW: () => this.getWithProject(
        "/export-preview" + prevQuery,
        msgProj
      ),
      EXPORT_PROJECT: () => this.postWithProject(
        "/export-project",
        exportBody,
        65000,
        "Erreur export.",
        msgProj
      ),
      GIT_STATUS: () => this.getWithProject("/git-status", msgProj),
      GIT_DIFF_SELECTED: () => this.postWithProject(
        "/git-diff",
        { files: fileList },
        25000,
        "Erreur diff.",
        msgProj
      ),
      GIT_COMMIT_CONTEXT: () => this.postWithProject(
        "/git-commit-context",
        { files: fileList },
        25000,
        "Erreur contexte commit.",
        msgProj
      ),
      GIT_REPAIR_AND_READ: () => this.postWithProject(
        "/git-repair-and-read",
        { files: fileList },
        20000,
        "Erreur réparation URLs.",
        msgProj
      ),
      GIT_COMMIT: () => this.postWithProject(
        "/git-commit",
        { action: "commit", message: message.message || "", files: fileList },
        30000,
        "Erreur commit.",
        msgProj
      ),
      POLL_TEST_STREAM: () => this.getJson(
        this.svc.appendProjectQuery(
          "/test-stream?offset=" + streamOff,
          msgProj || ""
        ),
        5000,
        "Flux KO."
      ),
      STOP_PROJECT_TESTS: () => this.postWithProject(
        "/run-tests-stop",
        {},
        8000,
        "Arrêt tests KO.",
        msgProj
      ),
      RUN_PROJECT_TESTS: () => this.runTests(
        message.injectIntoActiveTab !== false,
        message.failedTests || [],
        message.extraArgs || [],
        msgProj
      ),
      START_PROJECT_TESTS: async () => this.postJson(
        "/run-tests-start",
        await this.buildTestRequestBody(
          message.failedTests,
          message.extraArgs,
          msgProj
        ),
        10000
      ),
      GIT_PUSH: () => this.postWithProject(
        "/git-push",
        { remote: message.remote || "origin", branch: message.branch || "HEAD" },
        65000,
        "Erreur git push.",
        msgProj
      ),
      JOURNAL_ENTRY: () => this.postWithProject(
        "/journal-entry",
        { entry: message.entry || "" },
        15000,
        "Erreur insertion journal.",
        msgProj
      )
    };
  }

  /** Route les messages provenant de la popup et des content scripts. */
  handleMessage(message, sendResponse) {
    if (!message) return false;
    const msgProj = typeof message.project === "string"
      ? message.project
      : null;
    const routes = {
      ...this.buildCoreRoutes(message, msgProj),
      ...this.buildWorkflowRoutes(message, msgProj)
    };
    if (!routes[message.type]) return false;
    routes[message.type]().then(sendResponse);
    return true;
  }
}
globalThis.GmcBgMessageRouter = GmcBgMessageRouter;

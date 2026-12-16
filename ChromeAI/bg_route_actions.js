// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Construction des routes export, build, Git, tests et diagnostic. */
class GmcBgRouteActions {
  /** Construit la charge utile JSON des requêtes de tests. */
  static async buildTestRequestBody(
    svc, failedTests = [], extraArgs = [], explicitProject = null
  ) {
    const stored = await chrome.storage.local.get(
      ["savedTestRunner", "activeWorkspaceProject"]
    );
    const proj = await svc.getActiveProject(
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

  /** Exécute les tests et insère le rapport dans l'onglet actif. */
  static async runTests(
    router, injectIntoActiveTab = true,
    failedTests = [], extraArgs = [], explicitProject = null
  ) {
    const body = await GmcBgRouteActions.buildTestRequestBody(
      router.svc, failedTests, extraArgs, explicitProject
    );
    const result = await router.postJson("/run-tests", body, 185000);
    if (!result?.ok || !result.output || !injectIntoActiveTab) {
      return result;
    }
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = tabs?.at(0);
    if (!activeTab?.id) {
      return result;
    }
    try {
      const msg = {
        type: "INSERT_TEST_RESULT",
        output: result.output,
        passed: Boolean(result.passed),
      };
      const reply = await chrome.tabs.sendMessage(activeTab.id, msg);
      result.insertedInPage = Boolean(reply?.inserted);
    } catch (_err) {
      result.insertedInPage = false;
    }
    return result;
  }
  /** Enregistre la configuration active dans chrome.storage.local. */
  static async saveDiagConfig(svc, msg) {
    const cleanRoot = String(msg.savedRootDir || msg.rootDir || "").trim();
    const rootValue = cleanRoot === "." ? "" : cleanRoot;
    const rawPort = Number(msg.watcherPort);
    const portVal = Number.isInteger(rawPort) && rawPort >= 1024 && rawPort <= 65530
      ? rawPort
      : 18765;
    const payload = {
      savedTestRunner: String(msg.testRunner || "").trim(),
      savedExtraArgs: String(msg.extraArgs || "").trim(),
      watcherPort: portVal,
      activeWatcherPort: portVal,
    };
    if (cleanRoot) {
      payload.savedRootDir = rootValue;
      payload.customRootDir = rootValue;
    }
    await chrome.storage.local.set(payload);
    svc.activePort = portVal;
    svc.BASE_URL = `http://${svc.HOST_LOOPBACK}:${portVal}`;
    return { ok: true, state: await svc.checkStatus(true) };
  }

  /** Construit les routes d'export et de génération de package. */
  static buildExportAndBuildRoutes(router, message, msgProj) {
    const enc = encodeURIComponent;
    const subList = Array.isArray(message.subpaths) ? message.subpaths : [];
    const hasExtras = Array.isArray(message.extras);
    const prevParams = [
      subList.length && "subpaths=" + enc(subList.join(",")),
      hasExtras && "extras=" + enc(message.extras.join(",")),
    ].filter(Boolean);
    const prevQuery = prevParams.length ? "?" + prevParams.join("&") : "";
    const streamOff = Number(message.offset || 0);
    const streamUrl = router.svc.appendProjectQuery(
      "/build-stream?offset=" + streamOff, msgProj || ""
    );
    const exportBody = { mode: message.mode || "full", subpaths: subList };
    if (hasExtras) {
      exportBody.extras = message.extras;
    }
    return {
      BUILD_PACKAGE: () => router.postWithProject(
        "/build-package", {}, 185000, "Erreur build_package.py", msgProj
      ),
      START_BUILD_PACKAGE: () => router.postWithProject(
        "/build-package-start", {}, 10000, "Démarrage build KO.", msgProj
      ),
      POLL_BUILD_STREAM: () => router.getJson(streamUrl, 5000, "Flux KO."),
      STOP_BUILD_PACKAGE: () => router.postWithProject(
        "/build-package-stop", {}, 8000, "Arrêt build KO.", msgProj
      ),
      EXPORT_FOLDERS: () => router.getWithProject("/export-folders", msgProj),
      EXPORT_PREVIEW: () => router.getWithProject("/export-preview" + prevQuery, msgProj),
      EXPORT_PROJECT: () => router.postWithProject(
        "/export-project", exportBody, 65000, "Erreur export.", msgProj
      ),
    };
  }

  /** Fusionne les erreurs techniques et locales du journal d'activité. */
  static async fetchActivityLog(router, clear = false, systemOnly = false) {
    if (clear) {
      router.bgLog = [];
    }
    const params = [
      clear && "clear=1",
      systemOnly && "system_only=1",
    ].filter(Boolean);
    const q = params.length > 0 ? "?" + params.join("&") : "";
    const res = await router.getJson("/activity-log" + q, 5000);
    const srv = Array.isArray(res?.entries) ? res.entries : [];
    const merged = [...srv, ...router.bgLog]
      .sort((a, b) => String(a.ts).localeCompare(String(b.ts)))
      .slice(-100);
    return { ok: true, entries: merged };
  }

  /** Construit les routes Git, tests et journal d'activité. */
  static buildGitAndTestRoutes(router, message, msgProj) {
    const fileList = Array.isArray(message.files) ? message.files : [];
    const streamOff = Number(message.offset || 0);
    const testStreamUrl = router.svc.appendProjectQuery(
      "/test-stream?offset=" + streamOff, msgProj || ""
    );
    const commitBody = {
      action: "commit",
      message: message.message || "",
      files: fileList,
    };
    const pushBody = {
      remote: message.remote || "origin",
      branch: message.branch || "HEAD",
    };
    return {
      GET_TEST_RUNNER_ARGS: () => router.getTestRunnerArgs(msgProj),
      GIT_STATUS: () => router.getWithProject("/git-status", msgProj),
      GIT_DIFF_SELECTED: () => router.postWithProject(
        "/git-diff", { files: fileList }, 25000, "Erreur diff.", msgProj
      ),
      GIT_COMMIT_CONTEXT: () => router.postWithProject(
        "/git-commit-context", { files: fileList }, 25000, "Erreur contexte commit.", msgProj
      ),
      GIT_REPAIR_AND_READ: () => router.postWithProject(
        "/git-repair-and-read", { files: fileList }, 20000, "Erreur réparation URLs.", msgProj
      ),
      GIT_COMMIT: () => router.postWithProject(
        "/git-commit", commitBody, 30000, "Erreur commit.", msgProj
      ),
      POLL_TEST_STREAM: () => router.getJson(testStreamUrl, 5000, "Flux KO."),
      STOP_PROJECT_TESTS: () => router.postWithProject(
        "/run-tests-stop", {}, 8000, "Arrêt tests KO.", msgProj
      ),
      RUN_PROJECT_TESTS: () => router.runTests(
        message.injectIntoActiveTab !== false,
        message.failedTests || [],
        message.extraArgs || [],
        msgProj
      ),
      START_PROJECT_TESTS: async () => router.postJson(
        "/run-tests-start",
        await router.buildTestRequestBody(message.failedTests, message.extraArgs, msgProj),
        10000
      ),
      GIT_PUSH: () => router.postWithProject(
        "/git-push", pushBody, 65000, "Erreur git push.", msgProj
      ),
      JOURNAL_ENTRY: () => router.postWithProject(
        "/journal-entry", { entry: message.entry || "" }, 15000, "Erreur insertion journal.", msgProj
      ),
    };
  }
}

globalThis.GmcBgRouteActions = GmcBgRouteActions;

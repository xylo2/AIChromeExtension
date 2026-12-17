// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXT_DIR = path.resolve(__dirname, "..");

/** Charge les modules TypeScript ChromeAI dans un bac à sable VM isolé. */
function loadModulesInSandbox(modulePaths) {
  const { document, body, createElement } = createDomEnvironment();
  const storageData = {};
  const sessionData = {};
  const sandbox = {
    window: { scrollX: 0, scrollY: 0, scrollTo() {} },
    document,
    navigator: { clipboard: { async writeText() {} } },
    sessionStorage: {
      getItem: (k) => (k in sessionData ? sessionData[k] : null),
      setItem: (k, v) => { sessionData[k] = String(v); }
    },
    chrome: {
      runtime: { id: "test-ext-id", lastError: null, sendMessage() {} },
      storage: {
        local: {
          get: async (k) => ({ [k]: storageData[k] }),
          set: (obj) => { Object.assign(storageData, obj); return Promise.resolve(); },
          remove: () => Promise.resolve()
        }
      }
    },
    setTimeout,
    clearTimeout
  };
  sandbox.window.window = sandbox.window;
  sandbox.window.document = document;
  vm.createContext(sandbox);
  const exportsMap = {};
  for (const rel of modulePaths) {
    Object.assign(exportsMap, runModuleInContext(path.join(EXT_DIR, rel), sandbox));
  }
  return { sandbox, exportsMap, document, body, createElement, storageData, sessionData };
}

test("3.88: anti-clignotement des capacités projet et absence de boucle REFRESH_STATUS", () => {
  const { exportsMap, createElement } = loadModulesInSandbox([
    "src/content/runtime/content_runtime_handlers.ts"
  ]);
  const Helper = exportsMap.ContentRuntimeHandlersHelper;
  let currentState = {
    running: true, activeProject: "tools",
    hasGit: true, hasTodo: true, hasRunTestsClip: true,
    hasBuildPackage: false, hasExporter: true
  };
  let refreshCalls = 0;
  const sel = createElement("select");
  sel.value = "tools";
  const cfg = {
    floatingBar: createElement("div"),
    els: {
      projectSelect: sel,
      statusPill: createElement("span"),
      todoBtn: createElement("button"),
      nextChunkBtn: createElement("button"),
      guidedBtn: createElement("button"),
      budgetPill: createElement("span")
    },
    isAlive: () => true,
    readTabProject: () => "tools",
    writeTabProject() {},
    getWatcherState: () => currentState,
    setWatcherState: (st) => { currentState = st; },
    getRefreshState: () => () => { refreshCalls += 1; },
    getHasInitialScanDone: () => true,
    setHasInitialScanDone() {},
    getLastDetectorProject: () => "tools",
    setLastDetectorProject() {},
    setStarting() {},
    canRequestCommitMsg: () => false,
    setGuidedActionId() {},
    syncWorkspaceProjects() {},
    resetWorkspaceProjects() {},
    testActions: { invalidateOnNewFiles() {} },
    composerUi: { mount() {}, resolveGuidedAction: () => null, groupEl: { remove() {} } },
    blockManager: { scan() {} },
    gitManager: { scanCommitBlocks() {} }
  };
  Helper.attachRuntimeHandlers(cfg);
  cfg.applyStateScopedToTab(currentState);
  for (let i = 0; i < 5; i += 1) {
    cfg.applyStateScopedToTab({
      running: true, activeProject: "",
      hasGit: false, hasTodo: false, hasRunTestsClip: false
    });
  }
  assert.equal(refreshCalls, 1);
  assert.equal(currentState.activeProject, "tools");
  assert.equal(currentState.hasGit, true);
  assert.equal(currentState.hasTodo, true);
});

test("3.88 & 3.86: sync GIT_COMMIT, bannière haute d'erreur et retour visuel ⏳ / ✅ / ❌", async () => {
  const sentMessages = [];
  const insertedPrompts = [];
  const { sandbox, exportsMap, document, body, createElement, storageData, sessionData } = loadModulesInSandbox([
    "src/content/git/git_commit_ui.ts",
    "src/content/git/git_commit_runner.ts"
  ]);
  sandbox.chrome.runtime.sendMessage = (payload, cb) => {
    sentMessages.push(payload);
    if (sentMessages.length === 1) {
      cb({ ok: false, error: "Tests navigateur E2E requis avant commit sur ChromeAI/" });
    } else {
      cb({ ok: true, output: "[main 1234567] fix" });
    }
  };
  const selEl = createElement("select");
  selEl.className = "gmc-project-select";
  selEl.value = "tools";
  body.appendChild(selEl);

  const ui = new exportsMap.GitCommitUiHelper({
    insertPrompt(txt, auto) { insertedPrompts.push({ txt, auto }); }
  });
  const mgr = {
    activeProject: "",
    uiHelper: ui,
    chat: ui.chat,
    lastValidatedFiles: ["ChromeAI/styles.css"],
    buildCommitMessageOnlyPrompt: () => "Génère le message de commit",
    extractCommitMessage: () => "fix(ChromeAI): bannière erreur",
    extractPushErrorSummary: (e) => e,
    attachPostCommitButtons() {}
  };
  const bar = createElement("div");
  const btn = createElement("button");
  await exportsMap.GitCommitRunnerHelper.runCommitClick(mgr, {}, bar, btn);

  assert.equal(sentMessages[0].type, "GIT_COMMIT");
  assert.equal(sentMessages[0].project, "tools");
  assert.equal(sessionData.gmcTabActiveProject, "tools");
  assert.equal(storageData.activeWorkspaceProject, "tools");

  const banner = document.querySelector(".gmc-git-top-banner");
  assert.ok(banner, "La bannière haute .gmc-git-top-banner doit être affichée");
  assert.ok(banner.children[1].textContent.includes("Tests navigateur E2E requis"));

  const btns = banner.children[0].children[1].children;
  const askAiBtn = btns.find((b) => b.textContent.includes("Envoyer à l'IA"));
  assert.ok(askAiBtn);
  askAiBtn.click();
  assert.equal(insertedPrompts.length, 1);

  await exportsMap.GitCommitRunnerHelper.runCommitClick(mgr, {}, bar, btn);
  assert.equal(document.querySelector(".gmc-git-top-banner"), null);

  const revalBtn = createElement("button");
  revalBtn.textContent = "🔄 Revalider la doc";
  let pendingCb = null;
  exportsMap.GitCommitRunnerHelper.requestCommitMessageWithContext(mgr, (_m, cb) => { pendingCb = cb; }, null, "tools", revalBtn);
  assert.equal(revalBtn.disabled, true);
  assert.equal(revalBtn.textContent, "⏳ Préparation...");
  assert.equal(revalBtn.classList.contains("state-running"), true);
  pendingCb({ ok: true, filename: "git_commit_context.txt", content: "" });
  assert.equal(revalBtn.disabled, false);
  assert.equal(revalBtn.textContent, "✅ Envoyé");
  assert.equal(revalBtn.classList.contains("state-pass"), true);
});

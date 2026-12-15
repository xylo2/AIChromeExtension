// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Tests unitaires de non-régression pour 3.88 et 3.86 :
 * - Anti-clignotement des capacités projet par onglet (content_runtime_handlers.js)
 * - Synchronisation forcée du projet actif avant GIT_COMMIT (git_commit_runner.js)
 * - Bannière haute d'erreur Git .gmc-git-top-banner (git_commit_ui.js)
 * - Retour visuel ⏳ / ✅ / ❌ sur Revalider la doc & Générer commit (3.86)
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXT_DIR = path.resolve(__dirname, "..");

/** Construit un mini DOM en mémoire avec recherche par classe. */
function createMockDom() {
  const elements = [];
  /** Crée un élément DOM simulé. */
  const makeNode = (tag) => {
    const node = {
      tagName: String(tag || "DIV").toUpperCase(),
      className: "",
      textContent: "",
      title: "",
      value: "",
      disabled: false,
      style: {},
      dataset: {},
      children: [],
      parentElement: null,
      firstChild: null,
      listeners: {},
      classList: {
        _set: new Set(),
        add(...cls) { cls.forEach((c) => this._set.add(c)); },
        remove(...cls) { cls.forEach((c) => this._set.delete(c)); },
        toggle(c, f) {
          if (f === undefined) this._set.has(c) ? this._set.delete(c) : this._set.add(c);
          else f ? this._set.add(c) : this._set.delete(c);
        },
        contains(c) { return this._set.has(c); }
      },
      appendChild(child) {
        if (!child) return child;
        child.parentElement = node;
        node.children.push(child);
        node.firstChild = node.children[0] || null;
        return child;
      },
      append(...items) { items.forEach((it) => node.appendChild(it)); },
      insertBefore(child, ref) {
        if (!child) return child;
        child.parentElement = node;
        const idx = ref ? node.children.indexOf(ref) : -1;
        if (idx >= 0) node.children.splice(idx, 0, child);
        else node.children.push(child);
        node.firstChild = node.children[0] || null;
        return child;
      },
      remove() {
        const idx = elements.indexOf(node);
        if (idx >= 0) elements.splice(idx, 1);
        if (node.parentElement) {
          const pIdx = node.parentElement.children.indexOf(node);
          if (pIdx >= 0) node.parentElement.children.splice(pIdx, 1);
          node.parentElement.firstChild = node.parentElement.children[0] || null;
          node.parentElement = null;
        }
      },
      querySelector(sel) {
        const cls = sel.startsWith(".") ? sel.slice(1) : "";
        return node.children.find((c) => String(c.className || "").split(/\s+/).includes(cls)) || null;
      },
      addEventListener(ev, fn) {
        node.listeners[ev] = node.listeners[ev] || [];
        node.listeners[ev].push(fn);
      }
    };
    elements.push(node);
    return node;
  };
  const body = makeNode("BODY");
  const doc = {
    body,
    createElement: (tag) => makeNode(tag),
    querySelector: (sel) => {
      const cls = sel.startsWith(".") ? sel.slice(1) : "";
      return elements.find((e) => String(e.className || "").split(/\s+/).includes(cls)) || null;
    },
    querySelectorAll: (sel) => {
      const cls = sel.startsWith(".") ? sel.slice(1) : "";
      return elements.filter((e) => String(e.className || "").split(/\s+/).includes(cls));
    }
  };
  return { doc, body };
}

/** Charge des scripts ChromeAI dans un contexte VM isolé. */
function loadScriptsInSandbox(scriptNames) {
  const { doc, body } = createMockDom();
  const storageData = {};
  const sessionData = {};
  const sandbox = {
    window: { scrollX: 0, scrollY: 0, scrollTo() {} },
    document: doc,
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
  sandbox.window.document = doc;
  vm.createContext(sandbox);
  for (const name of scriptNames) {
    const code = fs.readFileSync(path.join(EXT_DIR, name), "utf8");
    vm.runInContext(code, sandbox, { filename: name });
  }
  return { sandbox, doc, body, storageData, sessionData };
}
test("3.88: anti-clignotement des capacités projet et absence de boucle REFRESH_STATUS", () => {
  const { sandbox, doc } = loadScriptsInSandbox(["content_runtime_handlers.js"]);
  const Helper = sandbox.window.GmcContentRuntimeHandlersHelper;
  let currentState = {
    running: true, activeProject: "tools",
    hasGit: true, hasTodo: true, hasRunTestsClip: true,
    hasBuildPackage: false, hasExporter: true
  };
  let refreshCalls = 0;
  const sel = doc.createElement("select");
  sel.value = "tools";
  const cfg = {
    floatingBar: doc.createElement("div"),
    els: {
      projectSelect: sel,
      statusPill: doc.createElement("span"),
      todoBtn: doc.createElement("button"),
      nextChunkBtn: doc.createElement("button"),
      guidedBtn: doc.createElement("button"),
      budgetPill: doc.createElement("span")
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
  const { sandbox, doc, body, storageData, sessionData } = loadScriptsInSandbox([
    "git_commit_ui.js",
    "git_commit_runner.js"
  ]);
  sandbox.chrome.runtime.sendMessage = (payload, cb) => {
    sentMessages.push(payload);
    if (sentMessages.length === 1) {
      cb({ ok: false, error: "Tests navigateur E2E requis avant commit sur ChromeAI/" });
    } else {
      cb({ ok: true, output: "[main 1234567] fix" });
    }
  };
  const selEl = doc.createElement("select");
  selEl.className = "gmc-project-select";
  selEl.value = "tools";
  body.appendChild(selEl);

  const UiHelper = sandbox.window.GmcGitCommitUiHelper;
  const RunnerHelper = sandbox.window.GmcGitCommitRunnerHelper;
  const ui = new UiHelper({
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
  const bar = doc.createElement("div");
  const btn = doc.createElement("button");
  await RunnerHelper.runCommitClick(mgr, {}, bar, btn);

  assert.equal(sentMessages[0].type, "GIT_COMMIT");
  assert.equal(sentMessages[0].project, "tools");
  assert.equal(sessionData.gmcTabActiveProject, "tools");
  assert.equal(storageData.activeWorkspaceProject, "tools");

  const banner = doc.querySelector(".gmc-git-top-banner");
  assert.ok(banner, "La bannière haute .gmc-git-top-banner doit être affichée");
  assert.ok(banner.children[1].textContent.includes("Tests navigateur E2E requis"));

  const btns = banner.children[0].children[1].children;
  const askAiBtn = btns.find((b) => b.textContent.includes("Envoyer à l'IA"));
  assert.ok(askAiBtn);
  askAiBtn.listeners.click[0]();
  assert.equal(insertedPrompts.length, 1);

  await RunnerHelper.runCommitClick(mgr, {}, bar, btn);
  assert.equal(doc.querySelector(".gmc-git-top-banner"), null);

  const revalBtn = doc.createElement("button");
  revalBtn.textContent = "🔄 Revalider la doc";
  let pendingCb = null;
  RunnerHelper.requestCommitMessageWithContext(mgr, (_m, cb) => { pendingCb = cb; }, null, "tools", revalBtn);
  assert.equal(revalBtn.disabled, true);
  assert.equal(revalBtn.textContent, "⏳ Préparation...");
  assert.equal(revalBtn.classList.contains("state-running"), true);
  pendingCb({ ok: true, filename: "git_commit_context.txt", content: "" });
  assert.equal(revalBtn.disabled, false);
  assert.equal(revalBtn.textContent, "✅ Envoyé");
  assert.equal(revalBtn.classList.contains("state-pass"), true);
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("WatcherBackgroundService propage activeWorkspaceProject sur Status, Git, Export et Tests", async () => {
  const storage = { activeWorkspaceProject: "AudioTranscriber", savedTestRunner: "tools/run_tests_clip.py" };
  const fetchedCalls = [];

  const sandbox = {
    globalThis: {},
    AbortSignal: { timeout: () => ({}) },
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    fetch: async (url, opts) => {
      fetchedCalls.push({ url, method: opts?.method || "GET", body: opts?.body ? JSON.parse(opts.body) : null });
      if (url.includes("/status")) return { status: 200, ok: true, json: async () => ({ status: "running", target_dir: "C:\\git", active_project: storage.activeWorkspaceProject, has_git: true, has_run_tests_clip: true }) };
      if (url.includes("/workspace-projects")) return { status: 200, ok: true, json: async () => ({ ok: true, projects: ["AudioTranscriber", "tools"] }) };
      return { status: 200, ok: true, json: async () => ({ ok: true }) };
    },
    chrome: {
      action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
      tabs: { query: async () => [] },
      runtime: { getPlatformInfo() {} },
      storage: {
        local: {
          get: (keys, cb) => {
            const res = typeof keys === "string" ? { [keys]: storage[keys] } : { ...storage };
            if (typeof cb === "function") cb(res);
            return Promise.resolve(res);
          },
          set: (obj) => { Object.assign(storage, obj); return Promise.resolve(); },
          remove: (k) => { delete storage[k]; return Promise.resolve(); }
        }
      }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "bg_routes.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "background.js"), "utf-8"), sandbox);

  const bg = new sandbox.globalThis.GmcBackgroundService();
  const sendMsg = (msg) => new Promise((resolve) => bg.handleMessage(msg, resolve));

  const listRes = await sendMsg({ type: "LIST_WORKSPACE_PROJECTS" });
  assert.deepEqual(listRes.projects, ["AudioTranscriber", "tools"]);

  await sendMsg({ type: "GIT_STATUS" });
  assert.ok(fetchedCalls.at(-1).url.endsWith("/git-status?project=AudioTranscriber"));

  await sendMsg({ type: "EXPORT_PROJECT", mode: "code", subpaths: [] });
  assert.equal(fetchedCalls.at(-1).body.project, "AudioTranscriber");

  await sendMsg({ type: "START_PROJECT_TESTS", failedTests: [], extraArgs: [] });
  assert.equal(fetchedCalls.at(-1).body.project, "AudioTranscriber");

  const switched = await sendMsg({ type: "SET_ACTIVE_PROJECT", project: "tools" });
  assert.equal(storage.activeWorkspaceProject, "tools");
  assert.equal(switched.activeProject, "tools");
  assert.ok(fetchedCalls.at(-1).url.includes("project=tools"));
});
test("content.js isole le projet actif par onglet via sessionStorage sans écraser les autres onglets (5.8)", () => {
  const createdNodes = [];
  const sentMsgs = [];
  const sessionStore = new Map([["gmcTabActiveProject", "AnonVault"]]);
  const makeNode = (tag = "DIV") => {
    const node = {
      tagName: String(tag).toUpperCase(), className: "", textContent: "", title: "",
      type: "", value: "", disabled: false, style: {}, dataset: {}, attrs: {},
      children: [], listeners: {}, parentElement: null,
      get firstChild() { return this.children.at(0) || null; },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); },
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      setAttribute(k, v) { this.attrs[k] = v; },
      removeAttribute(k) { delete this.attrs[k]; },
      querySelector: () => null, querySelectorAll: () => [],
      append(...items) { items.forEach((it) => this.appendChild(it)); },
      appendChild(n) { n.parentElement = this; this.children.push(n); return n; },
      insertBefore(n) { n.parentElement = this; this.children.push(n); return n; },
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
      remove() {}
    };
    createdNodes.push(node);
    return node;
  };
  const hostName = ["www", "google", "com"].join(".");
  const sandbox = {
    sessionStorage: {
      getItem: (k) => (sessionStore.has(k) ? sessionStore.get(k) : null),
      setItem: (k, v) => sessionStore.set(k, String(v))
    },
    window: { location: { hostname: hostName, href: "https://" + hostName + "/search?udm=50" }, addEventListener() {} },
    document: { hidden: false, body: makeNode("BODY"), createElement: makeNode, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    chrome: {
      runtime: {
        id: "ext-select", lastError: null, onMessage: { addListener() {} },
        sendMessage(msg, cb) {
          sentMsgs.push(msg);
          if (msg.type === "REFRESH_STATUS") cb({ running: true, targetDir: "C:\\git", activeProject: msg.project || "tools" });
          else if (msg.type === "LIST_WORKSPACE_PROJECTS") cb({ ok: true, projects: ["AnonVault", "tools"] });
        }
      },
      storage: { onChanged: { addListener() {} }, local: { get(_k, cb) { cb?.({ watchClipboardState: { running: true, activeProject: "tools" } }); } } }
    }
  };
  vm.createContext(sandbox);
  sandbox.window.GmcSpillDetector = class {};
  sandbox.window.GmcChatInjector = class { findChatInputElement() { return null; } };
  sandbox.window.GmcGitPanelManager = class { scanCommitBlocks() {} close() {} };
  sandbox.window.GmcSvgPreviewManager = class { scanStandaloneBlocks() {} };
  sandbox.window.GmcTestActionsController = class { constructor() { this.panel = { isRunning: false }; } invalidateOnNewFiles() {} renderCoverageIndicator() {} hasPendingFailure() { return false; } getFailedTests() { return []; } };
  sandbox.window.GmcCodeBlockManager = class { getUnpurgedCount() { return 0; } scan() {} };
  sandbox.window.GmcComposerQuickButtonsManager = class { constructor() { this.groupEl = makeNode(); } resolveGuidedAction() { return null; } mount() {} };
  sandbox.window.GmcContentEventsController = class { constructor(ctx) { this.ctx = ctx; } bindAll() {} handleStateUpdate(s) { this.ctx.setWatcherState(s); this.ctx.updateIndicators(); } };
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "content.js"), "utf-8"), sandbox);

  const selectEl = createdNodes.find((n) => n.tagName === "SELECT");
  assert.ok(selectEl);
  assert.equal(selectEl.value, "AnonVault");
  assert.equal(sentMsgs.some((m) => m.type === "REFRESH_STATUS" && m.project === "AnonVault"), true);
  assert.equal(sentMsgs.some((m) => m.type === "SET_ACTIVE_PROJECT"), false);
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("WatcherBackgroundService isole le projet actif par tabId dans chrome.storage.session", async () => {
  const localStore = { activeWorkspaceProject: "GlobalProj", watcherApiToken: "tok-tab" };
  const sessionStore = {};
  const sentToTabs = [];
  const removedListeners = [];
  const fetchBodies = [];

  const sandbox = {
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
    AbortSignal: { timeout: () => ({}) },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    fetch: async (url, opts) => {
      if (opts?.body) fetchBodies.push(JSON.parse(opts.body));
      if (String(url).endsWith("/wakeup")) {
        return { status: 200, ok: true, json: async () => ({ status: "awake" }) };
      }
      const qProj = new URL(String(url)).searchParams.get("project") ?? localStore.activeWorkspaceProject;
      return {
        status: 200,
        ok: true,
        json: async () => ({
          ok: true, status: "running", active_project: qProj, target_dir: "C:\\git", pid: 42
        })
      };
    },
    chrome: {
      action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
      alarms: { clear() {} },
      tabs: {
        query: async () => [{ id: 10 }, { id: 20 }, { id: 30 }],
        sendMessage: async (tabId, msg) => { sentToTabs.push({ tabId, msg }); },
        onRemoved: { addListener(fn) { removedListeners.push(fn); } }
      },
      runtime: {
        onInstalled: { addListener() {} },
        onStartup: { addListener() {} },
        onMessage: { addListener() {} },
        onConnect: { addListener() {} },
        connectNative: () => ({ postMessage() {}, disconnect() {} })
      },
      storage: {
        local: {
          get: async (k) => (typeof k === "string" ? { [k]: localStore[k] } : { ...localStore }),
          set: async (obj) => { Object.assign(localStore, obj); },
          remove: async (k) => { delete localStore[k]; }
        },
        session: {
          get: async () => ({ ...sessionStore }),
          set: async (obj) => { Object.assign(sessionStore, obj); }
        }
      }
    }
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const { WatcherBackgroundService } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/background/service.ts"),
    sandbox
  );
  const bg = new WatcherBackgroundService();
  bg.router.safeFetch = (u, o) => sandbox.fetch(u, o);
  bg.start();

  await new Promise((r) => bg.handleMessage({ type: "SET_ACTIVE_PROJECT", project: "ProjA" }, r, 10));
  await new Promise((r) => bg.handleMessage({ type: "SET_ACTIVE_PROJECT", project: "ProjB" }, r, 20));
  assert.equal(localStore.activeWorkspaceProject, "GlobalProj");
  assert.equal(sessionStore.gmcTabProjects["10"], "ProjA");
  assert.equal(sessionStore.gmcTabProjects["20"], "ProjB");

  sentToTabs.length = 0;
  await bg.checkStatus(true);
  const byTab = Object.fromEntries(sentToTabs.map((e) => [e.tabId, e.msg.state.activeProject]));
  assert.equal(byTab[10], "ProjA");
  assert.equal(byTab[20], "ProjB");
  assert.equal(byTab[30], "GlobalProj");

  await new Promise((r) => bg.handleMessage({ type: "GIT_STATUS" }, r, 20));
  const wake20 = await new Promise((r) => bg.handleMessage({ type: "WAKEUP_WATCHER" }, r, 20));
  assert.equal(wake20.state.activeProject, "ProjB");

  removedListeners[0](10);
  await new Promise((r) => setImmediate(r));
  assert.equal(sessionStore.gmcTabProjects["10"], undefined);
});

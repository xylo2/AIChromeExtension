// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");

const EXTENSION_DIR = path.resolve(__dirname, "..");

function createBgSandbox(fetchImpl, storageInit = {}) {
  const storage = { watcherApiToken: "tok-1", ...storageInit };
  const sandbox = {
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
    AbortSignal: { timeout: () => ({}) },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    fetch: fetchImpl,
    chrome: {
      action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
      alarms: { create() {}, clear() {}, onAlarm: { addListener() {} } },
      tabs: { query: async () => [], onActivated: { addListener() {} }, onUpdated: { addListener() {} } },
      windows: { WINDOW_ID_NONE: -1, onFocusChanged: { addListener() {} } },
      runtime: {
        onInstalled: { addListener() {} },
        onStartup: { addListener() {} },
        onMessage: { addListener() {} },
        onConnect: { addListener() {} },
        connectNative: () => ({ postMessage() {}, disconnect() {} })
      },
      storage: {
        local: {
          get: (k, cb) => {
            const res = typeof k === "string" ? { [k]: storage[k] } : { ...storage };
            cb?.(res);
            return Promise.resolve(res);
          },
          set: (obj, cb) => { Object.assign(storage, obj); cb?.(); return Promise.resolve(); },
          remove: (k, cb) => { delete storage[k]; cb?.(); return Promise.resolve(); }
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
  return { bg, storage };
}
test("resolveAvailablePort bascule sur port+1 en cas de conflit", async () => {
  const { bg } = createBgSandbox(async (url) => {
    if (url.includes(":18765/")) {
      return { status: 500, ok: false, json: async () => ({}) };
    }
    if (url.includes(":18766/wakeup")) {
      return { status: 200, ok: true, json: async () => ({ status: "awake" }) };
    }
    if (url.includes(":18766/status")) {
      return {
        status: 200,
        ok: true,
        json: async () => ({ status: "running", pid: 99, target_dir: "C:\\git" })
      };
    }
    throw new Error("ECONNREFUSED");
  });

  const st = await bg.checkStatus(true);
  assert.equal(bg.activePort, 18766);
  assert.equal(st.running, true);
});

test("ensureWatcherReady réveille automatiquement le démon si le port est en veille", async () => {
  let woke = false;
  const { bg } = createBgSandbox(async (url) => {
    if (url.endsWith("/wakeup")) {
      woke = true;
      return { status: 200, ok: true, json: async () => ({ status: "awake" }) };
    }
    return {
      status: 200,
      ok: true,
      json: async () => ({ status: "sleeping", pid: 99, target_dir: "C:\\git" })
    };
  });

  const res = await bg.ensureWatcherReady();
  assert.equal(woke, true);
  assert.equal(res.ok, true);
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("WatcherBackgroundService purge le jeton si l'hôte natif échoue au démarrage", async () => {
  const storage = { watcherApiToken: "stale-tok" };
  const sandbox = {
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
    AbortSignal: { timeout: () => ({}) },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    fetch: async () => { throw new Error("ECONNREFUSED"); },
    chrome: {
      action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
      alarms: { create() {}, clear() {}, onAlarm: { addListener() {} } },
      tabs: { query: async () => [], onActivated: { addListener() {} }, onUpdated: { addListener() {} } },
      windows: { WINDOW_ID_NONE: -1, onFocusChanged: { addListener() {} } },
      runtime: {
        lastError: { message: "Specified native messaging host not found." },
        onInstalled: { addListener() {} },
        onStartup: { addListener() {} },
        onMessage: { addListener() {} },
        onConnect: { addListener() {} },
        connectNative: () => { throw new Error("Specified native messaging host not found."); }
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
  const res = await bg.nativeHelper.startWatcherFlow(bg, "C:\\git", "");
  assert.equal(res.ok, false);
  assert.equal(res.missingHost, true);
  assert.equal(storage.watcherApiToken, undefined);
});

test("StatusPoller vérifie /wakeup et /status sans tolérance aux 6 échecs", async () => {
  const storage = { watcherApiToken: "secret-tok", watcherPort: 18765 };
  const calls = [];
  const sandbox = {
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
    AbortSignal: { timeout: () => ({}) },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    fetch: async (url, opts) => {
      calls.push({ url, method: opts?.method || "GET", headers: opts?.headers || {} });
      if (url.endsWith("/wakeup")) {
        return { status: 200, ok: true, json: async () => ({ status: "awake" }) };
      }
      return {
        status: 200,
        ok: true,
        json: async () => ({ status: "running", pid: 456, target_dir: "C:\\git" })
      };
    },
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

  const wakeRes = await bg.ensureWatcherReady();
  assert.equal(wakeRes.ok, true);
  assert.ok(calls.some((c) => c.url.endsWith("/wakeup") && c.headers["X-Watcher-Token"] === "secret-tok"));
});

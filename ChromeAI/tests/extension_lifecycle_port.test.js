// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("WatcherBackgroundService évite la boucle watch_lifecycle et coupe immédiatement sur arrêt franc", async () => {
  const storage = {};
  const ports = [];
  const connectListeners = [];
  let running = true;

  const sandbox = {
    globalThis: {},
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
    AbortSignal: { timeout: () => ({}) },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    fetch: async () => (running
      ? {
          status: 200,
          ok: true,
          json: async () => ({
            status: "running", target_dir: "C:\\git", pid: 777
          })
        }
      : { status: 503, ok: false }),
    chrome: {
      action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
      alarms: { create() {}, clear() {}, onAlarm: { addListener() {} } },
      tabs: {
        query: async () => [],
        onActivated: { addListener() {} },
        onUpdated: { addListener() {} }
      },
      windows: { WINDOW_ID_NONE: -1, onFocusChanged: { addListener() {} } },
      runtime: {
        onInstalled: { addListener() {} },
        onStartup: { addListener() {} },
        onMessage: { addListener() {} },
        onConnect: { addListener(fn) { connectListeners.push(fn); } },
        connectNative(hostName) {
          ports.push(hostName);
          return { postMessage() {}, disconnect() {} };
        }
      },
      storage: {
        local: {
          get: async (k) => (
            typeof k === "string" ? { [k]: storage[k] } : { ...storage }
          ),
          set: async (obj) => { Object.assign(storage, obj); },
          remove: async (k) => { delete storage[k]; }
        }
      }
    }
  };
  vm.createContext(sandbox);

  const { WatcherBackgroundService } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/background/service.ts"),
    sandbox
  );

  const bg = new WatcherBackgroundService();
  bg.start();
  await new Promise((r) => setImmediate(r));
  assert.equal(connectListeners.length, 1);

  let disconnectBound = false;
  connectListeners.at(0)({
    name: "gmc-keepalive",
    onDisconnect: { addListener() { disconnectBound = true; } }
  });
  assert.equal(disconnectBound, true);

  await bg.checkStatus(true);
  assert.equal(ports.length, 0);

  running = false;
  const stopRes = await bg.nativeHelper.stopWatcherFlow(bg);
  assert.equal(stopRes.ok, true);
  assert.equal(stopRes.running, false);
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("WatcherBackgroundService maintient watch_lifecycle au vert et le ferme dès OFF (3.35, 3.41)", async () => {
  const storage = {};
  const ports = [];
  const postedMsgs = [];
  const timers = [];
  const connectListeners = [];
  let running = true;

  const sandbox = {
    globalThis: {},
    AbortSignal: { timeout: () => ({}) },
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout() {},
    setInterval: () => 1,
    fetch: async () => (running
      ? { status: 200, ok: true, json: async () => ({ status: "running", target_dir: "C:\\git", pid: 777 }) }
      : { status: 503, ok: false }),
    chrome: {
      action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
      alarms: { create() {}, onAlarm: { addListener() {} } },
      tabs: { query: async () => [], onActivated: { addListener() {} }, onUpdated: { addListener() {} } },
      windows: { WINDOW_ID_NONE: -1, onFocusChanged: { addListener() {} } },
      runtime: {
        onInstalled: { addListener() {} },
        onStartup: { addListener() {} },
        onMessage: { addListener() {} },
        onConnect: { addListener(fn) { connectListeners.push(fn); } },
        connectNative(hostName) {
          const listeners = [];
          const p = {
            hostName,
            disconnected: false,
            postMessage(m) { postedMsgs.push(m); },
            disconnect() { this.disconnected = true; },
            onDisconnect: { addListener(fn) { listeners.push(fn); } },
            triggerDisconnect() { listeners.forEach((fn) => fn()); }
          };
          ports.push(p);
          return p;
        }
      },
      storage: {
        local: {
          get: async (k) => (typeof k === "string" ? { [k]: storage[k] } : { ...storage }),
          set: async (obj) => { Object.assign(storage, obj); },
          remove: async (k) => { delete storage[k]; }
        }
      }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "bg_native_helper.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "bg_lifecycle_helper.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "background.js"), "utf-8"), sandbox);

  const bg = new sandbox.globalThis.GmcBackgroundService();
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
  assert.equal(ports.length, 1);
  assert.equal(postedMsgs.at(0).action, "watch_lifecycle");
  assert.equal(postedMsgs.at(0).grace_sec, 5.0);

  ports.at(0).triggerDisconnect();
  assert.equal(timers.length, 1);
  timers.at(0)();
  assert.equal(ports.length, 2);

  running = false;
  for (let i = 0; i < 6; i += 1) {
    await bg.checkStatus(true);
  }
  assert.equal(ports.at(1).disconnected, true);
  assert.equal(bg.nativeHelper.shouldKeepLifecyclePort, false);
});

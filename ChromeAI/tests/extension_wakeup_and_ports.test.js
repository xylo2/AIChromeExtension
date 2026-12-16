// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Tests unitaires pour le réveil à la demande, les ports séquentiels et l'UI. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXT_DIR = path.resolve(__dirname, "..");

/** Charge plusieurs scripts ChromeAI dans un bac à sable VM isolé. */
function loadSandbox(files, extraGlobals = {}) {
  const store = new Map(Object.entries(extraGlobals.initialStorage || {}));
  const chromeMock = {
    runtime: { id: "test-ext-id", lastError: null },
    storage: {
      local: {
        get: async (keys) => {
          const list = Array.isArray(keys) ? keys : [keys];
          const out = {};
          for (const k of list) {
            if (store.has(k)) out[k] = store.get(k);
          }
          return out;
        },
        set: async (obj) => {
          for (const [k, v] of Object.entries(obj || {})) store.set(k, v);
        },
        remove: async (k) => store.delete(k),
      },
    },
    action: {
      setBadgeText: () => {},
      setBadgeBackgroundColor: () => {},
    },
    tabs: { query: async () => [], sendMessage: async () => ({}) },
    alarms: { clear: () => {} },
  };
  const ctx = vm.createContext({
    console,
    setTimeout,
    clearTimeout,
    AbortSignal: { timeout: () => undefined },
    chrome: chromeMock,
    ...extraGlobals,
  });
  ctx.globalThis = ctx;
  ctx.window = ctx;
  for (const rel of files) {
    const code = fs.readFileSync(path.join(EXT_DIR, rel), "utf8");
    vm.runInContext(code, ctx, { filename: rel });
  }
  return { ctx, store };
}
test("resolveAvailablePort bascule sur port+1 en cas de conflit", async () => {
  const { ctx, store } = loadSandbox(
    ["bg_status_helper.js", "bg_status_poller.js", "background.js"],
    {
      initialStorage: { watcherPort: 18765 },
      fetch: async (url) => {
        if (url.includes(":18765/wakeup")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ service: "other_app", status: "ok" }),
          };
        }
        if (url.includes(":18766/wakeup")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ service: "watch_clipboard", status: "ok", port: 18766 }),
          };
        }
        throw new Error("connection refused");
      },
    }
  );
  const svc = new ctx.GmcBackgroundService();
  const res = await ctx.GmcBgStatusPoller.resolveAvailablePort(svc, "");
  assert.equal(res.port, 18766);
  assert.equal(res.state, "running");
  assert.equal(svc.activePort, 18766);
  assert.equal(store.get("activeWatcherPort"), 18766);
});

test("ensureWatcherReady réveille automatiquement le démon si le port est libre", async () => {
  let startCalled = "";
  const { ctx } = loadSandbox(
    ["bg_status_helper.js", "bg_status_poller.js", "background.js"],
    {
      initialStorage: { watcherPort: 18765 },
      fetch: async () => {
        throw new Error("ECONNREFUSED");
      },
    }
  );
  const svc = new ctx.GmcBackgroundService();
  svc.startWatcher = async (_dir, extraArgs) => {
    startCalled = extraArgs;
    return { ok: true };
  };
  const ready = await svc.ensureWatcherReady(true);
  assert.equal(ready.ok, true);
  assert.equal(ready.port, 18765);
  assert.equal(ready.wokeUp, true);
  assert.equal(startCalled, "--port 18765");
});

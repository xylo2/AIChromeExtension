// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("WatcherBackgroundService propage activeWorkspaceProject", async () => {
  const storage = { activeWorkspaceProject: "AudioTranscriber", watcherApiToken: "tok-sw" };
  let lastPayload = null;
  const sandbox = {
    AbortController: class { constructor() { this.signal = {}; } abort() {} },
    AbortSignal: { timeout: () => ({}) },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    fetch: async (url, opts) => {
      if (opts?.body) lastPayload = JSON.parse(opts.body);
      if (String(url).endsWith("/wakeup")) {
        return { status: 200, ok: true, json: async () => ({ status: "awake" }) };
      }
      return {
        status: 200,
        ok: true,
        json: async () => ({
          ok: true,
          status: "running",
          active_project: storage.activeWorkspaceProject,
          workspace_projects: ["AudioTranscriber", "tools"],
          target_dir: "C:\\git",
          pid: 1234
        })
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

  const st = await bg.checkStatus(true);
  assert.equal(st.activeProject, "AudioTranscriber");

  await new Promise((resolve) => {
    bg.handleMessage({ type: "SET_ACTIVE_PROJECT", project: "tools" }, (res) => {
      assert.equal(res.ok, true);
      assert.equal(res.activeProject, "tools");
      resolve();
    });
  });
  assert.equal(storage.activeWorkspaceProject, "tools");

  await new Promise((resolve) => {
    bg.handleMessage({ type: "GIT_DIFF_SELECTED", files: ["a.py"] }, (res) => {
      assert.equal(res.ok, true);
      resolve();
    });
  });
  assert.equal(lastPayload.project, "tools");
});

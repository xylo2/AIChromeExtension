// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("SvgSanitizerHelper et SvgPreviewManager bloquent <use>, <set>, animate href et attributs on*", () => {
  const removedAttrs = [];
  const removedNodes = [];
  const makeSvgEl = (tag, attrs = [], children = []) => ({
    tagName: tag,
    nodeName: tag,
    attributes: attrs.map(([name, value]) => ({ name, value })),
    style: {},
    classList: { add() {} },
    setAttribute() {},
    removeAttribute(name) { removedAttrs.push(`${tag}:${name}`); },
    remove() { removedNodes.push(tag); },
    querySelectorAll(sel) {
      if (sel === "*") return children;
      return children.filter((c) => sel.toLowerCase().includes(c.tagName.toLowerCase()));
    }
  });

  const childUse = makeSvgEl("use", [["href", "https" + "://evil.invalid"]]);
  const childAnim = makeSvgEl("animate", [["attributeName", "href"], ["to", "javascript:alert(1)"]]);
  const childCircle = makeSvgEl("circle", [["onload", "alert(1)"], ["href", "#grad1"]]);
  const rootSvg = makeSvgEl("svg", [["onclick", "evil()"]], [childUse, childAnim, childCircle]);

  const sandbox = {
    window: {},
    DOMParser: class { parseFromString() { return { documentElement: rootSvg, querySelector: () => null }; } },
    document: {
      createElement: () => ({ className: "", style: {}, appendChild() {} }),
      importNode: (n) => n
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "svg_sanitizer.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "svg_preview.js"), "utf-8"), sandbox);

  const sanitizer = new sandbox.window.GmcSvgSanitizerHelper();
  const dirty = '<svg onload="x()"><use href="https' + '://evil.invalid"/><set attributeName="href" to="x"/><animate attributeName="href" to="y"/><rect href="#ok" width="10" height="10"/></svg>';
  const clean = sanitizer.extractSvgMarkup(dirty);
  assert.equal(clean.includes("<use"), false);
  assert.equal(clean.includes("<set"), false);
  assert.equal(clean.includes('attributeName="href"'), false);
  assert.equal(clean.includes("onload="), false);
  assert.ok(clean.includes('href="#ok"'));

  const preview = new sandbox.window.GmcSvgPreviewManager({});
  preview.buildSvgPreviewNode("<svg><circle/></svg>");
  assert.ok(removedNodes.includes("use"));
  assert.ok(removedAttrs.includes("svg:onclick"));
  assert.ok(removedAttrs.includes("circle:onload"));
  assert.equal(removedAttrs.includes("circle:href"), false);
});
test("WatcherBackgroundService purge le jeton si l'hôte natif échoue au démarrage", async () => {
  const storage = {};
  const sandbox = {
    globalThis: {},
    AbortSignal: { timeout: () => ({}) },
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    fetch: async () => ({ status: 503, ok: false }),
    chrome: {
      action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
      tabs: { query: async () => [] },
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
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "bg_lifecycle_helper.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "background.js"), "utf-8"), sandbox);

  const bg = new sandbox.globalThis.GmcBackgroundService();
  bg.nativeHelper = {
    generateSessionToken: () => "tok-session-123",
    sendStartNativeMessage: (_dir, _args, _tok, cb) => cb({ ok: false, error: "host missing" })
  };
  const res = await bg.startWatcher(".", "");
  assert.equal(res.ok, false);
  assert.equal(storage.watcherApiToken, undefined);
});

test("GmcBgStatusPoller absorbe 5 timeouts et ignore les échecs sur REFRESH_STATUS doux", async () => {
  const storage = {};
  let serverReachable = true;
  const sandbox = {
    globalThis: {},
    AbortSignal: { timeout: () => ({}) },
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    fetch: async () => {
      if (!serverReachable) throw new Error("401 unauthorized");
      return {
        status: 200,
        ok: true,
        json: async () => ({ status: "running", target_dir: "C:\\git", pid: 4242, has_exporter: true })
      };
    },
    chrome: {
      action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
      tabs: { query: async () => [] },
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
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "bg_status_poller.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "bg_lifecycle_helper.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "background.js"), "utf-8"), sandbox);

  const bg = new sandbox.globalThis.GmcBackgroundService();
  const sOnline = await bg.checkStatus(true);
  assert.equal(sOnline.running, true);

  serverReachable = false;
  for (let i = 0; i < 8; i += 1) {
    const soft = await bg.checkStatus(true, null, true);
    assert.equal(soft.running, true);
  }
  assert.equal(bg.consecutiveStatusFailures, 0);

  for (let i = 0; i < 5; i += 1) {
    const sTransient = await bg.checkStatus(false);
    assert.equal(sTransient.running, true);
  }
  const sFinal = await bg.checkStatus(false);
  assert.equal(sFinal.running, false);
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/extension_orphans.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");
const TESTS_DIR = __dirname;

test("aucun fichier .js ou .css orphelin dans ChromeAI et syntaxe JS valide", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, "manifest.json"), "utf-8"));
  const popupHtml = fs.readFileSync(path.join(EXTENSION_DIR, "popup.html"), "utf-8");

  const referenced = new Set([
    ...(manifest.content_scripts || []).flatMap((cs) => [...(cs.js || []), ...(cs.css || [])]),
    manifest.background?.service_worker,
    "popup.js",
  ].filter(Boolean));

  const corpusParts = [popupHtml];
  for (const dir of [EXTENSION_DIR, TESTS_DIR]) {
    for (const f of fs.readdirSync(dir)) {
      const full = path.join(dir, f);
      if (fs.statSync(full).isFile() && /\.(js|html|json)$/.test(f)) {
        corpusParts.push(fs.readFileSync(full, "utf-8"));
      }
    }
  }
  const fullCorpus = corpusParts.join("\n");

  const orphans = [];
  for (const file of fs.readdirSync(EXTENSION_DIR)) {
    if (!/\.(js|css)$/.test(file)) continue;
    if (file.endsWith(".js")) {
      const src = fs.readFileSync(path.join(EXTENSION_DIR, file), "utf-8");
      new vm.Script(src, { filename: file });
    }
    if (referenced.has(file)) continue;
    if (fullCorpus.split(file).length - 1 === 0) orphans.push(file);
  }

  assert.deepEqual(orphans, [], `Fichiers orphelins détectés dans ChromeAI : ${orphans.join(", ")}`);
});
test("BgNativeHelper et GmcBgTabReinjector réinjectent uniquement si runtimeId diffère et stoppent sur hôte absent", async () => {
  const executedFns = [];
  const injectedFiles = [];
  let staleRemoved = 0;
  let disconnectCb = null;
  const pageWin = { __gmcInitialized: true, __gmcRuntimeId: "old-ext-id" };
  const sandbox = {
    globalThis: {},
    window: pageWin,
    document: {
      querySelectorAll: () => [{ remove() { staleRemoved += 1; } }]
    },
    chrome: {
      runtime: {
        id: "new-ext-id",
        lastError: null,
        connectNative: () => ({
          onDisconnect: { addListener(fn) { disconnectCb = fn; } },
          postMessage() {}
        })
      },
      tabs: { query: async () => [{ id: 42 }] },
      scripting: {
        executeScript: async (opts) => {
          if (opts.func) {
            executedFns.push(opts.func);
            const res = opts.func(...(opts.args || []));
            return [{ result: res }];
          }
          if (opts.files) injectedFiles.push(...opts.files);
          return [];
        },
        insertCSS: async () => {}
      }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "bg_tab_reinjector.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "bg_native_helper.js"), "utf-8"), sandbox);
  const helper = new sandbox.globalThis.GmcBgNativeHelper("com.watch_clipboard.host", "C:\\git");

  await helper.reinjectContentScripts();
  assert.equal(executedFns.length, 1);
  assert.equal(staleRemoved, 1);
  assert.ok(injectedFiles.includes("content.js"));

  injectedFiles.length = 0;
  pageWin.__gmcInitialized = true;
  pageWin.__gmcRuntimeId = "new-ext-id";
  await helper.reinjectContentScripts();
  assert.equal(injectedFiles.length, 0);

  helper.ensureLifecyclePort();
  sandbox.chrome.runtime.lastError = { message: "Specified native messaging host not found." };
  disconnectCb();
  assert.equal(helper.shouldKeepLifecyclePort, false);
});

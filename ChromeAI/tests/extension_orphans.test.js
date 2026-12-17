// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");

const EXTENSION_DIR = path.resolve(__dirname, "..");
const TESTS_DIR = __dirname;

test("aucun fichier .js ou .css orphelin dans ChromeAI et syntaxe valide", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(EXTENSION_DIR, "manifest.json"), "utf-8")
  );
  const popupHtml = fs.readFileSync(
    path.join(EXTENSION_DIR, "popup.html"), "utf-8"
  );
  const referenced = new Set([
    ...(manifest.content_scripts || []).flatMap(
      (cs) => [...(cs.js || []), ...(cs.css || [])]
    ),
    manifest.background?.service_worker,
    "build.mjs",
  ].filter(Boolean));

  const corpusParts = [popupHtml];
  for (const dir of [EXTENSION_DIR, TESTS_DIR, path.join(EXTENSION_DIR, "src")]) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { recursive: true })) {
      const full = path.join(dir, String(entry));
      if (fs.statSync(full).isFile() && /\.(js|ts|mjs|html|json)$/.test(full)) {
        corpusParts.push(fs.readFileSync(full, "utf-8"));
      }
    }
  }
  const corpus = corpusParts.join("\n");

  const orphans = [];
  for (const file of fs.readdirSync(EXTENSION_DIR)) {
    if (!/\.(js|css)$/.test(file)) continue;
    if (file.endsWith(".js")) {
      const fullJs = path.join(EXTENSION_DIR, file);
      const src = fs.readFileSync(fullJs, "utf-8");
      if (/^\s*(?:import|export)\b/m.test(src)) {
        const probeBox = { window: {}, globalThis: {} };
        vm.createContext(probeBox);
        runModuleInContext(fullJs, probeBox);
      } else {
        new vm.Script(src, { filename: file });
      }
    }
    if (referenced.has(file)) continue;
    if (!corpus.includes(file)) orphans.push(file);
  }

  assert.deepEqual(
    orphans,
    [],
    `Fichiers orphelins détectés dans ChromeAI : ${orphans.join(", ")}`
  );
});
test("NativeHostClient et TabReinjector réinjectent dist/content.js", async () => {
  const executedFns = [];
  const injectedFiles = [];
  let staleRemoved = 0;

  const sandbox = {
    window: {
      __gmcInitialized: true,
      __gmcRuntimeId: "old-ext-id",
      __gmcStopPreviousInstance: () => {},
    },
    document: {
      querySelectorAll: () => [{ remove: () => { staleRemoved += 1; } }],
    },
    chrome: {
      runtime: { id: "new-ext-id", lastError: null },
      tabs: { query: async () => [{ id: 42 }] },
      scripting: {
        executeScript: async (opts) => {
          if (typeof opts.func === "function") {
            executedFns.push(opts.func);
            return [{ result: opts.func(...(opts.args || [])) }];
          }
          if (Array.isArray(opts.files)) injectedFiles.push(...opts.files);
          return [];
        },
        insertCSS: async () => {},
      },
    },
    console,
  };
  vm.createContext(sandbox);
  const { NativeHostClient } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/background/native_host.ts"),
    sandbox
  );
  const helper = new NativeHostClient("com.watch_clipboard.host", "C:\\git");

  await helper.reinjectContentScripts();
  assert.equal(executedFns.length, 1);
  assert.equal(staleRemoved, 1);
  assert.deepEqual(Array.from(injectedFiles), ["dist/content.js"]);

  injectedFiles.length = 0;
  sandbox.window.__gmcInitialized = true;
  sandbox.window.__gmcRuntimeId = "new-ext-id";
  await helper.reinjectContentScripts();
  assert.deepEqual(Array.from(injectedFiles), []);
});

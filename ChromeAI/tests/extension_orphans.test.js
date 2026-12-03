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

test("BgNativeHelper.reinjectContentScripts passe une fonction sérialisable valide à executeScript", async () => {
  const executedFns = [];
  const sandbox = {
    globalThis: {},
    chrome: {
      tabs: { query: async () => [{ id: 42 }] },
      scripting: {
        executeScript: async (opts) => { if (opts.func) executedFns.push(opts.func); },
        insertCSS: async () => {}
      }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "bg_native_helper.js"), "utf-8"), sandbox);
  const helper = new sandbox.globalThis.GmcBgNativeHelper("com.watch_clipboard.host", "C:\\git");
  await helper.reinjectContentScripts();
  assert.equal(executedFns.length, 1);
  new vm.Script(`(${executedFns.at(0).toString()})()`, { filename: "reinject_func.js" });
});

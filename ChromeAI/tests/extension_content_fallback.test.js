// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("src/content/index.ts et ContentRuntimeHandlersHelper initialisent les contrôles complets", () => {
  const { document, body } = createDomEnvironment();
  const hostName = ["www", "google", "com"].join(".");

  const sandbox = {
    window: {
      location: { hostname: hostName, href: "https://" + hostName },
      addEventListener() {}
    },
    document,
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    chrome: {
      runtime: {
        id: "ext-fallback",
        lastError: null,
        onMessage: { addListener() {} },
        sendMessage(_msg, cb) { cb?.({ running: true, activeProject: "" }); }
      },
      storage: {
        onChanged: { addListener() {} },
        local: { get(_k, cb) { cb?.({}); }, set() {} }
      }
    }
  };
  vm.createContext(sandbox);

  const { ContentRuntimeHandlersHelper } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/runtime/content_runtime_handlers.ts"),
    sandbox
  );
  const minimal = ContentRuntimeHandlersHelper.createMinimalBar();
  assert.equal(minimal.els.testsBtn.className, "gmc-tests-btn");

  runModuleInContext(path.join(EXTENSION_DIR, "src/content/index.ts"), sandbox);

  assert.equal(sandbox.window.__gmcInitialized, true);
  assert.ok(body.querySelector(".gmc-tests-btn"));
  assert.ok(body.querySelector(".gmc-rerun-failed-btn"));
  assert.ok(body.querySelector(".gmc-coverage-btn"));
  assert.ok(body.querySelector(".gmc-auto-syntax-btn"));
  assert.ok(body.querySelector(".gmc-auto-test-btn"));
  assert.ok(body.querySelector(".gmc-git-btn"));
});

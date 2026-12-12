// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("content.js initialise fallbackBar sans uiHelper ni startDlg", () => {
  const created = [];
  const makeNode = (tag = "DIV") => {
    const node = {
      tagName: String(tag).toUpperCase(),
      className: "",
      textContent: "",
      value: "",
      style: {},
      dataset: {},
      children: [],
      listeners: {},
      get firstChild() { return this.children.at(0) || null; },
      removeChild(c) {
        this.children = this.children.filter((x) => x !== c);
      },
      classList: {
        add() {},
        remove() {},
        toggle() {},
        contains: () => false
      },
      setAttribute() {},
      removeAttribute() {},
      append(...items) { this.children.push(...items); },
      appendChild(n) { this.children.push(n); return n; },
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
      remove() {}
    };
    created.push(node);
    return node;
  };
  const hostName = ["www", "google", "com"].join(".");
  const sandbox = {
    window: {
      location: { hostname: hostName, href: "https://" + hostName },
      addEventListener() {}
    },
    document: {
      hidden: false,
      body: makeNode("BODY"),
      createElement: makeNode,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {}
    },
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
  sandbox.window.GmcSpillDetector = class {};
  sandbox.window.GmcChatInjector = class {
    findChatInputElement() { return null; }
  };
  sandbox.window.GmcGitPanelManager = class {
    scanCommitBlocks() {}
    close() {}
  };
  sandbox.window.GmcSvgPreviewManager = class {
    scanStandaloneBlocks() {}
  };
  sandbox.window.GmcComposerQuickButtonsManager = class {
    constructor() { this.groupEl = makeNode("DIV"); }
    resolveGuidedAction() { return null; }
    mount() {}
    pickExcuse() { return ""; }
  };
  sandbox.window.GmcCodeBlockManager = class {
    getUnpurgedCount() { return 0; }
    scan() {}
    resetAutoSuiteQuota() {}
  };
  const mods = [
    "test_panel.js", "test_actions_helper.js",
    "test_runner_launcher.js", "test_actions.js",
    "content_events.js", "content_runtime_handlers.js",
    "content_bootstrap.js", "content.js"
  ];
  for (const mod of mods) {
    const src = fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8");
    vm.runInContext(src, sandbox);
  }
  const hasClass = (cls) => created.some((n) => n.className === cls);
  assert.equal(sandbox.window.__gmcInitialized, true);
  assert.equal(hasClass("gmc-tests-btn"), true);
  assert.equal(hasClass("gmc-rerun-failed-btn"), true);
  assert.equal(hasClass("gmc-coverage-btn"), true);
  assert.equal(hasClass("gmc-auto-syntax-btn"), true);
  assert.equal(hasClass("gmc-auto-test-btn"), true);
  assert.equal(hasClass("gmc-git-btn"), true);
});

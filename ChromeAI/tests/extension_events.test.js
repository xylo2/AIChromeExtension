// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/extension_events.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("ContentEventsController active Auto-fix par défaut, gère Alt+P/S/T, Nouveau chat avec confirmation et export dossiers", () => {
  const { document, createElement } = createDomEnvironment();
  const docListeners = {}, prompts = [];
  document.addEventListener = (ev, fn) => { docListeners[ev] = fn; };
  let purgeAllCalls = 0, resetQuotaCalls = 0, testsClicked = 0, exportArgs = null, removedKey = null, confirmReply = false, confirmCalls = 0;
  let state = { running: true, hasSyntaxError: false, lastEvent: "[OK] a.py" };

  const baseOrigin = ["https://www", "google", "com"].join(".");
  const startHref = `${baseOrigin}/search?udm=50&mstk=abc`;
  const sandbox = {
    URL,
    require,
    __dirname: EXTENSION_DIR,
    window: { location: { href: startHref }, confirm: () => { confirmCalls += 1; return confirmReply; } },
    document,
    chrome: { storage: { local: { get: (_k, cb) => cb({}), set() {}, remove: (k) => { removedKey = k; } } } },
    setTimeout: () => {}
  };
  vm.createContext(sandbox);

  const { PromptTemplatesManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/prompts/prompt_templates.ts"), sandbox);
  sandbox.window.GmcPromptTemplatesManager = PromptTemplatesManager;
  const { GitCommitUiHelper } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/git/git_commit_ui.ts"), sandbox);
  const { ContentEventsController } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/runtime/content_events.ts"), sandbox);

  const testsBtn = createElement("BUTTON");
  testsBtn.click = () => { testsClicked += 1; };
  const els = {
    statusPill: createElement("BUTTON"), autoSyntaxBtn: createElement("BUTTON"), purgeBtn: createElement("BUTTON"),
    eventPill: createElement("BUTTON"), commitMsgBtn: createElement("BUTTON"), gitBtn: createElement("BUTTON"),
    newChatBtn: createElement("BUTTON"), exportBtn: createElement("BUTTON"), testsBtn,
    testLogBtn: createElement("BUTTON"), yesBtn: createElement("BUTTON"), nextBtn: createElement("BUTTON"),
    excuseBtn: createElement("BUTTON")
  };
  const ctrl = new ContentEventsController({
    els,
    blockManager: { copyAndPurgeAll: () => { purgeAllCalls += 1; }, purgeAll: () => {}, resetAutoSuiteQuota: () => { resetQuotaCalls += 1; } },
    chatInjector: { insertPrompt: (txt, auto) => prompts.push({ txt, auto }) },
    gitManager: { panelEl: null, uiHelper: new GitCommitUiHelper(null), buildCommitMessageOnlyPrompt: () => "COMMIT" },
    exportMenu: { menuEl: null, toggle: (cb, folders) => cb("skeleton", folders.slice(0, 1)) },
    testActions: { panel: { toggle: () => {} } },
    composerUi: { pickExcuse: () => "Excuse" },
    sendBgMessage: (msg, cb) => {
      if (msg.type === "GET_SYNTAX_ERROR") cb({ ok: true, syntax_error: { file: "app.py", message: "SyntaxError", snippet: "> 1: def x(" } });
      else if (msg.type === "EXPORT_FOLDERS") cb({ ok: true, folders: ["ChromeAI", "export"] });
    },
    setBtnState: () => {},
    triggerProjectExport: (m, sub) => { exportArgs = { m, sub }; },
    updateIndicators: () => {},
    getWatcherState: () => state,
    setWatcherState: (s) => { state = s; },
    isStarting: () => false,
    setStarting: () => {},
    clearCommitMsgFlag: () => {}
  });
  ctrl.bindAll();
  assert.equal(ctrl.auto.autoFixEnabled, true);
  ctrl.handleStateUpdate({ running: true, hasSyntaxError: true, lastEvent: "[SYNTAXE] app.py (ligne 1)" });
  assert.equal(prompts.length, 1);
  els.autoSyntaxBtn.click();
  assert.equal(ctrl.auto.autoFixEnabled, false);
  els.exportBtn.click();
  assert.deepEqual(exportArgs, { m: "skeleton", sub: ["ChromeAI"] });
  els.nextBtn.click();
  assert.deepEqual(prompts.at(-1), { txt: "Continue", auto: true });

  docListeners.keydown({ altKey: true, ctrlKey: false, metaKey: false, key: "p", preventDefault() {} });
  docListeners.keydown({ altKey: true, ctrlKey: false, metaKey: false, key: "s", preventDefault() {} });
  assert.deepEqual(prompts.at(-1), { txt: "Continue", auto: true });
  assert.equal(prompts.some((p) => p.txt === "Suite"), false);
  assert.ok(resetQuotaCalls >= 2);
  docListeners.keydown({ altKey: true, ctrlKey: false, metaKey: false, key: "t", preventDefault() {} });
  assert.equal(purgeAllCalls, 1);
  assert.equal(testsClicked, 1);

  els.newChatBtn.click();
  assert.equal(confirmCalls, 1);
  assert.equal(sandbox.window.location.href, startHref);
  confirmReply = true;
  els.newChatBtn.click();
  assert.equal(confirmCalls, 2);
  assert.equal(removedKey, "pendingFreshExportAt");
  assert.equal(sandbox.window.location.href, `${baseOrigin}/search?udm=50`);
});

test("startWatcherFromPill affiche la popin d'erreur et la commande install_native_host.py si missingHost", () => {
  const { document, body, createElement } = createDomEnvironment();
  const installCmd = 'python "C:\\git\\tools\\watch_clipboard\\install_native_host.py" ext-abc';
  const sandbox = {
    window: {},
    document,
    chrome: { storage: { local: { get: (_k, cb) => cb({ savedExtraArgs: "" }), set() {} } } },
    setTimeout: () => {}
  };
  vm.createContext(sandbox);

  const { ContentEventsController } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/runtime/content_events.ts"), sandbox);
  const statusPill = createElement("BUTTON");
  let starting = false;
  const ctrl = new ContentEventsController({
    els: { statusPill },
    blockManager: { resetAutoSuiteQuota() {}, copyAndPurgeAll() {}, purgeAll() {} },
    chatInjector: { insertPrompt() {} },
    gitManager: {},
    exportMenu: null,
    testActions: { panel: { toggle() {} } },
    composerUi: { pickExcuse: () => "" },
    sendBgMessage: (msg, cb) => {
      if (msg.type === "START_WATCHER") {
        cb({ ok: false, missingHost: true, error: "Specified native messaging host not found.", installCommand: installCmd });
      }
    },
    setBtnState() {},
    triggerProjectExport() {},
    updateIndicators() {},
    getWatcherState: () => ({ running: false }),
    setWatcherState() {},
    isStarting: () => starting,
    setStarting: (v) => { starting = v; },
    clearCommitMsgFlag() {}
  });
  ctrl.bindAll();
  statusPill.click();
  assert.equal(body.children.length, 1);
  const errPanel = body.children.at(0);
  assert.equal(errPanel.className, "gmc-git-panel gmc-start-error-panel");
  assert.equal(errPanel.children.at(0).textContent, "⚠️ Autorisation Native Messaging requise");
  assert.equal(errPanel.children.at(1).children.at(2).textContent, installCmd);
});

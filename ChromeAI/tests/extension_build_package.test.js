// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

/** Charge ContentEventsController avec un vrai TestActionsController. */
function loadBuildController(sendBgImpl) {
  const { document, body, createElement } = createDomEnvironment();
  const prompts = [];
  const timers = [];
  const intervals = [];
  const sandbox = {
    window: { location: { href: "https://www.google.com" } },
    document,
    chrome: { storage: { local: { get: (_k, cb) => cb?.({}), set() {} } } },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout() {},
    setInterval(fn) { intervals.push(fn); return intervals.length; },
    clearInterval() {}
  };
  vm.createContext(sandbox);
  const { TestActionsController } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/tests/test_actions.ts"), sandbox);
  const { ContentEventsController } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/runtime/content_events.ts"), sandbox);
  const buildBtn = createElement("BUTTON");
  const testsBtn = createElement("BUTTON");
  const fakeChat = {
    insertPrompt: (txt, auto) => { prompts.push({ txt, auto }); return true; },
    insertTestResults: (txt, auto) => { prompts.push({ txt, auto }); return true; }
  };
  const testActions = new TestActionsController(
    fakeChat, sendBgImpl, () => {},
    { testsBtn, rerunFailedBtn: createElement("BUTTON"), coverageBtn: createElement("BUTTON") },
    () => ({ running: true, hasBuildPackage: true }), () => {}
  );
  const els = {
    statusPill: createElement("BUTTON"), autoSyntaxBtn: createElement("BUTTON"),
    purgeBtn: createElement("BUTTON"), eventPill: createElement("BUTTON"),
    commitMsgBtn: createElement("BUTTON"), gitBtn: createElement("BUTTON"),
    exportBtn: createElement("BUTTON"), testsBtn, testLogBtn: createElement("BUTTON"),
    yesBtn: createElement("BUTTON"), nextBtn: createElement("BUTTON"),
    excuseBtn: createElement("BUTTON"), buildBtn
  };
  const ctrl = new ContentEventsController({
    els,
    blockManager: { resetAutoSuiteQuota() {}, copyAndPurgeAll() {}, purgeAll() {} },
    chatInjector: fakeChat,
    gitManager: { panelEl: null },
    exportMenu: null,
    testActions,
    composerUi: { pickExcuse: () => "" },
    sendBgMessage: sendBgImpl,
    setBtnState() {},
    triggerProjectExport() {},
    updateIndicators() {},
    getWatcherState: () => ({ running: true, hasBuildPackage: true }),
    setWatcherState() {},
    isStarting: () => false,
    setStarting() {},
    clearCommitMsgFlag() {}
  });
  ctrl.bindAll();
  return { body, buildBtn, prompts, intervals };
}
test("ContentEventsController streame les logs de build_package.py en direct et arrête", () => {
  const { body, buildBtn, intervals } = loadBuildController((msg, cb) => {
    if (msg.type === "START_BUILD_PACKAGE") cb?.({ ok: true });
    else if (msg.type === "POLL_BUILD_STREAM") {
      cb?.({ ok: true, running: true, chunk: "Compilation PyInstaller...", offset: 25 });
    } else if (msg.type === "STOP_BUILD_PACKAGE") {
      cb?.({ ok: true });
    }
  });
  buildBtn.click();
  intervals.at(-1)?.();
  assert.equal(body.children.length, 1);
  const stopBtn = body.querySelector(".gmc-git-btn-stop");
  assert.ok(stopBtn);
  stopBtn.click();
});

test("ContentEventsController affiche l'échec de build_package.py et l'envoie à l'IA", () => {
  const { body, buildBtn, prompts, intervals } = loadBuildController((msg, cb) => {
    if (msg.type === "START_BUILD_PACKAGE") cb?.({ ok: true });
    else if (msg.type === "POLL_BUILD_STREAM") {
      cb?.({ ok: true, running: false, passed: false, output: "ERROR: ModuleNotFoundError" });
    }
  });
  buildBtn.click();
  intervals.at(-1)?.();
  assert.equal(body.children.length, 1);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0].txt, /ModuleNotFoundError/);
});

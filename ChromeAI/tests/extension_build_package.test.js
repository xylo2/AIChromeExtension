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
  const btnStates = [];
  const sandbox = {
    window: { location: { href: "https://www.google.com" } },
    document,
    chrome: { storage: { local: { get: (_k, cb) => cb?.({}), set() {} } } },
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {},
    setInterval(fn) { intervals.push(fn); return intervals.length; },
    clearInterval() {}
  };
  vm.createContext(sandbox);
  const actionsPath = path.join(EXTENSION_DIR, "src/content/tests/test_actions.ts");
  const eventsPath = path.join(EXTENSION_DIR, "src/content/runtime/content_events.ts");
  const { TestActionsController } = runModuleInContext(actionsPath, sandbox);
  const { ContentEventsController } = runModuleInContext(eventsPath, sandbox);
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
    setBtnState: (btn, state, label) => btnStates.push({ btn, state, label }),
    triggerProjectExport() {},
    updateIndicators() {},
    getWatcherState: () => ({ running: true, hasBuildPackage: true }),
    setWatcherState() {},
    isStarting: () => false,
    setStarting() {},
    clearCommitMsgFlag() {}
  });
  ctrl.bindAll();
  return { body, buildBtn, prompts, timers, intervals, btnStates };
}
test("ContentEventsController streame les logs de build_package.py et arrête", () => {
  const sentMsgs = [];
  const { body, buildBtn, intervals, btnStates } = loadBuildController((msg, cb) => {
    sentMsgs.push(msg);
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
  assert.equal(sentMsgs.some((m) => m.type === "STOP_BUILD_PACKAGE"), true);
  assert.equal(btnStates.at(-1)?.state, "running");
});

test("ContentEventsController affiche le succès Package OK et réinitialise", () => {
  const { buildBtn, timers, intervals, btnStates } = loadBuildController((msg, cb) => {
    if (msg.type === "START_BUILD_PACKAGE") cb?.({ ok: true });
    else if (msg.type === "POLL_BUILD_STREAM") {
      cb?.({ ok: true, running: false, passed: true, output: "dist/app.exe généré" });
    }
  });
  buildBtn.click();
  intervals.at(-1)?.();
  assert.equal(btnStates.at(-1)?.state, "pass");
  assert.equal(btnStates.at(-1)?.label, "✅ Package OK");
  const resetTimer = timers.find((t) => t.ms === 2500);
  assert.ok(resetTimer);
  resetTimer.fn();
  assert.equal(btnStates.at(-1)?.state, null);
});

test("ContentEventsController affiche l'échec et tronque à 3200 caractères", () => {
  const longOutput = "E".repeat(3500);
  const { body, buildBtn, prompts, intervals } = loadBuildController((msg, cb) => {
    if (msg.type === "START_BUILD_PACKAGE") cb?.({ ok: true });
    else if (msg.type === "POLL_BUILD_STREAM") {
      cb?.({ ok: true, running: false, passed: false, output: longOutput });
    }
  });
  buildBtn.click();
  intervals.at(-1)?.();
  assert.equal(body.children.length, 1);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0].txt, /\[\.\.\. tronqué \.\.\.\]/);
  assert.equal(prompts[0].txt.includes("E".repeat(3250)), false);
});

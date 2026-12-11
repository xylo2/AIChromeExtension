// Lancer avec : node --test tools/ChromeAI/tests/extension_budget_guided.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("TokenBudgetManager persiste, reste monotone sur transition SPA/2e export et gère DeepSeek 128k", () => {
  const store = {};
  const loc = { href: "https://www.google.com", host: "https://www.google.com", hostname: "https://www.google.com", pathname: "/search" };
  const sandbox = {
    window: { location: loc },
    document: { querySelectorAll: () => [] },
    chrome: {
      storage: {
        local: {
          get: (keys, cb) => {
            const list = Array.isArray(keys) ? keys : [keys];
            const out = {};
            for (const k of list) out[k] = store[k];
            cb(out);
          },
          set: (obj, cb) => { Object.assign(store, obj); if (cb) cb(); },
          remove: (k, cb) => { delete store[k]; if (cb) cb(); }
        }
      }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "token_budget_storage.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "token_budget.js"), "utf-8"), sandbox);

  const mgr = new sandbox.window.GmcTokenBudgetManager();
  assert.equal(mgr.getMaxContextTokens(), 1000000);
  mgr.syncFromStorage();
  mgr.recordPayload("x".repeat(35000));
  const afterFirstExport = mgr.getTotalTokens();
  assert.ok(afterFirstExport >= 11000);

  loc.href = "https://www.google.com";
  mgr.syncFromStorage();
  assert.equal(mgr.getTotalTokens(), afterFirstExport);

  mgr.recordPayload("x".repeat(35000));
  const afterSecondExport = mgr.getTotalTokens();
  assert.ok(afterSecondExport > afterFirstExport);

  mgr.syncFromStorage();
  assert.equal(mgr.getTotalTokens(), afterSecondExport);
  assert.ok(mgr.buildVerificationPrompt().includes("tokens"));

  mgr.recordPurgedBlock("file_a.py|14000", 14000);
  const afterPurge = mgr.getTotalTokens();
  mgr.recordPurgedBlock("file_a.py|14000", 14000);
  assert.equal(mgr.getTotalTokens(), afterPurge);

  const dsRoot = ["deepseek", "com"].join(".");
  loc.hostname = "chat." + dsRoot;
  loc.href = "https://" + loc.hostname + "/a/chat/s/thread-1";
  assert.equal(mgr.getMaxContextTokens(), 128000);
  assert.ok(mgr.formatBadgeState().label.includes("/ 128k"));

  loc.hostname = "https://www.google.com";
  loc.href = "https://www.google.com";
  const mgr2 = new sandbox.window.GmcTokenBudgetManager();
  mgr2.recordPendingFreshExport("y".repeat(70000));
  mgr2.syncFromStorage();
  assert.ok(mgr2.getTotalTokens() >= 21000);
  assert.equal(mgr2.formatBadgeState().level, "pass");
});
test("ExportMenuManager, TestActionsController, clic pastille budget et ComposerQuickButtonsManager", () => {
  const appended = []; const prompts = []; const sentBg = [];
  const makeEl = (tag = "DIV") => ({
    tagName: tag, className: "", textContent: "", title: "", type: "", checked: false, disabled: false, style: {}, children: [], listeners: {},
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); }, contains(c) { return this.set.has(c); } },
    append(...items) { items.forEach((it) => this.appendChild(it)); },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() { const i = appended.indexOf(this); if (i >= 0) appended.splice(i, 1); }
  });
  const sandbox = {
    window: { location: { href: "https://www.google.com", host: "https://www.google.com", pathname: "/search" } },
    document: { createElement: makeEl, body: { appendChild(el) { appended.push(el); } }, addEventListener() {}, querySelectorAll: () => [] },
    chrome: { storage: { local: { get: (_k, cb) => cb?.({}), set() {} } } },
    setTimeout: () => {}, clearTimeout: () => {}, setInterval: () => {}, clearInterval: () => {}
  };
  vm.createContext(sandbox);
  for (const mod of ["token_budget_storage.js", "token_budget.js", "export_prompt_helper.js", "export_menu.js", "test_panel.js", "test_actions_helper.js", "test_runner_launcher.js", "test_actions.js", "composer_buttons.js", "cycle_quota_helper.js", "cycle_directives.js", "cycle_action_runner.js", "cycle_automation.js", "content_automation.js", "build_package_runner.js", "content_events.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const budget = new sandbox.window.GmcTokenBudgetManager();
  assert.equal(budget.getRecommendedExportMode(), "full");
  budget.recordPayload("z".repeat(1800000));
  assert.equal(budget.getRecommendedExportMode(), "skeleton");
  budget.recordPayload("z".repeat(800000));
  assert.equal(budget.getRecommendedExportMode(), "skeleton");

  const menu = new sandbox.window.GmcExportMenuManager(budget);
  let chosen = null;
  menu.toggle((mode, subs) => { chosen = { mode, subs: Array.from(subs) }; }, ["src", "tests"], "MonProj");
  assert.equal(appended.length, 1);
  assert.equal(menu.MODES.some((m) => m.id === "modified"), false);
  appended.at(0).children.at(2).children.at(0).listeners.click();
  assert.deepEqual(chosen, { mode: "skeleton", subs: [] });

  const testsBtn = makeEl("BUTTON");
  const covBtn = makeEl("BUTTON");
  const fakeChat = {
    insertPrompt(txt, auto) { prompts.push({ txt, auto }); return true; },
    insertTestResults(txt, auto) { prompts.push({ txt, auto }); return true; }
  };
  const testCtrl = new sandbox.window.GmcTestActionsController(
    fakeChat, (m, cb) => { sentBg.push(m); if (cb) cb({ ok: true, args: [] }); }, () => {},
    { testsBtn, coverageBtn: covBtn }, () => ({ running: true, hasRunTestsClip: true }), () => {}, budget
  );
  testCtrl.lastUncoveredReport = "COUVERTURE GLOBALE : 82.0%\n- app.py : 10-12";
  testCtrl.lastTestsPassed = true;
  testCtrl.renderCoverageIndicator();
  assert.equal(covBtn.style.display, "inline-flex");
  covBtn.listeners.click();
  assert.equal(prompts.length, 1);
  assert.equal(covBtn.style.display, "none");

  const budgetPill = makeEl("BUTTON");
  const els = { budgetPill, statusPill: makeEl("SPAN"), autoSyntaxBtn: makeEl("BUTTON"), autoTestBtn: makeEl("BUTTON"), purgeBtn: makeEl("BUTTON"), eventPill: makeEl("SPAN"), commitMsgBtn: makeEl("BUTTON"), gitBtn: makeEl("BUTTON"), exportBtn: makeEl("BUTTON"), testsBtn, testLogBtn: makeEl("BUTTON"), yesBtn: makeEl("BUTTON"), nextBtn: makeEl("BUTTON"), excuseBtn: makeEl("BUTTON") };
  const evCtrl = new sandbox.window.GmcContentEventsController({
    els, blockManager: { resetAutoSuiteQuota() {}, purgeAll() {} }, chatInjector: fakeChat,
    gitManager: { buildCommitMessageOnlyPrompt: () => "" }, exportMenu: null, testActions: testCtrl,
    composerUi: { pickExcuse: () => "" }, eventHistoryPanel: null, tokenBudget: budget,
    sendBgMessage() {}, setBtnState() {}, triggerProjectExport() {}, updateIndicators() {},
    getWatcherState: () => ({ running: true }), setWatcherState() {}, isStarting: () => false,
    setStarting() {}, canRequestCommitMsg: () => false, clearCommitMsgFlag() {}
  });
  evCtrl.bindAll();
  const beforeClickTokens = budget.getTotalTokens();
  budgetPill.listeners.click();
  assert.ok(budget.getTotalTokens() >= beforeClickTokens);
  assert.ok(prompts.at(-1).txt.includes("estimation"));

  const quickMgr = new sandbox.window.GmcComposerQuickButtonsManager(fakeChat, null, null, budget);
  assert.equal(quickMgr.resolveGuidedAction({ watcherState: { running: true, hasSyntaxError: true } }).id, "fix_syntax");
  assert.equal(quickMgr.resolveGuidedAction({ watcherState: { running: true }, canCommitMsg: true }), null);
  assert.equal(quickMgr.resolveGuidedAction({ watcherState: { running: true, hasRunTestsClip: true } }), null);
});

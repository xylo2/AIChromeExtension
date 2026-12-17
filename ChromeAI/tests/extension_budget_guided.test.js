// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/extension_budget_guided.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("TokenBudgetManager persiste, reste monotone sur transition SPA/2e export et gère DeepSeek 128k", () => {
  const store = {};
  const googleHost = ["www", "google", "com"].join(".");
  const googleHref = "https://" + googleHost;
  const loc = {
    href: googleHref,
    host: googleHost,
    hostname: googleHost,
    pathname: "/search"
  };

  const sandbox = {
    window: { location: loc },
    document: { querySelectorAll: () => [] },
    chrome: {
      runtime: { id: "ext-budget", lastError: null },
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

  const { TokenBudgetManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/budget/token_budget.ts"),
    sandbox
  );

  const mgr = new TokenBudgetManager();
  assert.equal(mgr.getMaxContextTokens(), 1000000);
  mgr.syncFromStorage();
  mgr.recordPayload("x".repeat(35000));
  const afterFirstExport = mgr.getTotalTokens();
  assert.ok(afterFirstExport >= 11000);

  loc.href = googleHref;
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

  loc.hostname = googleHost;
  loc.href = googleHref;
  const mgr2 = new TokenBudgetManager();
  mgr2.sessionStartTs += 5000;
  mgr2.recordPendingFreshExport("y".repeat(70000));
  mgr2.syncFromStorage();
  assert.ok(mgr2.getTotalTokens() >= 21000);
  assert.equal(mgr2.formatBadgeState().level, "pass");
});
test("ExportMenuManager, TestActionsController, clic pastille budget et ComposerQuickButtonsManager", () => {
  const { document, body, createElement } = createDomEnvironment();
  const googleHost = ["www", "google", "com"].join(".");
  const prompts = [];
  const sentBg = [];

  const sandbox = {
    window: { location: { href: "https://" + googleHost, host: googleHost, pathname: "/search" } },
    document,
    chrome: { storage: { local: { get: (_k, cb) => cb?.({}), set() {} } } },
    setTimeout: () => {},
    clearTimeout: () => {},
    setInterval: () => {},
    clearInterval: () => {}
  };
  vm.createContext(sandbox);

  const { TokenBudgetManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/budget/token_budget.ts"),
    sandbox
  );
  const { ExportMenuManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/export/export_menu.ts"),
    sandbox
  );
  const { TestActionsController } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/tests/test_actions.ts"),
    sandbox
  );
  const { ComposerQuickButtonsManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/composer/composer_ui.ts"),
    sandbox
  );
  const { ContentEventsController } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/runtime/content_events.ts"),
    sandbox
  );

  const budget = new TokenBudgetManager();
  assert.equal(budget.getRecommendedExportMode(), "full");
  budget.recordPayload("z".repeat(1800000));
  assert.equal(budget.getRecommendedExportMode(), "skeleton");

  const menu = new ExportMenuManager(budget);
  let chosen = null;
  menu.toggle((mode, subs) => { chosen = { mode, subs: Array.from(subs) }; }, ["src", "tests"], "MonProj");
  assert.equal(body.children.length, 1);
  assert.equal(menu.MODES.some((m) => m.id === "modified"), false);
  body.querySelector(".gmc-export-mode-btn").click();
  assert.deepEqual(chosen, { mode: "skeleton", subs: [] });

  const testsBtn = createElement("BUTTON");
  const covBtn = createElement("BUTTON");
  const fakeChat = {
    insertPrompt(txt, auto) { prompts.push({ txt, auto }); return true; },
    insertTestResults(txt, auto) { prompts.push({ txt, auto }); return true; }
  };

  const testCtrl = new TestActionsController(
    fakeChat,
    (m, cb) => { sentBg.push(m); if (cb) cb({ ok: true, args: [] }); },
    () => {},
    { testsBtn, coverageBtn: covBtn },
    () => ({ running: true, hasRunTestsClip: true }),
    () => {},
    budget
  );
  testCtrl.lastUncoveredReport = "COUVERTURE GLOBALE : 82.0%\n- app.py : 10-12";
  testCtrl.lastTestsPassed = true;
  testCtrl.renderCoverageIndicator();
  assert.equal(covBtn.style.display, "inline-flex");
  covBtn.click();
  assert.equal(prompts.length, 1);
  assert.equal(covBtn.style.display, "none");

  const budgetPill = createElement("BUTTON");
  const els = {
    budgetPill,
    statusPill: createElement("SPAN"),
    autoSyntaxBtn: createElement("BUTTON"),
    autoTestBtn: createElement("BUTTON"),
    purgeBtn: createElement("BUTTON"),
    eventPill: createElement("SPAN"),
    commitMsgBtn: createElement("BUTTON"),
    gitBtn: createElement("BUTTON"),
    exportBtn: createElement("BUTTON"),
    testsBtn,
    testLogBtn: createElement("BUTTON"),
    yesBtn: createElement("BUTTON"),
    nextBtn: createElement("BUTTON"),
    excuseBtn: createElement("BUTTON")
  };

  const evCtrl = new ContentEventsController({
    els,
    blockManager: { resetAutoSuiteQuota() {}, purgeAll() {} },
    chatInjector: fakeChat,
    gitManager: { buildCommitMessageOnlyPrompt: () => "" },
    exportMenu: null,
    testActions: testCtrl,
    composerUi: { pickExcuse: () => "" },
    eventHistoryPanel: null,
    tokenBudget: budget,
    sendBgMessage() {},
    setBtnState() {},
    triggerProjectExport() {},
    updateIndicators() {},
    getWatcherState: () => ({ running: true }),
    setWatcherState() {},
    isStarting: () => false,
    setStarting() {},
    canRequestCommitMsg: () => false,
    clearCommitMsgFlag() {}
  });
  evCtrl.bindAll();

  const beforeClickTokens = budget.getTotalTokens();
  budgetPill.click();
  assert.ok(budget.getTotalTokens() >= beforeClickTokens);
  assert.ok(prompts.at(-1).txt.includes("estimation"));

  const quickMgr = new ComposerQuickButtonsManager(fakeChat, null, null, budget);
  assert.equal(
    quickMgr.resolveGuidedAction({ watcherState: { running: true, hasSyntaxError: true } }).id,
    "fix_syntax"
  );
  assert.equal(quickMgr.resolveGuidedAction({ watcherState: { running: true }, canCommitMsg: true }), null);
});

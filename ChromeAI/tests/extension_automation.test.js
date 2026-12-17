// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/extension_automation.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("Cycle automatique complet et Auto-fix", async () => {
  const { document, createElement } = createDomEnvironment();
  const prompts = [];
  const timers = [];
  let testsClicked = 0;
  let copyAllCalls = 0;
  let unpurgedList = [];
  let proseText = "";
  let streamingActive = false;
  let budgetRatio = 0.2;

  const makeTurn = () => ({
    closest: () => null,
    children: [],
    querySelectorAll: () => (
      proseText
        ? [{ textContent: proseText, closest: () => null, children: [] }]
        : []
    ),
    get textContent() { return proseText; }
  });

  const stopBtn = { offsetParent: {}, disabled: false, closest: () => null };
  const sandbox = {
    window: {},
    require,
    __dirname: EXTENSION_DIR,
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async () => {} } },
    document: {
      ...document,
      querySelectorAll: (sel) => {
        if (sel.includes("Arrêter")) return streamingActive ? [stopBtn] : [];
        return (sel.includes(".mZJni") || sel.includes(".ds-markdown")) && proseText ? [makeTurn()] : [];
      }
    },
    chrome: {
      storage: {
        local: {
          get: (_k, cb) => cb({ gmcAutoCycle: true, gmcAutoFix: true }),
          set() {}
        }
      }
    },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout() {}
  };
  vm.createContext(sandbox);

  const { PromptTemplatesManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/prompts/prompt_templates.ts"), sandbox);
  sandbox.window.GmcPromptTemplatesManager = PromptTemplatesManager;
  const { ContentEventsController } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/runtime/content_events.ts"), sandbox);

  const testsBtn = createElement("BUTTON");
  testsBtn.click = () => { testsClicked += 1; };
  const els = {
    statusPill: createElement("BUTTON"), autoSyntaxBtn: createElement("BUTTON"), autoTestBtn: createElement("BUTTON"),
    purgeBtn: createElement("BUTTON"), eventPill: createElement("BUTTON"), commitMsgBtn: createElement("BUTTON"),
    gitBtn: createElement("BUTTON"), exportBtn: createElement("BUTTON"), testsBtn,
    testLogBtn: createElement("BUTTON"), yesBtn: createElement("BUTTON"), nextBtn: createElement("BUTTON"),
    excuseBtn: createElement("BUTTON")
  };
  const fakeChat = {
    insertPrompt: (txt, auto) => { prompts.push({ txt, auto }); return true; },
    insertTestResults: (t, a) => { prompts.push({ txt: t, auto: a }); return true; },
    dropFile() {}
  };
  const okSt = {
    running: true, hasGit: true, hasRunTestsClip: true,
    hasSyntaxError: false, lastEvent: "[OK] clean.py",
    recentEvents: ["[OK] clean.py"]
  };
  let state = { ...okSt, lastEvent: "[OK] init.py", recentEvents: ["[OK] init.py"] };
  const sendBg = (msg, cb) => {
    if (msg.type === "GET_SYNTAX_ERROR") {
      cb({ ok: true, syntax_error: { file: "bad.py", message: "SyntaxError", snippet: "> 1: x(" } });
    }
  };
  const ctrl = new ContentEventsController({
    els, tokenBudget: { getUsageRatio: () => budgetRatio, recordPayload() {} },
    blockManager: {
      resetAutoSuiteQuota() {}, copyAndPurgeAll() { copyAllCalls += 1; },
      purgeAll() {}, getUnpurgedBlocks: () => unpurgedList,
      getUnpurgedCount: () => unpurgedList.length,
      isSpilledItem: (b) => Boolean(b.hasSpill)
    },
    chatInjector: fakeChat, gitManager: { panelEl: null }, exportMenu: null,
    testActions: { panel: { toggle() {}, isRunning: false } },
    composerUi: { pickExcuse: () => "x" },
    eventHistoryPanel: null, sendBgMessage: sendBg, setBtnState() {},
    triggerProjectExport() {}, updateIndicators() {},
    getWatcherState: () => state, setWatcherState: (s) => { state = s; },
    isStarting: () => false, setStarting() {},
    canRequestCommitMsg: () => false, clearCommitMsgFlag() {}
  });
  ctrl.bindAll();
  assert.equal(els.autoTestBtn.textContent, "⏸️ Cycle (1er bloc)");
  unpurgedList = [{ headerName: "old.py", hasSpill: false }];
  ctrl.processScannedBlocks();
  assert.equal(copyAllCalls, 0);
  streamingActive = true;
  unpurgedList = [{ headerName: "clean.py", hasSpill: false }];
  ctrl.auto.notifyManualBlockCopy();
  assert.equal(copyAllCalls, 0);
  streamingActive = false;
  timers.at(-1)();
  assert.equal(copyAllCalls, 1);
  assert.equal(ctrl.auto.cycle.CLEAN_COPY_DEBOUNCE_MS, 180);
  unpurgedList = [];
  proseText = "Réponds Continue pour recevoir la partie suivante.";
  ctrl.handleStateUpdate(okSt);
  assert.ok(prompts.at(-1).txt.startsWith("Continue (et pour tes livraisons"));
  proseText = "Veux-tu que je passe à tools/ChromeAI/helper.js ?";
  ctrl.handleStateUpdate({ ...okSt, lastEvent: "[OK] step2.py" });
  timers.at(-1)();
  assert.deepEqual(prompts.at(-1), { txt: "Continue", auto: true });
  proseText = "Tous les fichiers sont prêts, tu peux maintenant lancer les tests.";
  ctrl.handleStateUpdate(okSt);
  assert.equal(testsClicked, 1);
  ctrl.auto.cycle.onAutoTestRunResult(true);
  assert.equal(prompts.at(-1).txt, "Les tests sont OK. Les tests sont-ils pertinents ?");
  assert.equal(ctrl.auto.autoCycleEnabled, false);
  els.autoTestBtn.click();
  ctrl.auto.notifyManualBlockCopy();
  budgetRatio = 0.76;
  proseText = "Dis-moi Continue pour la suite.";
  ctrl.handleStateUpdate({ ...okSt });
  assert.ok(!ctrl.auto.autoCycleEnabled && prompts.at(-1).txt.includes("75 %"));
  budgetRatio = 0.2;
  els.autoTestBtn.click();
  ctrl.auto.notifyManualBlockCopy();
  ctrl.auto.cycle.autoTurnsCount = 12;
  proseText = "Réponds Continue pour avancer.";
  ctrl.handleStateUpdate({ ...okSt });
  assert.ok(!ctrl.auto.autoCycleEnabled && prompts.at(-1).txt.includes("12 tours"));
  for (let ln = 1; ln <= 3; ln += 1) {
    ctrl.handleStateUpdate({
      running: true, hasSyntaxError: true,
      lastEvent: `[SYNTAXE] bad.py (ligne ${ln})`,
      recentEvents: [`[SYNTAXE] bad.py (ligne ${ln})`]
    });
  }
  assert.equal(prompts.filter((p) => p.txt.includes("bad.py")).length, 2);
});
test("Correctifs Lot 1 : crédit, tests, Fix OFF et purge", () => {
  const { document, createElement } = createDomEnvironment();
  const prompts = [];
  const timers = [];
  let unpurgedList = [];
  let proseText = "";

  const makeTurn = () => ({
    closest: () => null,
    children: [],
    querySelectorAll: () => [
      { textContent: proseText, closest: () => null, children: [] }
    ],
    get textContent() { return proseText; }
  });

  const sandbox = {
    window: { location: { hostname: ["www", "google", "com"].join(".") } },
    require,
    __dirname: EXTENSION_DIR,
    document: {
      ...document,
      querySelectorAll: (s) => ((s.includes(".mZJni") || s.includes(".ds-markdown")) && proseText ? [makeTurn()] : [])
    },
    MutationObserver: class { observe() {} disconnect() {} },
    chrome: {
      runtime: { id: "ext-1", onMessage: { addListener() {} }, sendMessage() {} },
      storage: {
        onChanged: { addListener() {} },
        local: { get: (_k, cb) => cb?.({ gmcAutoCycle: true, gmcAutoFix: true }), set() {} }
      }
    },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {}
  };
  vm.createContext(sandbox);

  const { ContentEventsController } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/runtime/content_events.ts"),
    sandbox
  );

  const els = {
    statusPill: createElement("BUTTON"), autoSyntaxBtn: createElement("BUTTON"), autoTestBtn: createElement("BUTTON"),
    purgeBtn: createElement("BUTTON"), eventPill: createElement("BUTTON"), commitMsgBtn: createElement("BUTTON"),
    gitBtn: createElement("BUTTON"), exportBtn: createElement("BUTTON"), testsBtn: createElement("BUTTON"),
    testLogBtn: createElement("BUTTON"), yesBtn: createElement("BUTTON"), nextBtn: createElement("BUTTON"),
    excuseBtn: createElement("BUTTON")
  };
  let state = { running: false, hasRunTestsClip: true, lastEvent: "[OK] a.py", recentEvents: ["[OK] a.py"] };
  const ctrl = new ContentEventsController({
    els,
    tokenBudget: { getUsageRatio: () => 0.1, recordPayload() {} },
    blockManager: {
      resetAutoSuiteQuota() {},
      copyAndPurgeAll() { unpurgedList = []; return 1; },
      purgeAll() {},
      getUnpurgedBlocks: () => unpurgedList,
      getUnpurgedCount: () => unpurgedList.length,
      isSpilledItem: () => false
    },
    chatInjector: { insertPrompt: (t) => { prompts.push(t); return true; }, findChatInputElement: () => null },
    gitManager: { scanCommitBlocks() {}, close() {} },
    exportMenu: null,
    testActions: { panel: { toggle() {}, isRunning: false }, getBlockingStatusReason: () => "incomplet", invalidateOnNewFiles() {}, renderCoverageIndicator() {} },
    composerUi: { pickExcuse: () => "", resolveGuidedAction: () => null, mount() {}, groupEl: createElement("DIV") },
    eventHistoryPanel: null,
    sendBgMessage() {},
    setBtnState() {},
    triggerProjectExport() {},
    updateIndicators() {},
    getWatcherState: () => state,
    setWatcherState: (s) => { state = s; },
    isStarting: () => false,
    setStarting() {},
    clearCommitMsgFlag() {}
  });
  ctrl.bindAll();
  els.autoSyntaxBtn.click();
  ctrl.handleStateUpdate({ ...state, running: true });
  assert.equal(ctrl.auto.autoFixEnabled, false);
  ctrl.auto.notifyManualBlockCopy();
  proseText = "Réponds Continue pour la suite.";
  unpurgedList = [{ headerName: "step1.py", hasSpill: false }];
  ctrl.processScannedBlocks();
  timers.at(-1)();
  ctrl.handleStateUpdate({ ...state, running: true, lastEvent: "[OK] step1.py", recentEvents: ["[OK] step1.py"] });
  assert.equal(ctrl.auto.cycle.autoTurnsCount, 1);
  els.testsBtn.disabled = true;
  proseText = "Tous les fichiers sont prêts, tu peux maintenant lancer les tests.";
  ctrl.handleStateUpdate({ ...state, running: true, lastEvent: "[OK] step2.py", recentEvents: ["[OK] step2.py"] });
  assert.equal(ctrl.auto.autoCycleEnabled, false);
  assert.match(prompts.at(-1), /tests bloqué/);
});

// Lancer avec : node --test tools/ChromeAI/tests/extension_automation.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("Cycle automatique complet et Auto-fix", async () => {
  const prompts = [];
  const timers = [];
  const bgMsgs = [];
  let testsClicked = 0;
  let copyAllCalls = 0;
  let unpurgedList = [];
  let proseText = "";
  let streamingActive = false;
  let budgetRatio = 0.2;
  const makeBtn = () => ({
    textContent: "", disabled: false, style: {}, listeners: {},
    children: [],
    get firstChild() { return this.children.at(0) || null; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); },
    append(...items) { this.children.push(...items); },
    appendChild(c) { this.children.push(c); },
    setAttribute() {},
    classList: {
      set: new Set(),
      toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); },
      remove() {}, add() {}
    },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    click() { testsClicked += 1; },
    remove() {}
  });
  const makeTurn = () => ({
    closest: () => null, children: [],
    querySelectorAll: () => (
      proseText
        ? [{ textContent: proseText, closest: () => null, children: [] }]
        : []
    ),
    get textContent() { return proseText; }
  });
  const stopBtn = { offsetParent: {}, disabled: false, closest: () => null };
  const sandbox = {
    window: {}, require, __dirname: EXTENSION_DIR,
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async () => {} } },
    document: {
      addEventListener() {}, createElement: makeBtn,
      body: { appendChild() {} },
      querySelectorAll: (sel) => {
        if (sel.includes("Arrêter")) return streamingActive ? [stopBtn] : [];
        return sel.includes(".ds-markdown") && proseText ? [makeTurn()] : [];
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
  for (const mod of [
    "spill_heuristics.js", "spill_detector.js", "prompt_templates.js",
    "git_scan_ui_helper.js", "git_panel.js", "event_history_panel.js",
    "test_panel.js", "test_actions_helper.js", "test_runner_launcher.js",
    "test_actions.js", "suite_banner.js", "block_verifier.js",
    "block_controls_ui.js", "block_purge_helper.js", "block_manager.js",
    "cycle_quota_helper.js", "cycle_directives.js", "cycle_action_runner.js",
    "cycle_automation.js", "content_automation.js", "build_package_runner.js",
    "content_events_bindings.js", "content_events.js"
  ]) {
    const src = fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8");
    vm.runInContext(src, sandbox);
  }
  const els = {
    statusPill: makeBtn(), autoSyntaxBtn: makeBtn(), autoTestBtn: makeBtn(),
    purgeBtn: makeBtn(), eventPill: makeBtn(), commitMsgBtn: makeBtn(),
    gitBtn: makeBtn(), exportBtn: makeBtn(), testsBtn: makeBtn(),
    testLogBtn: makeBtn(), yesBtn: makeBtn(), nextBtn: makeBtn(),
    excuseBtn: makeBtn()
  };
  const fakeChat = {
    insertPrompt: (txt, auto) => { prompts.push({ txt, auto }); return true; },
    insertTestResults: (t, a) => { prompts.push({ txt: t, auto: a }); return true; },
    dropFile() {}
  };
  const gitMgr = new sandbox.window.GmcGitPanelManager(
    new sandbox.window.GmcSpillDetector(), fakeChat
  );
  const okSt = {
    running: true, hasGit: true, hasRunTestsClip: true,
    hasSyntaxError: false, lastEvent: "[OK] clean.py",
    recentEvents: ["[OK] clean.py"]
  };
  let state = { ...okSt, lastEvent: "[OK] init.py", recentEvents: ["[OK] init.py"] };
  const sendBg = (msg, cb) => {
    bgMsgs.push(msg);
    if (msg.type === "GET_SYNTAX_ERROR") {
      cb({
        ok: true,
        syntax_error: { file: "bad.py", message: "SyntaxError", snippet: "> 1: x(" }
      });
    }
  };
  const hist = new sandbox.window.GmcEventHistoryPanelManager(fakeChat, sendBg);
  const ctrl = new sandbox.window.GmcContentEventsController({
    els, tokenBudget: { getUsageRatio: () => budgetRatio, recordPayload() {} },
    blockManager: {
      resetAutoSuiteQuota() {}, copyAndPurgeAll() { copyAllCalls += 1; },
      purgeAll() {}, getUnpurgedBlocks: () => unpurgedList,
      getUnpurgedCount: () => unpurgedList.length,
      isSpilledItem: (b) => Boolean(b.hasSpill)
    },
    chatInjector: fakeChat, gitManager: gitMgr, exportMenu: null,
    testActions: { panel: { toggle() {}, isRunning: false } },
    composerUi: { pickExcuse: () => "x" },
    eventHistoryPanel: hist, sendBgMessage: sendBg, setBtnState() {},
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
  els.autoTestBtn.listeners.click();
  ctrl.auto.notifyManualBlockCopy();
  budgetRatio = 0.76;
  proseText = "Dis-moi Continue pour la suite.";
  ctrl.handleStateUpdate({ ...okSt });
  assert.ok(!ctrl.auto.autoCycleEnabled && prompts.at(-1).txt.includes("75 %"));
  budgetRatio = 0.2;
  els.autoTestBtn.listeners.click();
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
  assert.equal(prompts.filter((p) => p.txt.includes("Erreur de syntaxe")).length, 2);
});
test("Correctifs Lot 1 : crédit, tests, Fix OFF et purge", () => {
  const prompts = [];
  const timers = [];
  const docListeners = new Map();
  let unpurgedList = [];
  let proseText = "";
  const makeBtn = () => ({
    textContent: "", disabled: false, style: {}, listeners: {}, children: [],
    get firstChild() { return null; }, removeChild() {},
    append() {}, appendChild() {}, setAttribute() {}, removeAttribute() {},
    classList: { toggle() {}, remove() {}, add() {} },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    click() {}, remove() {}
  });
  const makeTurn = () => ({
    closest: () => null, children: [],
    querySelectorAll: () => [
      { textContent: proseText, closest: () => null, children: [] }
    ],
    get textContent() { return proseText; }
  });
  const sandbox = {
    window: { location: { hostname: ["www", "google", "com"].join(".") } },
    require, __dirname: EXTENSION_DIR,
    document: {
      hidden: false, body: makeBtn(), createElement: makeBtn,
      querySelector: () => null,
      querySelectorAll: (s) => (s.includes(".ds-markdown") && proseText ? [makeTurn()] : []),
      addEventListener(ev, fn) {
        if (!docListeners.has(ev)) docListeners.set(ev, new Set());
        docListeners.get(ev).add(fn);
      },
      removeEventListener(ev, fn) { docListeners.get(ev)?.delete(fn); }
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
    clearTimeout() {}, setInterval: () => 1, clearInterval() {}
  };
  vm.createContext(sandbox);
  for (const mod of [
    "cycle_quota_helper.js", "cycle_directives.js", "cycle_action_runner.js",
    "cycle_automation.js", "content_automation.js",
    "content_events_bindings.js", "content_events.js",
    "content_runtime_handlers.js", "content_bootstrap.js"
  ]) vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  const els = {
    statusPill: makeBtn(), autoSyntaxBtn: makeBtn(), autoTestBtn: makeBtn(),
    purgeBtn: makeBtn(), eventPill: makeBtn(), commitMsgBtn: makeBtn(),
    gitBtn: makeBtn(), exportBtn: makeBtn(), testsBtn: makeBtn(),
    testLogBtn: makeBtn(), yesBtn: makeBtn(), nextBtn: makeBtn(), excuseBtn: makeBtn()
  };
  let state = { running: false, hasRunTestsClip: true, lastEvent: "[OK] a.py", recentEvents: ["[OK] a.py"] };
  const ctrl = new sandbox.window.GmcContentEventsController({
    els, tokenBudget: { getUsageRatio: () => 0.1, recordPayload() {} },
    blockManager: { resetAutoSuiteQuota() {}, copyAndPurgeAll() { unpurgedList = []; return 1; }, purgeAll() {}, getUnpurgedBlocks: () => unpurgedList, getUnpurgedCount: () => unpurgedList.length, isSpilledItem: () => false },
    chatInjector: { insertPrompt: (t) => { prompts.push(t); return true; }, findChatInputElement: () => null },
    gitManager: { scanCommitBlocks() {}, close() {} }, exportMenu: null,
    testActions: { panel: { toggle() {}, isRunning: false }, getBlockingStatusReason: () => "incomplet", invalidateOnNewFiles() {}, renderCoverageIndicator() {} },
    composerUi: { pickExcuse: () => "", resolveGuidedAction: () => null, mount() {}, groupEl: makeBtn() },
    eventHistoryPanel: null, sendBgMessage() {}, setBtnState() {}, triggerProjectExport() {}, updateIndicators() {},
    getWatcherState: () => state, setWatcherState: (s) => { state = s; }, isStarting: () => false, setStarting() {}, clearCommitMsgFlag() {}
  });
  ctrl.bindAll();
  els.autoSyntaxBtn.listeners.click();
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
  assert.ok(!ctrl.auto.autoCycleEnabled && prompts.at(-1).includes("tests bloqué"));
});

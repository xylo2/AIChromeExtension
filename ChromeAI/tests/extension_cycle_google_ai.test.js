// Lancer avec : node --test tools/ChromeAI/tests/extension_cycle_google_ai.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("Cycle ON sur Google AI Mode : stabilisation, verrou 1 Continue/tour, quota 12 et livraison partielle", async () => {
  const prompts = [];
  const timers = [];
  let testsClicked = 0;
  let copyAllCalls = 0;
  let unpurgedList = [];
  let googleTurns = [];
  let streamingActive = false;
  let resolveCopyPromise = null;

  const makeBtn = () => ({
    textContent: "",
    disabled: false,
    style: {},
    listeners: {},
    children: [],
    setAttribute() {},
    classList: {
      set: new Set(),
      toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); },
      remove() {},
      add() {}
    },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    click() { testsClicked += 1; },
    remove() {}
  });

  const makeGoogleTurn = (txt) => ({
    closest: () => null,
    contains: () => false,
    children: [],
    querySelectorAll: () => (
      txt ? [{ textContent: txt, closest: () => null, children: [] }] : []
    ),
    get textContent() { return txt; }
  });
  const setProse = (txt) => { googleTurns = txt ? [makeGoogleTurn(txt)] : []; };
  const appendProse = (txt) => { googleTurns.push(makeGoogleTurn(txt)); };

  const stopBtn = { offsetParent: {}, disabled: false, closest: () => null };
  const sandbox = {
    window: {},
    require,
    __dirname: EXTENSION_DIR,
    document: {
      addEventListener() {},
      createElement: makeBtn,
      body: { appendChild() {} },
      querySelectorAll: (sel) => {
        if (sel.includes("Arrêter")) return streamingActive ? [stopBtn] : [];
        if (sel.includes(".mZJni")) return googleTurns;
        return [];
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

  const { ContentAutomationHelper } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/automation/content_automation.ts"),
    sandbox
  );

  let state = {
    running: true,
    hasRunTestsClip: true,
    hasSyntaxError: false,
    lastEvent: "[OK] init.py",
    recentEvents: ["[OK] init.py"]
  };
  const els = { autoSyntaxBtn: makeBtn(), autoTestBtn: makeBtn(), testsBtn: makeBtn() };
  const helper = new ContentAutomationHelper({
    els,
    tokenBudget: { getUsageRatio: () => 0.1, recordPayload() {} },
    blockManager: {
      resetAutoSuiteQuota() {},
      copyAndPurgeAll() {
        copyAllCalls += 1;
        return new Promise((res) => { resolveCopyPromise = res; });
      },
      getUnpurgedBlocks: () => unpurgedList,
      getUnpurgedCount: () => unpurgedList.length,
      isSpilledItem: (b) => Boolean(b.hasSpill)
    },
    chatInjector: {
      insertPrompt: (txt, auto) => { prompts.push({ txt, auto }); return true; }
    },
    testActions: { panel: { isRunning: false } },
    sendBgMessage() {},
    updateIndicators() {},
    getWatcherState: () => state
  });

  helper.loadPrefs();
  helper.notifyManualBlockCopy();

  streamingActive = true;
  unpurgedList = [{
    headerName: "watcher.py | 4/4",
    el: { textContent: "=== FILE_PART: watcher.py | 4/4 ===\nx = 1" },
    hasSpill: false
  }];
  helper.processScannedBlocks(helper.ctx.blockManager);
  timers.at(-1)();
  assert.equal(copyAllCalls, 0);

  streamingActive = false;
  unpurgedList[0].el.textContent = "=== FILE_PART: watcher.py | 4/4 ===\nx = 1\n=== END_FILE ===";
  timers.at(-1)();
  assert.equal(copyAllCalls, 1);
  timers.at(-1)();
  if (resolveCopyPromise) resolveCopyPromise(1);
  await Promise.resolve();
  unpurgedList = [];

  setProse("Il semble qu'aucune réponse ne soit disponible pour cette recherche.");
  state = { ...state, lastEvent: "[OK] docs/SPEC.md", recentEvents: ["[OK] docs/SPEC.md"] };
  helper.evaluateState(state);
  assert.ok(prompts.at(-1).txt.includes("planté (1/4)"));

  appendProse("Veux-tu que je te livre maintenant les parties suivantes puis les tests unitaires ?");
  state = { ...state, lastEvent: "[OK] app.py", recentEvents: ["[OK] app.py"] };
  helper.evaluateState(state);
  assert.equal(prompts.length, 1);
  timers.at(-1)();
  assert.ok(prompts.at(-1).txt.startsWith("Continue (et pour tes livraisons suivantes"));
  assert.equal(testsClicked, 0);

  const countBeforeRescan = prompts.length;
  const turnsBeforeRescan = helper.cycle.autoTurnsCount;
  state = { ...state, lastEvent: "[OK] helper.py", recentEvents: ["[OK] helper.py"] };
  helper.evaluateState(state);
  assert.equal(prompts.length, countBeforeRescan);
  assert.equal(helper.cycle.autoTurnsCount, turnsBeforeRescan);

  appendProse("La documentation est à jour, tu peux maintenant relancer les tests.");
  state = { ...state, lastEvent: "[OK] docs/TODO.md", recentEvents: ["[OK] docs/TODO.md"] };
  helper.evaluateState(state);
  assert.equal(testsClicked, 1);
});
test("Cycle ON : quota horaire HH:MM (+15s), bannière pause, 2e Continue court et question Tests OK", () => {
  const prompts = [];
  const timers = [];
  const delays = [];
  const appended = [];

  const makeEl = () => ({
    textContent: "",
    disabled: false,
    style: {},
    listeners: {},
    children: [],
    append(...items) { this.children.push(...items); },
    setAttribute() {},
    classList: { toggle() {}, remove() {}, add() {} },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    click() {},
    remove() {}
  });

  let prose = "";
  const makeTurn = (txt) => ({
    closest: () => null,
    contains: () => false,
    children: [],
    querySelectorAll: () => (
      txt ? [{ textContent: txt, closest: () => null, children: [] }] : []
    ),
    get textContent() { return txt; }
  });

  const sandbox = {
    window: {},
    require,
    __dirname: EXTENSION_DIR,
    document: {
      addEventListener() {},
      createElement: makeEl,
      body: { appendChild(el) { appended.push(el); } },
      querySelector: () => null,
      querySelectorAll: (sel) => ((sel.includes(".mZJni") || sel.includes(".ds-markdown")) && prose ? [makeTurn(prose)] : [])
    },
    chrome: {
      storage: { local: { get: (_k, cb) => cb({ gmcAutoCycle: true }), set() {} } }
    },
    setTimeout(fn, ms) { timers.push({ fn, ms }); delays.push(ms); return timers.length; },
    clearTimeout() {},
    setInterval() { return 1; },
    clearInterval() {}
  };
  vm.createContext(sandbox);

  const { SuiteBannerHelper } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/blocks/suite_banner.ts"),
    sandbox
  );
  const { ContentAutomationHelper } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/automation/content_automation.ts"),
    sandbox
  );

  const chatInjector = {
    insertPrompt: (txt, auto) => { prompts.push({ txt, auto }); return true; },
    findChatInputElement: () => null
  };
  const suiteHelper = new SuiteBannerHelper(chatInjector, () => true);

  let state = {
    running: true,
    hasRunTestsClip: true,
    hasSyntaxError: false,
    lastEvent: "[OK] a.py",
    recentEvents: ["[OK] a.py"]
  };
  const els = { autoSyntaxBtn: makeEl(), autoTestBtn: makeEl(), testsBtn: makeEl() };
  const helper = new ContentAutomationHelper({
    els,
    tokenBudget: { getUsageRatio: () => 0.1, recordPayload() {} },
    blockManager: {
      resetAutoSuiteQuota() {},
      suiteHelper,
      getUnpurgedBlocks: () => [],
      getUnpurgedCount: () => 0
    },
    chatInjector,
    testActions: { panel: { isRunning: false } },
    sendBgMessage() {},
    updateIndicators() {},
    getWatcherState: () => state
  });

  helper.autoCycleEnabled = true;
  helper.notifyManualBlockCopy();

  prose = "Limite horaire atteinte. Veuillez réessayer à 23:55.";
  state = { ...state, lastEvent: "[OK] a2.py", recentEvents: ["[OK] a2.py"] };
  helper.evaluateState(state);

  assert.ok(helper.cycle.quotaPausedUntil > Date.now());
  assert.equal(els.autoTestBtn.textContent, "⏸️ Cycle (Quota)");
  assert.equal(appended.length, 1);
  assert.ok(appended[0].children[0].textContent.includes("23:55"));

  const quotaTimer = timers.find((t) => t.ms >= 15000);
  assert.ok(quotaTimer);
  quotaTimer.fn();
  assert.equal(helper.cycle.quotaPausedUntil, 0);
  assert.ok(prompts.at(-1).txt.startsWith("Continue (et pour tes livraisons suivantes"));

  prose = "Réponds Continue pour recevoir la suite.";
  state = { ...state, lastEvent: "[OK] b.py", recentEvents: ["[OK] b.py"] };
  helper.evaluateState(state);
  assert.equal(delays.at(-1) <= 2000, true);

  timers.at(-1).fn();
  assert.equal(prompts.at(-1).txt, "Continue");

  helper.cycle.onAutoTestRunResult(true);
  assert.equal(prompts.at(-1).txt, "Les tests sont OK. Les tests sont-ils pertinents ?");
  assert.equal(helper.autoCycleEnabled, false);
});

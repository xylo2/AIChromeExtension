// Lancer avec : node --test tools/ChromeAI/tests/extension_cycle_google_ai.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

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
    classList: { set: new Set(), toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); }, remove() {}, add() {} },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    click() { testsClicked += 1; },
    remove() {}
  });

  const makeGoogleTurn = (txt) => ({
    closest: () => null,
    contains: () => false,
    children: [],
    querySelectorAll: () => (txt ? [{ textContent: txt, closest: () => null, children: [] }] : []),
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
    chrome: { storage: { local: { get: (_k, cb) => cb({ gmcAutoCycle: true, gmcAutoFix: true }), set() {} } } },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["cycle_directives.js", "cycle_automation.js", "content_automation.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  let state = { running: true, hasRunTestsClip: true, hasSyntaxError: false, lastEvent: "[OK] init.py", recentEvents: ["[OK] init.py"] };
  const els = { autoSyntaxBtn: makeBtn(), autoTestBtn: makeBtn(), testsBtn: makeBtn() };
  const helper = new sandbox.window.GmcContentAutomationHelper({
    els,
    tokenBudget: { getUsageRatio: () => 0.1, recordPayload() {} },
    blockManager: {
      resetAutoSuiteQuota() {},
      copyAndPurgeAll() { copyAllCalls += 1; return new Promise((res) => { resolveCopyPromise = res; }); },
      getUnpurgedBlocks: () => unpurgedList,
      getUnpurgedCount: () => unpurgedList.length,
      isSpilledItem: (b) => Boolean(b.hasSpill)
    },
    chatInjector: { insertPrompt: (txt, auto) => { prompts.push({ txt, auto }); return true; } },
    testActions: { panel: { isRunning: false } },
    sendBgMessage() {},
    updateIndicators() {},
    getWatcherState: () => state
  });

  helper.loadPrefs();
  helper.notifyManualBlockCopy();

  // 1. Bloc 4/4 incomplet pendant le streaming : attend la balise de fin avant de copier
  streamingActive = true;
  unpurgedList = [{ headerName: "watcher.py | 4/4", el: { textContent: "=== FILE_PART: watcher.py | 4/4 ===\nx = 1" }, hasSpill: false }];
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

  // 2. Relance crash IA puis 3.51 : proposition de livraison partielle -> Continue au lieu des tests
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

  // 3.52 & 3.53 : re-scans répétés sur le même tour -> 1 seul Continue et 1 seul crédit
  const countBeforeRescan = prompts.length;
  const turnsBeforeRescan = helper.cycle.autoTurnsCount;
  state = { ...state, lastEvent: "[OK] helper.py", recentEvents: ["[OK] helper.py"] };
  helper.evaluateState(state);
  assert.equal(prompts.length, countBeforeRescan);
  assert.equal(helper.cycle.autoTurnsCount, turnsBeforeRescan);

  // 3. Nouveau tour demandant les tests -> lancement effectif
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
    textContent: "", disabled: false, style: {}, listeners: {}, children: [],
    append(...items) { this.children.push(...items); },
    setAttribute() {},
    classList: { toggle() {}, remove() {}, add() {} },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() {}
  });
  let prose = "";
  const makeTurn = (txt) => ({
    closest: () => null, contains: () => false, children: [],
    querySelectorAll: () => (txt ? [{ textContent: txt, closest: () => null, children: [] }] : []),
    get textContent() { return txt; }
  });
  const sandbox = {
    window: {}, require, __dirname: EXTENSION_DIR,
    document: {
      addEventListener() {}, createElement: makeEl,
      body: { appendChild(el) { appended.push(el); } },
      querySelector: () => null,
      querySelectorAll: (sel) => (sel.includes(".ds-markdown") && prose ? [makeTurn(prose)] : [])
    },
    chrome: { storage: { local: { get: (_k, cb) => cb({ gmcAutoCycle: true }), set() {} } } },
    setTimeout(fn, ms) { timers.push(fn); delays.push(ms); return timers.length; },
    clearTimeout() {},
    setInterval() { return 1; },
    clearInterval() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["suite_banner.js", "cycle_directives.js", "cycle_automation.js", "content_automation.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const chatInjector = { insertPrompt: (txt, auto) => { prompts.push({ txt, auto }); return true; }, findChatInputElement: () => null };
  const suiteHelper = new sandbox.window.GmcSuiteBannerHelper(chatInjector, () => true);
  let state = { running: true, hasRunTestsClip: true, hasSyntaxError: false, lastEvent: "[OK] a.py", recentEvents: ["[OK] a.py"] };
  const els = { autoSyntaxBtn: makeEl(), autoTestBtn: makeEl(), testsBtn: makeEl() };
  const helper = new sandbox.window.GmcContentAutomationHelper({
    els,
    tokenBudget: { getUsageRatio: () => 0.1, recordPayload() {} },
    blockManager: { resetAutoSuiteQuota() {}, suiteHelper, getUnpurgedBlocks: () => [], getUnpurgedCount: () => 0 },
    chatInjector,
    testActions: { panel: { isRunning: false } },
    sendBgMessage() {}, updateIndicators() {}, getWatcherState: () => state
  });
  helper.autoCycleEnabled = true;
  helper.notifyManualBlockCopy();

  // 1. Quota horaire détecté -> pause + bannière + bouton Pause
  prose = "Limite horaire atteinte. Veuillez réessayer à 23:55.";
  state = { ...state, lastEvent: "[OK] a2.py", recentEvents: ["[OK] a2.py"] };
  helper.evaluateState(state);
  assert.ok(helper.cycle.quotaPausedUntil > Date.now());
  assert.equal(els.autoTestBtn.textContent, "⏸️ Cycle (Quota)");
  assert.equal(appended.length, 1);
  assert.ok(appended[0].children[0].textContent.includes("23:55"));

  // Reprise automatique à l'échéance -> 1er Continue avec consigne
  timers.at(-1)();
  assert.equal(helper.cycle.quotaPausedUntil, 0);
  assert.ok(prompts.at(-1).txt.startsWith("Continue (et pour tes livraisons suivantes"));

  // 2. 2e Continue -> texte court "Continue" (après temporisation 2s)
  prose = "Réponds Continue pour recevoir la suite.";
  state = { ...state, lastEvent: "[OK] b.py", recentEvents: ["[OK] b.py"] };
  helper.evaluateState(state);
  assert.equal(delays.at(-1) <= 2000, true);
  timers.at(-1)();
  assert.equal(prompts.at(-1).txt, "Continue");

  // 3. Tests OK -> question de pertinence puis Cycle OFF
  helper.cycle.onAutoTestRunResult(true);
  assert.equal(prompts.at(-1).txt, "Les tests sont OK. Les tests sont-ils pertinents ?");
  assert.equal(helper.autoCycleEnabled, false);
});

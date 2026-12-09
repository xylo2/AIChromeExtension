// Lancer avec : node --test tools/ChromeAI/tests/extension_cycle_google_ai.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("Cycle ON sur Google AI Mode : sélecteurs .mZJni, stabilisation FILE_PART, relance crash et tests sur docs", async () => {
  const prompts = [];
  const timers = [];
  let testsClicked = 0;
  let copyAllCalls = 0;
  let unpurgedList = [];
  let googleProse = "";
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

  const makeGoogleTurn = () => ({
    closest: () => null,
    contains: () => false,
    children: [],
    querySelectorAll: () => (googleProse ? [{ textContent: googleProse, closest: () => null, children: [] }] : []),
    get textContent() { return googleProse; }
  });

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
        if (sel.includes(".mZJni") && googleProse) return [makeGoogleTurn()];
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
      copyAndPurgeAll() {
        copyAllCalls += 1;
        return new Promise((res) => { resolveCopyPromise = res; });
      },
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

  // 1. Bloc 4/4 incomplet pendant le streaming : attend la fermeture === END_FILE === avant de copier
  streamingActive = true;
  unpurgedList = [{ headerName: "watcher.py | 4/4", el: { textContent: "=== FILE_PART: watcher.py | 4/4 ===\nx = 1" }, hasSpill: false }];
  helper.processScannedBlocks(helper.ctx.blockManager);
  timers.at(-1)();
  assert.equal(copyAllCalls, 0);

  streamingActive = false;
  unpurgedList[0].el.textContent = "=== FILE_PART: watcher.py | 4/4 ===\nx = 1\n=== END_FILE ===";
  timers.at(-1)();
  assert.equal(copyAllCalls, 1);

  // 2. Déblocage watchdog si copyAndPurgeAll reste bloqué > 4.5s
  assert.equal(helper.cycle.isCopyInProgress, true);
  timers.at(-1)();
  assert.equal(helper.cycle.isCopyInProgress, false);
  if (resolveCopyPromise) resolveCopyPromise(1);
  await Promise.resolve();
  unpurgedList = [];

  // 3. Lecture prose Google AI Mode (.mZJni) : relance crash IA et lancement tests après livraison .md
  googleProse = "Il semble qu'aucune réponse ne soit disponible pour cette recherche.";
  state = { ...state, lastEvent: "[OK] docs/SPEC.md", recentEvents: ["[OK] docs/SPEC.md"] };
  helper.evaluateState(state);
  assert.ok(prompts.at(-1).txt.includes("planté (1/4)"));

  googleProse = "La documentation est à jour, tu peux maintenant relancer les tests.";
  state = { ...state, lastEvent: "[OK] docs/TODO.md", recentEvents: ["[OK] docs/TODO.md"] };
  helper.evaluateState(state);
  assert.equal(testsClicked, 1);
});

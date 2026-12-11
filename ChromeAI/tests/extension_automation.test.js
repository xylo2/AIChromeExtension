// Lancer avec : node --test tools/ChromeAI/tests/extension_automation.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("Cycle automatique complet (1re copie manuelle, streaming, budget 75%, 12 tours, Tests OK, 4 KO) et Auto-fix", async () => {
  const prompts = []; const timers = []; const timerDelays = []; const bgMsgs = [];
  let testsClicked = 0; let copyAllCalls = 0; let unpurgedList = []; let proseText = "";
  let streamingActive = false; let budgetRatio = 0.2;
  const makeBtn = () => ({ textContent: "", disabled: false, style: {}, listeners: {}, children: [], get firstChild() { return this.children.at(0) || null; }, removeChild(c) { this.children = this.children.filter((x) => x !== c); }, append(...items) { this.children.push(...items); }, appendChild(c) { this.children.push(c); }, setAttribute() {}, classList: { set: new Set(), toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); }, remove() {}, add() {} }, addEventListener(ev, fn) { this.listeners[ev] = fn; }, click() { testsClicked += 1; }, remove() {} });
  const makeProseTurn = () => ({ closest: () => null, children: [], querySelectorAll: () => (proseText ? [{ textContent: proseText, closest: () => null, children: [] }] : []), get textContent() { return proseText; } });
  const stopStreamBtn = { offsetParent: {}, disabled: false, closest: () => null };
  const sandbox = {
    window: {}, require, __dirname: EXTENSION_DIR, Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async () => {} } },
    document: {
      addEventListener() {}, createElement: makeBtn, body: { appendChild() {} },
      querySelectorAll: (sel) => {
        if (sel.includes("Arrêter")) return streamingActive ? [stopStreamBtn] : [];
        return (sel.includes(".ds-markdown") && proseText) ? [makeProseTurn()] : [];
      }
    },
    chrome: { storage: { local: { get: (_k, cb) => cb({ gmcAutoCycle: true, gmcAutoFix: true }), set() {} } } },
    setTimeout(fn, ms) { timers.push(fn); timerDelays.push(ms); return timers.length; }, clearTimeout() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["spill_heuristics.js", "spill_detector.js", "prompt_templates.js", "git_panel.js", "event_history_panel.js", "test_panel.js", "test_actions_helper.js", "test_runner_launcher.js", "test_actions.js", "suite_banner.js", "block_verifier.js", "block_controls_ui.js", "block_manager.js", "cycle_quota_helper.js", "cycle_directives.js", "cycle_action_runner.js", "cycle_automation.js", "content_automation.js", "build_package_runner.js", "content_events.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const els = { statusPill: makeBtn(), autoSyntaxBtn: makeBtn(), autoTestBtn: makeBtn(), purgeBtn: makeBtn(), eventPill: makeBtn(), commitMsgBtn: makeBtn(), gitBtn: makeBtn(), exportBtn: makeBtn(), testsBtn: makeBtn(), testLogBtn: makeBtn(), yesBtn: makeBtn(), nextBtn: makeBtn(), excuseBtn: makeBtn() };
  const fakeChat = { insertPrompt: (txt, auto) => { prompts.push({ txt, auto }); return true; }, insertTestResults: (txt, auto) => { prompts.push({ txt, auto }); return true; }, dropFile() {} };
  const gitMgr = new sandbox.window.GmcGitPanelManager(new sandbox.window.GmcSpillDetector(), fakeChat);
  let state = { running: true, hasGit: true, hasRunTestsClip: true, hasSyntaxError: false, lastEvent: "[OK] init.py", recentEvents: ["[OK] init.py"] };
  const sendBg = (msg, cb) => {
    bgMsgs.push(msg);
    if (msg.type === "GET_SYNTAX_ERROR") cb({ ok: true, syntax_error: { file: "bad.py", message: "SyntaxError", snippet: "> 1: def x(" } });
  };
  const historyPanel = new sandbox.window.GmcEventHistoryPanelManager(fakeChat, sendBg);
  const ctrl = new sandbox.window.GmcContentEventsController({
    els, tokenBudget: { getUsageRatio: () => budgetRatio, recordPayload() {} },
    blockManager: {
      resetAutoSuiteQuota() {}, copyAndPurgeAll() { copyAllCalls += 1; }, purgeAll() {},
      getUnpurgedBlocks: () => unpurgedList, getUnpurgedCount: () => unpurgedList.length, isSpilledItem: (b) => Boolean(b.hasSpill)
    },
    chatInjector: fakeChat, gitManager: gitMgr,
    exportMenu: null, testActions: { panel: { toggle() {}, isRunning: false } }, composerUi: { pickExcuse: () => "x" },
    eventHistoryPanel: historyPanel, sendBgMessage: sendBg,
    setBtnState() {}, triggerProjectExport() {}, updateIndicators() {}, getWatcherState: () => state, setWatcherState: (s) => { state = s; },
    isStarting: () => false, setStarting() {}, canRequestCommitMsg: () => false, clearCommitMsgFlag() {}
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
  const okState = { running: true, hasGit: true, hasRunTestsClip: true, hasSyntaxError: false, lastEvent: "[OK] clean.py", recentEvents: ["[OK] clean.py"] };
  proseText = "Réponds Continue pour recevoir la partie suivante.";
  ctrl.handleStateUpdate(okState);
  assert.ok(prompts.at(-1).txt.startsWith("Continue (et pour tes livraisons suivantes"));
  assert.equal(prompts.at(-1).auto, true);

  proseText = "gui_widgets.py et gui_table_helpers.py sont livrés. Répondez Continuer pour recevoir AnonVault/doc_anonymizer/gui_pages_filters.py (dernier fichier du Lot 1).";
  ctrl.handleStateUpdate({ ...okState, lastEvent: "[OK] gui_table_helpers.py", recentEvents: ["[OK] gui_table_helpers.py"] });
  assert.equal(testsClicked, 0);
  timers.at(-1)();
  assert.deepEqual(prompts.at(-1), { txt: "Continue", auto: true });

  proseText = "Veux-tu que je passe à tools/ChromeAI/helper.js ?";
  ctrl.handleStateUpdate({ ...okState, lastEvent: "[OK] step2.py", recentEvents: ["[OK] step2.py"] });
  timers.at(-1)();
  assert.deepEqual(prompts.at(-1), { txt: "Continue", auto: true });

  proseText = "";
  ctrl.handleStateUpdate({ ...okState, lastEvent: "[ATTENTE] silent_part.py (1/3, manque [2, 3])", recentEvents: ["[ATTENTE] silent_part.py (1/3, manque [2, 3])"] });
  timers.at(-1)();
  assert.deepEqual(prompts.at(-1), { txt: "Continue", auto: true });

  proseText = "Quel fragment ou partie manque-t-il pour terminer ?";
  ctrl.handleStateUpdate({ ...okState, lastEvent: "[ATTENTE] part.py (1/2, manque [2])", recentEvents: ["[ATTENTE] part.py (1/2, manque [2])"] });
  timers.at(-1)();
  assert.ok(prompts.at(-1).txt.includes("part.py"));

  proseText = "As-tu bien reçu toutes les parties ou dois-je renvoyer un bloc ?";
  ctrl.handleStateUpdate({ ...okState, lastEvent: "[COMPLET] part.py (2/2)", recentEvents: ["[COMPLET] part.py (2/2)"] });
  timers.at(-1)();
  assert.ok(prompts.at(-1).txt.includes("rien ne manque"));

  proseText = "Tu peux maintenant lancer les tests.";
  ctrl.handleStateUpdate({ ...okState, lastEvent: "[ATTENTE] part.py (1/2, manque [2])", recentEvents: ["[ATTENTE] part.py (1/2, manque [2])"] });
  assert.equal(testsClicked, 0);
  timers.at(-1)();
  assert.deepEqual(prompts.at(-1), { txt: "Continue", auto: true });

  proseText = "Tous les fichiers sont prêts, tu peux maintenant lancer les tests.";
  ctrl.handleStateUpdate(okState);
  assert.equal(testsClicked, 1);

  proseText = "";
  ctrl.handleStateUpdate({ ...okState, lastEvent: "[OK] auto_impl.py", recentEvents: ["[OK] auto_impl.py"] });
  assert.equal(testsClicked, 2);
  ctrl.auto.cycle.onAutoTestRunResult(true);
  assert.equal(prompts.at(-1).txt, "Les tests sont OK. Les tests sont-ils pertinents ?");
  assert.equal(ctrl.auto.autoCycleEnabled, false);
  assert.equal(els.autoTestBtn.textContent, "🔄 Cycle OFF");
  els.autoTestBtn.listeners.click();
  ctrl.auto.notifyManualBlockCopy();
  proseText = "Il semble qu'aucune réponse ne soit disponible pour cette recherche. Essayez de demander autre chose.";
  for (let crashIdx = 1; crashIdx <= 4; crashIdx += 1) {
    ctrl.handleStateUpdate({ ...okState });
    if (crashIdx > 1) timers.at(-1)();
    assert.equal(ctrl.auto.autoCycleEnabled, true);
    assert.ok(prompts.at(-1).txt.includes(`${crashIdx}/4`));
  }
  ctrl.handleStateUpdate({ ...okState });
  assert.equal(ctrl.auto.autoCycleEnabled, false);
  assert.ok(prompts.at(-1).txt.includes("planté 5 fois de suite"));
  proseText = "";

  els.autoTestBtn.listeners.click();
  ctrl.auto.notifyManualBlockCopy();
  for (let failIdx = 1; failIdx <= 3; failIdx += 1) {
    assert.equal(ctrl.auto.cycle.onAutoTestRunResult(false), false);
    assert.equal(ctrl.auto.autoCycleEnabled, true);
  }
  assert.equal(ctrl.auto.cycle.onAutoTestRunResult(false), true);
  assert.equal(ctrl.auto.autoCycleEnabled, false);
  assert.ok(prompts.at(-1).txt.includes("4e échec consécutif"));

  els.autoTestBtn.listeners.click();
  ctrl.auto.notifyManualBlockCopy();
  budgetRatio = 0.76;
  proseText = "Dis-moi Continue pour la suite.";
  ctrl.handleStateUpdate({ ...okState });
  assert.equal(ctrl.auto.autoCycleEnabled, false);
  assert.ok(prompts.at(-1).txt.includes("75 %"));
  budgetRatio = 0.2;

  els.autoTestBtn.listeners.click();
  ctrl.auto.notifyManualBlockCopy();
  ctrl.auto.cycle.autoTurnsCount = 12;
  proseText = "Réponds Continue pour avancer.";
  ctrl.handleStateUpdate({ ...okState });
  assert.equal(ctrl.auto.autoCycleEnabled, false);
  assert.ok(prompts.at(-1).txt.includes("12 tours automatiques"));
  proseText = "";

  els.autoTestBtn.listeners.click();
  ctrl.auto.notifyManualBlockCopy();
  unpurgedList = [{ headerName: "rouge.py", hasSpill: true }];
  ctrl.processScannedBlocks();
  unpurgedList = [];
  ctrl.handleStateUpdate({ running: true, hasRunTestsClip: true, hasSyntaxError: true, lastEvent: "[SYNTAXE] rouge.py (ligne 1)", recentEvents: ["[SYNTAXE] rouge.py (ligne 1)"] });
  assert.equal(ctrl.auto.autoCycleEnabled, false);
  assert.ok(prompts.at(-1).txt.includes("corrompu"));
  assert.equal(bgMsgs.at(-1).type, "RESET_FILE_EVENT");

  ctrl.handleStateUpdate({ running: true, hasSyntaxError: true, lastEvent: "[SYNTAXE] bad.py (ligne 1)", recentEvents: ["[SYNTAXE] bad.py (ligne 1)"] });
  assert.ok(els.autoSyntaxBtn.textContent.includes("Fix envoyé (bad.py 1/2)"));
  ctrl.handleStateUpdate({ running: true, hasSyntaxError: true, lastEvent: "[SYNTAXE] bad.py (ligne 2)", recentEvents: ["[SYNTAXE] bad.py (ligne 2)"] });
  ctrl.handleStateUpdate({ running: true, hasSyntaxError: true, lastEvent: "[SYNTAXE] bad.py (ligne 3)", recentEvents: ["[SYNTAXE] bad.py (ligne 3)"] });
  assert.equal(prompts.filter((p) => p.txt.includes("Erreur de syntaxe")).length, 2);
  assert.ok(els.autoSyntaxBtn.textContent.includes("max"));
});

test("Correctifs Lot 1 : crédit unique/tour (1.2), tests bloqués (1.3), Fix OFF préservé (1.4) et purge listeners (1.5)", () => {
  const prompts = []; const timers = []; const docListeners = new Map();
  let unpurgedList = []; let proseText = "";
  const makeBtn = () => ({ textContent: "", disabled: false, style: {}, listeners: {}, children: [], get firstChild() { return null; }, removeChild() {}, append() {}, appendChild() {}, setAttribute() {}, removeAttribute() {}, classList: { toggle() {}, remove() {}, add() {} }, addEventListener(ev, fn) { this.listeners[ev] = fn; }, click() {}, remove() {} });
  const makeTurn = () => ({ closest: () => null, children: [], querySelectorAll: () => [{ textContent: proseText, closest: () => null, children: [] }], get textContent() { return proseText; } });
  const sandbox = {
    window: { location: { hostname: ["www", "google", "com"].join(".") } }, require, __dirname: EXTENSION_DIR,
    document: {
      hidden: false, body: makeBtn(), createElement: makeBtn, querySelector: () => null,
      querySelectorAll: (sel) => (sel.includes(".ds-markdown") && proseText ? [makeTurn()] : []),
      addEventListener(ev, fn) { if (!docListeners.has(ev)) docListeners.set(ev, new Set()); docListeners.get(ev).add(fn); },
      removeEventListener(ev, fn) { docListeners.get(ev)?.delete(fn); }
    },
    MutationObserver: class { observe() {} disconnect() {} },
    chrome: { runtime: { id: "ext-1", onMessage: { addListener() {} }, sendMessage() {} }, storage: { onChanged: { addListener() {} }, local: { get: (_k, cb) => cb?.({ gmcAutoCycle: true, gmcAutoFix: true }), set() {} } } },
    setTimeout(fn) { timers.push(fn); return timers.length; }, clearTimeout() {}, setInterval: () => 1, clearInterval() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["cycle_quota_helper.js", "cycle_directives.js", "cycle_action_runner.js", "cycle_automation.js", "content_automation.js", "content_events.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const els = { statusPill: makeBtn(), autoSyntaxBtn: makeBtn(), autoTestBtn: makeBtn(), purgeBtn: makeBtn(), eventPill: makeBtn(), commitMsgBtn: makeBtn(), gitBtn: makeBtn(), exportBtn: makeBtn(), testsBtn: makeBtn(), testLogBtn: makeBtn(), yesBtn: makeBtn(), nextBtn: makeBtn(), excuseBtn: makeBtn() };
  let state = { running: false, hasRunTestsClip: true, hasSyntaxError: false, lastEvent: "[OK] a.py", recentEvents: ["[OK] a.py"] };
  const ctrl = new sandbox.window.GmcContentEventsController({
    els, tokenBudget: { getUsageRatio: () => 0.1, recordPayload() {} },
    blockManager: { resetAutoSuiteQuota() {}, copyAndPurgeAll() { unpurgedList = []; return 1; }, purgeAll() {}, getUnpurgedBlocks: () => unpurgedList, getUnpurgedCount: () => unpurgedList.length, isSpilledItem: () => false },
    chatInjector: { insertPrompt: (txt) => { prompts.push(txt); return true; }, findChatInputElement: () => null },
    gitManager: { scanCommitBlocks() {}, close() {} }, exportMenu: null,
    testActions: { panel: { toggle() {}, isRunning: false }, getBlockingStatusReason: () => "fichier incomplet", invalidateOnNewFiles() {}, renderCoverageIndicator() {} },
    composerUi: { pickExcuse: () => "", resolveGuidedAction: () => null, mount() {}, groupEl: makeBtn() },
    eventHistoryPanel: null, sendBgMessage() {}, setBtnState() {}, triggerProjectExport() {}, updateIndicators() {},
    getWatcherState: () => state, setWatcherState: (s) => { state = s; }, isStarting: () => false, setStarting() {}, clearCommitMsgFlag() {}
  });
  ctrl.bindAll();
  els.autoSyntaxBtn.listeners.click();
  assert.equal(ctrl.auto.autoFixEnabled, false);
  ctrl.handleStateUpdate({ ...state, running: true });
  assert.equal(ctrl.auto.autoFixEnabled, false);

  ctrl.auto.notifyManualBlockCopy();
  proseText = "Réponds Continue pour la suite.";
  unpurgedList = [{ headerName: "step1.py", hasSpill: false }];
  ctrl.processScannedBlocks();
  timers.at(-1)();
  assert.equal(ctrl.auto.cycle.autoTurnsCount, 1);
  ctrl.handleStateUpdate({ ...state, running: true, lastEvent: "[OK] step1.py", recentEvents: ["[OK] step1.py"] });
  assert.equal(ctrl.auto.cycle.autoTurnsCount, 1);

  els.testsBtn.disabled = true;
  proseText = "Tous les fichiers sont prêts, tu peux maintenant lancer les tests.";
  ctrl.handleStateUpdate({ ...state, running: true, lastEvent: "[OK] step2.py", recentEvents: ["[OK] step2.py"] });
  assert.equal(ctrl.auto.autoCycleEnabled, false);
  assert.ok(prompts.at(-1).includes("tests bloqué"));

  sandbox.window.GmcSpillDetector = class {}; sandbox.window.GmcGitPanelManager = class { scanCommitBlocks() {} close() {} };
  sandbox.window.GmcSvgPreviewManager = class { scanStandaloneBlocks() {} };
  sandbox.window.GmcCodeBlockManager = class { getUnpurgedCount() { return 0; } scan() {} };
  sandbox.window.GmcTestActionsController = class { constructor() { this.panel = { isRunning: false }; } invalidateOnNewFiles() {} renderCoverageIndicator() {} };
  sandbox.window.GmcComposerQuickButtonsManager = class { constructor() { this.groupEl = makeBtn(); } resolveGuidedAction() { return null; } mount() {} };
  sandbox.window.GmcChatInjector = class { findChatInputElement() { return null; } };
  sandbox.window.GmcContentEventsController = class { constructor(c) { this.ctx = c; } bindAll() {} handleStateUpdate(s) { this.ctx.setWatcherState(s); } };
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "content.js"), "utf-8"), sandbox);
  const kdCountBefore = docListeners.get("keydown")?.size || 0;
  sandbox.chrome.runtime.id = "";
  for (const fn of Array.from(docListeners.get("keydown") || [])) fn({ key: "Enter" });
  sandbox.window.__gmcObserver.disconnect();
  sandbox.chrome.runtime.id = "ext-2";
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "content.js"), "utf-8"), sandbox);
  assert.equal(docListeners.get("keydown")?.size, kdCountBefore);
});

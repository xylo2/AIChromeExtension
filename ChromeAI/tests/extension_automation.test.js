// Lancer avec : node --test tools/ChromeAI/tests/extension_automation.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("Cycle automatique complet, gestion bloc rouge/syntaxe, directives IA, Auto-fix (max 2) et compaction DOM", async () => {
  const prompts = []; const timers = []; const bgMsgs = [];
  let testsClicked = 0; let copyAllCalls = 0; let unpurgedList = []; let proseText = "";
  const makeBtn = () => ({ textContent: "", disabled: false, style: {}, listeners: {}, children: [], get firstChild() { return this.children.at(0) || null; }, removeChild(c) { this.children = this.children.filter((x) => x !== c); }, append(...items) { this.children.push(...items); }, appendChild(c) { this.children.push(c); }, setAttribute() {}, classList: { set: new Set(), toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); }, remove() {}, add() {} }, addEventListener(ev, fn) { this.listeners[ev] = fn; }, click() { testsClicked += 1; }, remove() {} });
  const makeProseTurn = () => ({ closest: () => null, children: [], querySelectorAll: () => [], get textContent() { return proseText; } });
  const sandbox = {
    window: {}, Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async () => {} } },
    document: { addEventListener() {}, createElement: makeBtn, body: { appendChild() {} }, querySelectorAll: (sel) => (sel.includes(".ds-markdown") && proseText ? [makeProseTurn()] : []) },
    chrome: { storage: { local: { get: (_k, cb) => cb({ gmcAutoCycle: true, gmcAutoFix: true }), set() {} } } },
    setTimeout(fn) { timers.push(fn); return timers.length; }, clearTimeout() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["spill_heuristics.js", "spill_detector.js", "git_panel.js", "event_history_panel.js", "test_panel.js", "test_actions.js", "block_verifier.js", "block_controls_ui.js", "block_manager.js", "cycle_automation.js", "content_automation.js", "content_events.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const els = { statusPill: makeBtn(), autoSyntaxBtn: makeBtn(), autoTestBtn: makeBtn(), purgeBtn: makeBtn(), eventPill: makeBtn(), commitMsgBtn: makeBtn(), gitBtn: makeBtn(), exportBtn: makeBtn(), testsBtn: makeBtn(), testLogBtn: makeBtn(), yesBtn: makeBtn(), nextBtn: makeBtn(), excuseBtn: makeBtn() };
  const fakeChat = { insertPrompt: (txt, auto) => { prompts.push({ txt, auto }); return true; }, insertTestResults: (txt, auto) => { prompts.push({ txt, auto }); return true; }, dropFile() {} };
  const gitMgr = new sandbox.window.GmcGitPanelManager(new sandbox.window.GmcSpillDetector(), fakeChat);
  let state = { running: true, hasGit: true, hasRunTestsClip: true, hasSyntaxError: false, lastEvent: "[OK] app.py", recentEvents: ["[OK] app.py"] };
  const sendBg = (msg, cb) => {
    bgMsgs.push(msg);
    if (msg.type === "GET_SYNTAX_ERROR") cb({ ok: true, syntax_error: { file: "bad.py", message: "SyntaxError", snippet: "> 1: def x(" } });
  };
  const historyPanel = new sandbox.window.GmcEventHistoryPanelManager(fakeChat, sendBg);
  const ctrl = new sandbox.window.GmcContentEventsController({
    els,
    blockManager: {
      resetAutoSuiteQuota() {},
      copyAndPurgeAll() { copyAllCalls += 1; },
      purgeAll() {},
      getUnpurgedBlocks: () => unpurgedList,
      getUnpurgedCount: () => unpurgedList.length,
      isSpilledItem: (b) => Boolean(b.hasSpill)
    },
    chatInjector: fakeChat, gitManager: gitMgr,
    exportMenu: null, testActions: { panel: { toggle() {}, isRunning: false } }, composerUi: { pickExcuse: () => "x" },
    eventHistoryPanel: historyPanel, sendBgMessage: sendBg,
    setBtnState() {}, triggerProjectExport() {}, updateIndicators() {}, getWatcherState: () => state, setWatcherState: (s) => { state = s; },
    isStarting: () => false, setStarting() {}, canRequestCommitMsg: () => false, clearCommitMsgFlag() {}
  });
  ctrl.bindAll();
  assert.equal(ctrl.auto.autoCycleEnabled, true);
  assert.equal(els.autoTestBtn.textContent, "🔄 Cycle ON");
  unpurgedList = [{ headerName: "clean.py", hasSpill: false }];
  ctrl.processScannedBlocks();
  timers.at(-1)();
  assert.equal(copyAllCalls, 1);
  unpurgedList = [];
  ctrl.handleStateUpdate({ running: true, hasRunTestsClip: true, hasSyntaxError: false, lastEvent: "[OK] clean.py", recentEvents: ["[OK] clean.py"] });
  unpurgedList = [{ headerName: "rouge.py", hasSpill: true }];
  ctrl.processScannedBlocks();
  assert.equal(copyAllCalls, 2);
  unpurgedList = [];
  ctrl.handleStateUpdate({ running: true, hasRunTestsClip: true, hasSyntaxError: true, lastEvent: "[SYNTAXE] rouge.py (ligne 1)", recentEvents: ["[SYNTAXE] rouge.py (ligne 1)"] });
  assert.equal(ctrl.auto.autoCycleEnabled, false);
  assert.equal(els.autoTestBtn.textContent, "🔄 Cycle OFF");
  assert.ok(prompts.at(-1).txt.includes("rouge.py"));
  assert.ok(prompts.at(-1).txt.includes("corrompu"));
  assert.ok(prompts.at(-1).txt.includes("redécouper"));
  assert.equal(bgMsgs.at(-1).type, "RESET_FILE_EVENT");
  assert.equal(bgMsgs.at(-1).subject, "rouge.py");

  els.autoTestBtn.listeners.click();
  assert.equal(ctrl.auto.autoCycleEnabled, true);
  const okState = { running: true, hasGit: true, hasRunTestsClip: true, hasSyntaxError: false, lastEvent: "[OK] app.py", recentEvents: ["[OK] app.py"] };
  proseText = "Réponds Continue pour recevoir la partie suivante.";
  ctrl.handleStateUpdate(okState);
  assert.deepEqual(prompts.at(-1), { txt: "Continue", auto: true });

  proseText = "Tous les fichiers sont prêts, tu peux maintenant lancer les tests.";
  ctrl.handleStateUpdate(okState);
  assert.equal(testsClicked, 1);
  proseText = "";

  ctrl.handleStateUpdate({ running: true, hasSyntaxError: true, lastEvent: "[SYNTAXE] bad.py (ligne 1)", recentEvents: ["[SYNTAXE] bad.py (ligne 1)"] });
  assert.ok(els.autoSyntaxBtn.textContent.includes("Fix envoyé (bad.py 1/2)"));
  assert.equal(ctrl.isAutoFixHandlingCurrentError(), true);
  ctrl.handleStateUpdate({ running: true, hasSyntaxError: true, lastEvent: "[SYNTAXE] bad.py (ligne 2)", recentEvents: ["[SYNTAXE] bad.py (ligne 2)"] });
  ctrl.handleStateUpdate({ running: true, hasSyntaxError: true, lastEvent: "[SYNTAXE] bad.py (ligne 3)", recentEvents: ["[SYNTAXE] bad.py (ligne 3)"] });
  assert.equal(prompts.filter((p) => p.txt.includes("Erreur de syntaxe")).length, 2);
  assert.ok(els.autoSyntaxBtn.textContent.includes("max"));
  els.eventPill.listeners.click({});
  assert.notEqual(historyPanel.panelEl, null);
  historyPanel.sendBtnEl.listeners.click({ stopPropagation() {} });
  let lastTurnSelector = "";
  const insertedPills = [];
  const makeTurn = (idx, txt) => ({
    id: idx, textContent: txt, attrs: {},
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, contains(c) { return this.set.has(c); } },
    getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; },
    contains: () => false, querySelector: () => null,
    parentNode: { insertBefore(pill) { insertedPills.push(pill); } }
  });
  const turns = Array.from({ length: 6 }, (_, i) => makeTurn(i, i === 0 ? "Question utilisateur très longue dépassant cinquante caractères pour vérifier la troncature" : `Tour ${i}`));
  sandbox.document.createElement = () => ({ className: "", textContent: "", type: "", children: [], listeners: {}, appendChild(c) { this.children.push(c); }, addEventListener(ev, fn) { this.listeners[ev] = fn; }, remove() { this.removed = true; } });
  sandbox.document.querySelectorAll = (sel) => { lastTurnSelector = sel; return sel.includes("user-query") ? turns : []; };

  const blockMgr = new sandbox.window.GmcCodeBlockManager(new sandbox.window.GmcSpillDetector(), fakeChat);
  for (let i = 0; i < 6; i += 1) {
    const pre = { tagName: "PRE", textContent: `x = ${i}`, isConnected: true, attrs: {}, getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; }, querySelector: () => null, classList: { add() {} } };
    blockMgr.trackedBlocks.push({ el: pre, headerName: `f${i}.py`, spilledNodes: [], purgeButtons: [] });
  }
  assert.equal(blockMgr.compactExcessDomBlocks(), 2);
  assert.equal(blockMgr.getUnpurgedCount(), 4);
  assert.equal(blockMgr.compactOldConversationTurns(), 2);
  assert.ok(lastTurnSelector.includes("user-query"));
  assert.equal(turns.at(0).classList.contains("gmc-collapsed-turn"), true);
  assert.equal(turns.at(5).classList.contains("gmc-collapsed-turn"), false);
  const firstPillBtn = insertedPills.at(0).children.at(0);
  assert.ok(firstPillBtn.textContent.includes("Question utilisateur très longue dépassant cinquan…"));
  firstPillBtn.listeners.click();
  assert.equal(turns.at(0).classList.contains("gmc-collapsed-turn"), false);
  assert.equal(insertedPills.at(0).removed, true);
});

test("ExportMenuManager place TODO.md dans les dossiers et affiche un bloc Interfaces avec les noms de projets", () => {
  const appended = [];
  const previewMsgs = [];
  const makeNode = () => ({
    type: "", className: "", textContent: "", title: "", disabled: false, checked: false, dataset: {}, children: [], listeners: {},
    append(...items) { this.children.push(...items); }, appendChild(n) { this.children.push(n); },
    addEventListener(ev, fn) { this.listeners[ev] = fn; }, remove() {}
  });
  const sandbox = {
    window: {},
    document: { createElement: makeNode, createTextNode: (t) => ({ textContent: t }), body: { appendChild(n) { appended.push(n); } } },
    chrome: {
      runtime: {
        id: "ext-id",
        sendMessage(msg, cb) {
          if (msg.type === "EXPORT_PREVIEW") {
            previewMsgs.push(msg);
            cb({ ok: true, modes: { code: { files: 40, tokens: 32400 }, skeleton: { files: 40, tokens: 4800 }, tests: { files: 25, tokens: 18200 }, full: { files: 65, tokens: 50600 } } });
          }
        }
      }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "export_menu.js"), "utf-8"), sandbox);
  const menu = new sandbox.window.GmcExportMenuManager();
  let chosenResult = null;
  const extras = [
    { id: "TODO.md", label: "TODO.md", kind: "todo", default_checked: false },
    { id: "../AudioTranscriber/docs/AUDIO_TRANSCRIBER_INTERFACE.md", project: "AudioTranscriber", label: "AudioTranscriber", kind: "interface", default_checked: true }
  ];
  menu.toggle((m, sub, ext) => { chosenResult = { m, sub, ext }; }, ["ChromeAI"], "tools", extras);
  const panelChildren = appended.at(0).children;
  const folderBox = panelChildren.at(1);
  const interfacesBox = panelChildren.at(2);
  assert.equal(folderBox.className, "gmc-export-folders-box");
  assert.equal(interfacesBox.className, "gmc-export-extras-box");
  assert.equal(interfacesBox.children.at(0).textContent, "📄 Interfaces :");
  const todoInput = folderBox.children.at(1).children.at(1).children.at(0);
  const ifaceChip = interfacesBox.children.at(1).children.at(0);
  const ifaceInput = ifaceChip.children.at(0);
  assert.equal(ifaceChip.children.at(1).textContent, " AudioTranscriber");
  assert.equal(todoInput.checked, false);
  assert.equal(ifaceInput.checked, true);
  assert.deepEqual(Array.from(previewMsgs.at(0).extras), ["../AudioTranscriber/docs/AUDIO_TRANSCRIBER_INTERFACE.md"]);

  todoInput.checked = true;
  todoInput.listeners.change();
  assert.deepEqual(Array.from(previewMsgs.at(1).extras), ["TODO.md", "../AudioTranscriber/docs/AUDIO_TRANSCRIBER_INTERFACE.md"]);

  const modeButtons = panelChildren.at(3).children;
  assert.equal(modeButtons.length, 4);
  assert.ok(modeButtons.at(0).textContent.includes("(~4.8k tok, 40 fic.)"));
  modeButtons.at(1).listeners.click({ stopPropagation() {} });
  assert.equal(menu.menuEl, null);
  assert.equal(chosenResult.m, "code");
  assert.deepEqual(Array.from(chosenResult.sub), []);
  assert.deepEqual(Array.from(chosenResult.ext), ["TODO.md", "../AudioTranscriber/docs/AUDIO_TRANSCRIBER_INTERFACE.md"]);
});

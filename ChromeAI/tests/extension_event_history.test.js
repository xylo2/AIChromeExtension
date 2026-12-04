// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/extension_event_history.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("EventHistoryPanelManager affiche le dernier statut par fichier, gère Réinitialiser/Ignorer par ligne et épure la pastille d'état", () => {
  const prompts = [];
  const bgSent = [];
  const bodyChildren = [];
  const makeNode = (tag = "DIV") => ({
    tagName: tag, className: "", textContent: "", title: "", type: "", disabled: false,
    style: {}, children: [], listeners: {},
    get firstChild() { return this.children.at(0) || null; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); },
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); } },
    append(...items) { this.children.push(...items); },
    appendChild(n) { this.children.push(n); return n; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() { const i = bodyChildren.indexOf(this); if (i >= 0) bodyChildren.splice(i, 1); }
  });
  const sandbox = {
    window: {},
    document: { addEventListener() {}, createElement: makeNode, body: { appendChild(n) { bodyChildren.push(n); } } },
    chrome: { storage: { local: { get: (_k, cb) => cb({}), set() {} } } },
    setTimeout: () => 1, clearTimeout() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["floating_bar_ui.js", "event_history_panel.js", "test_panel.js", "test_actions.js", "content_events.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const pillSynth = sandbox.window.GmcFloatingBarUiHelper.formatCleanEventPill({ hasSyntaxError: true, lastEvent: "[SYNTAXE] secret_file.py (ligne 1)" });
  assert.equal(pillSynth.text, "⚠️ [SYNTAXE]");
  assert.equal(pillSynth.text.includes("secret_file.py"), false);
  assert.equal(sandbox.window.GmcFloatingBarUiHelper.formatCleanEventPill({ lastEvent: "[ATTENTE] a.py (1/2)" }).text, "⏳ [EN ATTENTE]");
  assert.equal(sandbox.window.GmcFloatingBarUiHelper.formatCleanEventPill({ lastEvent: "[COMPLET] a.py (2/2)" }).text, "✅ [COMPLET]");

  const fakeChat = { insertPrompt: (txt, auto) => { prompts.push({ txt, auto }); return true; } };
  let state = {
    running: true,
    hasRunTestsClip: true,
    hasSyntaxError: true,
    lastEvent: "[SYNTAXE] bad.py (ligne 1)",
    recentEvents: [
      "[ATTENTE] a.py (1/2, manque [2])",
      "[COMPLET] a.py (2/2)",
      "[ATTENTE] part.py (1/2, manque [2])",
      "[SYNTAXE] bad.py (ligne 1)"
    ]
  };
  const sendBg = (msg, cb) => {
    bgSent.push(msg);
    if (msg.type === "GET_SYNTAX_ERROR") {
      cb({ ok: true, syntax_error: { file: "bad.py", message: "SyntaxError", snippet: "> 1: def x(" } });
    } else if (msg.type === "RESET_FILE_EVENT" || msg.type === "IGNORE_FILE_EVENT") {
      const rem = state.recentEvents.filter((e) => historyPanel.extractEventSubject(e) !== msg.subject);
      cb({ ok: true, last_event: rem.at(-1) || null, recent_events: rem });
    }
  };
  const historyPanel = new sandbox.window.GmcEventHistoryPanelManager(fakeChat, sendBg);
  const els = {
    statusPill: makeNode(), autoSyntaxBtn: makeNode(), autoTestBtn: makeNode(),
    eventPill: makeNode(), testsBtn: makeNode(), rerunFailedBtn: makeNode(),
    coverageBtn: makeNode(), testLogBtn: makeNode(), purgeBtn: makeNode(),
    commitMsgBtn: makeNode(), gitBtn: makeNode(), exportBtn: makeNode(),
    yesBtn: makeNode(), nextBtn: makeNode(), excuseBtn: makeNode()
  };
  const ctrl = new sandbox.window.GmcContentEventsController({
    els, blockManager: { resetAutoSuiteQuota() {}, copyAndPurgeAll() {}, purgeAll() {} },
    chatInjector: fakeChat, gitManager: { panelEl: null }, exportMenu: null,
    testActions: { panel: { toggle() {}, isRunning: false } }, composerUi: { pickExcuse: () => "x" },
    eventHistoryPanel: historyPanel, sendBgMessage: sendBg, setBtnState() {},
    triggerProjectExport() {}, updateIndicators() {},
    getWatcherState: () => state, setWatcherState: (s) => { state = s; },
    isStarting: () => false, setStarting() {}, clearCommitMsgFlag() {}
  });
  ctrl.bindAll();

  els.eventPill.listeners.click({});
  assert.equal(prompts.length, 0);
  assert.equal(bodyChildren.length, 1);
  assert.equal(historyPanel.listEl.children.length, 3);
  const lastRow = historyPanel.listEl.children.at(2);
  assert.equal(lastRow.children.at(0).textContent, "✅ [COMPLET] a.py (2/2)");
  assert.ok(historyPanel.sendBtnEl.textContent.includes("(2)"));

  const firstRowBtns = historyPanel.listEl.children.at(0).children.at(1).children;
  firstRowBtns.at(0).listeners.click({ stopPropagation() {} });
  assert.equal(bgSent.at(-2).type, "RESET_FILE_EVENT");
  assert.equal(bgSent.at(-2).subject, "bad.py");
  assert.equal(historyPanel.listEl.children.length, 2);

  const testCtrl = new sandbox.window.GmcTestActionsController(
    fakeChat, sendBg, (btn, st, lbl) => { btn.state = st; btn.textContent = lbl; },
    { testsBtn: els.testsBtn, rerunFailedBtn: els.rerunFailedBtn, coverageBtn: els.coverageBtn },
    () => state, () => {}
  );
  testCtrl.renderCoverageIndicator();
  assert.equal(els.testsBtn.disabled, true);
  assert.ok(els.testsBtn.title.includes("Exécution bloquée"));
  testCtrl.openTestArgsOrStart(true, false);
  assert.equal(bgSent.some((m) => m.type === "GET_TEST_RUNNER_ARGS"), false);
  assert.equal(bgSent.some((m) => m.type === "START_PROJECT_TESTS"), false);

  const nextRowBtns = historyPanel.listEl.children.at(0).children.at(1).children;
  nextRowBtns.at(1).listeners.click({ stopPropagation() {} });
  assert.equal(bgSent.at(-2).type, "IGNORE_FILE_EVENT");
  assert.equal(bgSent.at(-2).subject, "part.py");
  assert.equal(historyPanel.listEl.children.length, 1);

  historyPanel.panelEl.children.at(2).children.at(1).listeners.click({ stopPropagation() {} });
  assert.equal(bodyChildren.length, 0);
});

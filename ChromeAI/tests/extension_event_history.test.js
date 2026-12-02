// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/extension_event_history.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("EventHistoryPanelManager affiche le dernier statut par fichier (max 10), envoie les KO à l'IA et reste ouvert jusqu'au clic Fermer", () => {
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
  for (const mod of ["event_history_panel.js", "test_panel.js", "test_actions.js", "content_events.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }

  const fakeChat = { insertPrompt: (txt, auto) => { prompts.push({ txt, auto }); return true; } };
  const sendBg = (msg, cb) => {
    bgSent.push(msg);
    if (msg.type === "GET_SYNTAX_ERROR") {
      cb({ ok: true, syntax_error: { file: "bad.py", message: "SyntaxError", snippet: "> 1: def x(" } });
    }
  };
  const historyPanel = new sandbox.window.GmcEventHistoryPanelManager(fakeChat, sendBg);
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
  assert.equal(historyPanel.listEl.children.at(2).textContent, "✅ [COMPLET] a.py (2/2)");
  assert.ok(historyPanel.sendBtnEl.textContent.includes("(2)"));

  historyPanel.sendBtnEl.listeners.click({ stopPropagation() {} });
  assert.equal(prompts.length, 1);
  assert.ok(prompts.at(0).txt.includes("[ATTENTE] part.py"));
  assert.ok(prompts.at(0).txt.includes("[SYNTAXE] bad.py"));
  assert.equal(prompts.at(0).txt.includes("a.py"), false);
  assert.equal(bodyChildren.length, 1);
  historyPanel.panelEl.children.at(2).children.at(1).listeners.click({ stopPropagation() {} });
  assert.equal(bodyChildren.length, 0);

  const testCtrl = new sandbox.window.GmcTestActionsController(
    fakeChat, sendBg, (btn, st, lbl) => { btn.state = st; btn.textContent = lbl; },
    { testsBtn: els.testsBtn, rerunFailedBtn: els.rerunFailedBtn, coverageBtn: els.coverageBtn },
    () => state, () => {}
  );
  testCtrl.startTestExecution(false, true);
  assert.equal(els.testsBtn.state, "fail");
  assert.equal(els.testsBtn.textContent, "⛔ Problème fichier");
  assert.equal(bgSent.some((m) => m.type === "START_PROJECT_TESTS"), false);
});

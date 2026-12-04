// Lancer avec : node --test tools/ChromeAI/tests/extension_build_package.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("ContentEventsController streame les logs de build_package.py en direct, arrête et envoie les échecs à l'IA", () => {
  const bgMsgs = [];
  const prompts = [];
  const intervals = [];
  const timeouts = [];
  const makeNode = (tag = "DIV") => ({
    tagName: tag, className: "", textContent: "", title: "", disabled: false, style: {}, children: [], listeners: {},
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); }, contains(c) { return this.set.has(c); } },
    append(...items) { this.children.push(...items); }, appendChild(n) { this.children.push(n); },
    addEventListener(ev, fn) { this.listeners[ev] = fn; }, remove() { this.removed = true; }
  });
  const sandbox = {
    window: {},
    document: { addEventListener() {}, createElement: (t) => makeNode(t), body: { appendChild() {} }, querySelectorAll: () => [] },
    chrome: { storage: { local: { get: (_k, cb) => cb({}), set() {} } } },
    setInterval(fn) { intervals.push(fn); return intervals.length; },
    clearInterval() {},
    setTimeout(fn) { timeouts.push(fn); return timeouts.length; },
    clearTimeout() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["test_panel.js", "content_automation.js", "content_events.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const els = {
    statusPill: makeNode("BUTTON"), autoSyntaxBtn: makeNode("BUTTON"), autoTestBtn: makeNode("BUTTON"),
    purgeBtn: makeNode("BUTTON"), eventPill: makeNode("BUTTON"), commitMsgBtn: makeNode("BUTTON"),
    gitBtn: makeNode("BUTTON"), buildBtn: makeNode("BUTTON"), buildLogBtn: makeNode("BUTTON"),
    exportBtn: makeNode("BUTTON"), testsBtn: makeNode("BUTTON"), testLogBtn: makeNode("BUTTON"),
    yesBtn: makeNode("BUTTON"), nextBtn: makeNode("BUTTON"), excuseBtn: makeNode("BUTTON"),
    projectSelect: { value: "AnonVault", addEventListener() {} }
  };
  let pollStep = 0;
  const ctrl = new sandbox.window.GmcContentEventsController({
    els,
    blockManager: { resetAutoSuiteQuota() {}, copyAndPurgeAll() {}, purgeAll() {} },
    chatInjector: { insertPrompt: (txt, auto) => { prompts.push({ txt, auto }); return true; } },
    gitManager: { buildCommitMessageOnlyPrompt: () => "" },
    exportMenu: null, testActions: { panel: { toggle() {}, isRunning: false } },
    composerUi: { pickExcuse: () => "" }, eventHistoryPanel: null,
    sendBgMessage(msg, cb) {
      bgMsgs.push(msg);
      if (msg.type === "START_BUILD_PACKAGE") cb({ ok: true });
      else if (msg.type === "POLL_BUILD_STREAM") {
        pollStep += 1;
        if (pollStep === 1) cb({ ok: true, running: true, chunk: "Archive : out.zip\n", offset: 18 });
        else cb({ ok: true, running: false, ok_build: true, passed: true, chunk: "OK\n", output: "Archive : out.zip\nOK", offset: 21 });
      } else if (msg.type === "STOP_BUILD_PACKAGE") cb({ ok: true });
    },
    setBtnState(btn, cls, lbl) { btn.stateCls = cls; if (lbl !== null) btn.textContent = lbl; },
    triggerProjectExport() {}, updateIndicators() {}, getWatcherState: () => ({ running: true, hasBuildPackage: true }),
    setWatcherState() {}, isStarting: () => false, setStarting() {}, canRequestCommitMsg: () => false, clearCommitMsgFlag() {}
  });
  ctrl.bindAll();
  els.buildBtn.listeners.click();
  assert.equal(bgMsgs.at(0).type, "START_BUILD_PACKAGE");
  assert.equal(els.buildBtn.disabled, true);
  assert.notEqual(ctrl.buildPanel.panelEl, null);
  intervals.at(-1)();
  assert.ok(ctrl.buildPanel.fullReport.includes("Archive : out.zip"));
  intervals.at(-1)();
  assert.equal(els.buildBtn.disabled, false);
  assert.equal(els.buildBtn.textContent, "✅ Package généré");
  timeouts.at(-1)();
  assert.equal(els.buildBtn.textContent, "🔨 Générer le package");

  ctrl.finalizeBuildPackage({ ok: false, error: "FileNotFoundError: missing icon.png" });
  assert.equal(els.buildBtn.textContent, "❌ Build KO");
  assert.equal(prompts.length, 1);
  assert.ok(prompts.at(0).txt.includes("tools/build_package.py"));
  assert.ok(prompts.at(0).txt.includes("FileNotFoundError: missing icon.png"));
});

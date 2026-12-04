// Lancer avec : node --test tools/ChromeAI/tests/extension_build_package.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("ContentEventsController streame les logs de build_package.py en direct, arrête et envoie les échecs à l'IA", () => {
  const appended = []; const sentBg = []; const prompts = [];
  const timers = {}; let nextTimerId = 1;
  const makeEl = (tag = "DIV") => ({
    tagName: tag, className: "", textContent: "", title: "", type: "", disabled: false, style: {}, scrollTop: 0, scrollHeight: 100, children: [], listeners: {},
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); }, contains(c) { return this.set.has(c); } },
    querySelectorAll: () => [],
    append(...items) { items.forEach((it) => this.appendChild(it)); },
    appendChild(c) { this.children.push(c); return c; },
    insertBefore(n, ref) { const i = this.children.indexOf(ref); if (i >= 0) this.children.splice(i, 0, n); else this.children.push(n); },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() { const i = appended.indexOf(this); if (i >= 0) appended.splice(i, 1); }
  });
  const sandbox = {
    window: { innerWidth: 1280, innerHeight: 800, location: { href: "https://www.google.com" } },
    navigator: { clipboard: { writeText: async () => {} } },
    document: { createElement: makeEl, body: { appendChild(el) { appended.push(el); } }, addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [] },
    chrome: { storage: { local: { get: (_k, cb) => cb({}), set() {} } } },
    setTimeout(fn) { const id = nextTimerId++; timers[id] = fn; return id; },
    clearTimeout(id) { delete timers[id]; },
    setInterval(fn) { const id = nextTimerId++; timers[id] = fn; return id; },
    clearInterval(id) { delete timers[id]; }
  };
  vm.createContext(sandbox);
  for (const mod of ["test_panel.js", "cycle_directives.js", "cycle_automation.js", "content_automation.js", "build_package_runner.js", "content_events.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const els = {
    buildBtn: makeEl("BUTTON"), buildLogBtn: makeEl("BUTTON"), statusPill: makeEl("SPAN"),
    autoSyntaxBtn: makeEl("BUTTON"), autoTestBtn: makeEl("BUTTON"), purgeBtn: makeEl("BUTTON"),
    eventPill: makeEl("SPAN"), commitMsgBtn: makeEl("BUTTON"), gitBtn: makeEl("BUTTON"),
    exportBtn: makeEl("BUTTON"), testsBtn: makeEl("BUTTON"), testLogBtn: makeEl("BUTTON"),
    yesBtn: makeEl("BUTTON"), nextBtn: makeEl("BUTTON"), excuseBtn: makeEl("BUTTON")
  };
  let pollStep = 0;
  const ctrl = new sandbox.window.GmcContentEventsController({
    els, blockManager: { resetAutoSuiteQuota() {}, purgeAll() {} },
    chatInjector: { insertPrompt(txt, auto) { prompts.push({ txt, auto }); return true; }, insertTestResults() { return true; } },
    gitManager: { buildCommitMessageOnlyPrompt: () => "" }, exportMenu: null,
    testActions: { panel: { toggle() {}, isRunning: false } }, composerUi: { pickExcuse: () => "" },
    eventHistoryPanel: null, sendBgMessage(msg, cb) {
      sentBg.push(msg);
      if (msg.type === "START_BUILD_PACKAGE") cb({ ok: true, running: true });
      else if (msg.type === "POLL_BUILD_STREAM") {
        pollStep += 1;
        if (pollStep === 1) cb({ ok: true, running: true, offset: 14, chunk: "Étape 1/2...\n" });
        else cb({ ok: true, running: false, passed: false, offset: 32, chunk: "Erreur build_package\n", output: "Étape 1/2...\nErreur build_package", error: "Traceback: syntax error" });
      }
    },
    setBtnState(btn, st, lbl) { if (lbl) btn.textContent = lbl; }, triggerProjectExport() {}, updateIndicators() {},
    getWatcherState: () => ({ running: true, hasBuildPackage: true }), setWatcherState() {},
    isStarting: () => false, setStarting() {}, canRequestCommitMsg: () => false, clearCommitMsgFlag() {}
  });
  ctrl.bindAll();
  els.buildBtn.listeners.click();
  assert.equal(els.buildBtn.disabled, true);
  assert.equal(appended.length, 1);
  assert.equal(ctrl.buildRunner.panel.stopBtnEl.style.display, "inline-flex");
  ctrl.buildRunner.panel.stopBtnEl.listeners.click();
  assert.equal(sentBg.at(-1).type, "STOP_BUILD_PACKAGE");
  const pollId = Object.keys(timers).at(-1);
  timers[pollId]();
  assert.ok(ctrl.buildRunner.panel.preEl.textContent.includes("Étape 1/2"));
  timers[pollId]();
  assert.equal(els.buildBtn.disabled, false);
  assert.equal(els.buildBtn.textContent, "❌ Build KO");
  assert.equal(prompts.length, 1);
  assert.ok(prompts.at(0).txt.includes("build_package.py"));
  assert.ok(prompts.at(0).txt.includes("Traceback: syntax error"));
});

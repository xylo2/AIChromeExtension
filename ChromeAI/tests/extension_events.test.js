// Lancer avec : node --test tools/ChromeAI/tests/extension_events.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("ContentEventsController active Auto-fix par défaut, gère Alt+P/S/T, Nouveau chat avec confirmation et export dossiers", () => {
  const docListeners = {}, prompts = [];
  let purgeAllCalls = 0, resetQuotaCalls = 0, testsClicked = 0, exportArgs = null, removedKey = null, confirmReply = false, confirmCalls = 0;
  let state = { running: true, hasSyntaxError: false, lastEvent: "[OK] a.py" };
  const makeBtn = () => ({
    textContent: "", disabled: false, listeners: {},
    classList: { set: new Set(), toggle(c, force) { force ? this.set.add(c) : this.set.delete(c); } },
    addEventListener(ev, fn) { this.listeners[ev] = fn; }, click() { testsClicked += 1; }
  });
  const baseOrigin = ["https://www", "google", "com"].join(".");
  const startHref = `${baseOrigin}/search?udm=50&mstk=abc`;
  const sandbox = {
    URL,
    require,
    __dirname: EXTENSION_DIR,
    window: { location: { href: startHref }, confirm: () => { confirmCalls += 1; return confirmReply; } },
    document: { addEventListener(ev, fn) { docListeners[ev] = fn; } },
    chrome: { storage: { local: { get: (_k, cb) => cb({}), set() {}, remove: (k) => { removedKey = k; } } } },
    setTimeout: () => {}
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "prompt_templates.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "git_push_ui_helper.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "git_commit_ui.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "content_automation.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "content_events_bindings.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "content_events.js"), "utf-8"), sandbox);
  const els = {
    statusPill: makeBtn(), autoSyntaxBtn: makeBtn(), copyPurgeAllBtn: makeBtn(), purgeBtn: makeBtn(), eventPill: makeBtn(), commitMsgBtn: makeBtn(),
    gitBtn: makeBtn(), newChatBtn: makeBtn(), exportBtn: makeBtn(), testsBtn: makeBtn(), testLogBtn: makeBtn(), yesBtn: makeBtn(), nextBtn: makeBtn(), excuseBtn: makeBtn()
  };
  const ctrl = new sandbox.window.GmcContentEventsController({
    els,
    blockManager: { copyAndPurgeAll: () => { purgeAllCalls += 1; }, purgeAll: () => {}, resetAutoSuiteQuota: () => { resetQuotaCalls += 1; } },
    chatInjector: { insertPrompt: (txt, auto) => prompts.push({ txt, auto }) },
    gitManager: { panelEl: null, uiHelper: new sandbox.window.GmcGitCommitUiHelper(null), buildCommitMessageOnlyPrompt: () => "COMMIT" },
    exportMenu: { menuEl: null, toggle: (cb, folders) => cb("skeleton", folders.slice(0, 1)) },
    testActions: { panel: { toggle: () => {} } }, composerUi: { pickExcuse: () => "Excuse" },
    sendBgMessage: (msg, cb) => {
      if (msg.type === "GET_SYNTAX_ERROR") cb({ ok: true, syntax_error: { file: "app.py", message: "SyntaxError", snippet: "> 1: def x(" } });
      else if (msg.type === "EXPORT_FOLDERS") cb({ ok: true, folders: ["ChromeAI", "export"] });
    },
    setBtnState: () => {}, triggerProjectExport: (m, sub) => { exportArgs = { m, sub }; }, updateIndicators: () => {},
    getWatcherState: () => state, setWatcherState: (s) => { state = s; }, isStarting: () => false, setStarting: () => {}, clearCommitMsgFlag: () => {}
  });
  ctrl.bindAll();
  assert.equal(ctrl.auto.autoFixEnabled, true);
  ctrl.handleStateUpdate({ running: true, hasSyntaxError: true, lastEvent: "[SYNTAXE] app.py (ligne 1)" });
  assert.equal(prompts.length, 1);
  els.autoSyntaxBtn.listeners.click();
  assert.equal(ctrl.auto.autoFixEnabled, false);
  els.exportBtn.listeners.click();
  assert.deepEqual(exportArgs, { m: "skeleton", sub: ["ChromeAI"] });
  els.nextBtn.listeners.click();
  assert.deepEqual(prompts.at(-1), { txt: "Continue", auto: true });
  docListeners.keydown({ altKey: true, ctrlKey: false, metaKey: false, key: "p", preventDefault() {} });
  docListeners.keydown({ altKey: true, ctrlKey: false, metaKey: false, key: "s", preventDefault() {} });
  assert.deepEqual(prompts.at(-1), { txt: "Continue", auto: true });
  assert.equal(prompts.some((p) => p.txt === "Suite"), false);
  assert.ok(resetQuotaCalls >= 2);
  docListeners.keydown({ altKey: true, ctrlKey: false, metaKey: false, key: "t", preventDefault() {} });
  assert.equal(purgeAllCalls, 1);
  assert.equal(testsClicked, 1);
  els.newChatBtn.listeners.click();
  assert.equal(confirmCalls, 1);
  assert.equal(sandbox.window.location.href, startHref);
  confirmReply = true;
  els.newChatBtn.listeners.click();
  assert.equal(confirmCalls, 2);
  assert.equal(removedKey, "pendingFreshExportAt");
  assert.equal(sandbox.window.location.href, `${baseOrigin}/search?udm=50`);
});
test("startWatcherFromPill affiche la popin d'erreur et la commande install_native_host.py si missingHost", () => {
  const bodyChildren = [];
  const makeEl = (tag = "DIV") => ({
    tagName: tag, className: "", textContent: "", type: "", listeners: {}, children: [],
    append(...items) { this.children.push(...items); },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() { const i = bodyChildren.indexOf(this); if (i >= 0) bodyChildren.splice(i, 1); }
  });
  const installCmd = 'python "C:\\git\\tools\\watch_clipboard\\install_native_host.py" ext-abc';
  const sandbox = {
    window: {},
    document: {
      createElement: makeEl,
      querySelector: () => null,
      body: { appendChild(el) { bodyChildren.push(el); } },
      addEventListener() {}
    },
    chrome: { storage: { local: { get: (_k, cb) => cb({ savedExtraArgs: "" }), set() {} } } },
    setTimeout: () => {}
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "watcher_start_dialog.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "content_events_bindings.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "content_events.js"), "utf-8"), sandbox);
  const statusPill = makeEl("BUTTON");
  let starting = false;
  const ctrl = new sandbox.window.GmcContentEventsController({
    els: { statusPill },
    blockManager: { resetAutoSuiteQuota() {}, copyAndPurgeAll() {}, purgeAll() {} },
    chatInjector: { insertPrompt() {} },
    gitManager: {},
    exportMenu: null,
    testActions: { panel: { toggle() {} } },
    composerUi: { pickExcuse: () => "" },
    sendBgMessage: (msg, cb) => {
      if (msg.type === "START_WATCHER") {
        cb({ ok: false, missingHost: true, error: "Specified native messaging host not found.", installCommand: installCmd });
      }
    },
    setBtnState() {}, triggerProjectExport() {}, updateIndicators() {},
    getWatcherState: () => ({ running: false }), setWatcherState() {},
    isStarting: () => starting, setStarting: (v) => { starting = v; }, clearCommitMsgFlag() {}
  });
  ctrl.bindAll();
  statusPill.listeners.click();
  assert.equal(bodyChildren.length, 1);
  const errPanel = bodyChildren.at(0);
  assert.equal(errPanel.className, "gmc-git-panel gmc-start-error-panel");
  assert.equal(errPanel.children.at(0).textContent, "⚠️ Autorisation Native Messaging requise");
  assert.equal(errPanel.children.at(1).children.at(2).textContent, installCmd);
});

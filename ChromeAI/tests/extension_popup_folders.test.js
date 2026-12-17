// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("WatcherPopupController configure les champs actifs, réveille/arrête et synchronise customRootDir", async () => {
  const domById = {};
  const sentMsgs = [];
  let stopReply = { ok: false, error: "Serveur injoignable." };

  const makeEl = (tag, id = "") => {
    const el = {
      tagName: tag,
      id,
      value: "",
      textContent: "",
      title: "",
      disabled: false,
      checked: true,
      style: {},
      options: [],
      children: [],
      listeners: {},
      classList: {
        set: new Set(),
        toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); }
      },
      appendChild(opt) { this.options.push(opt); this.children.push(opt); },
      addEventListener(ev, fn) { this.listeners[ev] = fn; }
    };
    if (id) domById[id] = el;
    return el;
  };

  for (const [id, tag] of [
    ["rootDirInput", "INPUT"], ["testRunner", "INPUT"], ["extraArgsInput", "INPUT"],
    ["watcherPortInput", "INPUT"], ["previewCommand", "CODE"], ["portInfoText", "DIV"],
    ["installCommandText", "CODE"], ["installHelpBox", "DIV"], ["masterToggleBtn", "BUTTON"],
    ["errText", "DIV"], ["dirText", "DIV"], ["lastText", "DIV"], ["badge", "SPAN"],
    ["activityLogBox", "DIV"], ["startBtn", "BUTTON"], ["stopBtn", "BUTTON"], ["saveDiagBtn", "BUTTON"]
  ]) makeEl(tag, id);

  const savedStorage = {
    customRootDir: "D:\\workspace",
    watcherPort: 18770,
    watchClipboardState: { running: false }
  };

  const sandbox = {
    window: { addEventListener() {} },
    globalThis: {},
    fetch: async () => ({ status: 503, ok: false }),
    AbortSignal: { timeout: () => ({}) },
    document: {
      getElementById: (id) => domById[id] || null,
      createElement: (tag) => makeEl(tag),
      createTextNode: (t) => ({ textContent: t }),
      addEventListener() {}
    },
    chrome: {
      action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
      alarms: { create() {}, clear() {}, onAlarm: { addListener() {} } },
      tabs: { query: async () => [], onActivated: { addListener() {} }, onUpdated: { addListener() {} } },
      windows: { WINDOW_ID_NONE: -1, onFocusChanged: { addListener() {} } },
      runtime: {
        id: "ext-123",
        lastError: null,
        onInstalled: { addListener() {} },
        onStartup: { addListener() {} },
        onMessage: { addListener() {} },
        onConnect: { addListener() {} },
        sendMessage(msg, cb) {
          sentMsgs.push(msg);
          if (msg.type === "WAKEUP_WATCHER") {
            cb({ ok: true, port: 18770, state: { running: true, port: 18770, targetDir: "D:\\workspace" } });
          } else if (msg.type === "STOP_WATCHER") {
            cb(stopReply);
          } else if (msg.type === "GET_STATUS") {
            cb({ running: false, port: 18770 });
          } else if (msg.type === "GET_ACTIVITY_LOG") {
            cb({ ok: true, entries: [] });
          }
        }
      },
      storage: {
        local: {
          get: (_keys, cb) => {
            if (typeof cb === "function") cb({ ...savedStorage });
            return Promise.resolve({ ...savedStorage });
          },
          set: (obj) => { Object.assign(savedStorage, obj); return Promise.resolve(); },
          remove: (k) => { delete savedStorage[k]; return Promise.resolve(); }
        }
      }
    },
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {}
  };
  vm.createContext(sandbox);
  const { WatcherPopupController } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/popup/index.ts"),
    sandbox
  );
  const { WatcherBackgroundService } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/background/service.ts"),
    sandbox
  );
  const { ContentEventsController } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/runtime/content_events.ts"),
    sandbox
  );

  const popup = new WatcherPopupController();
  popup.init();
  await new Promise((r) => setImmediate(r));

  assert.equal(domById.rootDirInput.value, "D:\\workspace");
  assert.equal(domById.watcherPortInput.value, "18770");
  assert.equal(
    domById.previewCommand.textContent,
    "python tools\\watch_clipboard\\watch_clipboard.py D:\\workspace"
  );
  const logReq = sentMsgs.find((m) => m.type === "GET_ACTIVITY_LOG");
  assert.equal(logReq?.systemOnly, true);

  domById.startBtn.listeners.click();
  await new Promise((r) => setImmediate(r));
  const wakeMsg = sentMsgs.find((m) => m.type === "WAKEUP_WATCHER");
  assert.equal(wakeMsg?.autoStart, true);

  domById.stopBtn.listeners.click();
  await new Promise((r) => setImmediate(r));
  assert.equal(domById.stopBtn.disabled, false);
  assert.equal(domById.errText.textContent, "Serveur injoignable.");

  stopReply = { ok: true, state: { running: false, port: 18770 } };
  domById.stopBtn.listeners.click();
  await new Promise((r) => setImmediate(r));
  assert.equal(domById.stopBtn.disabled, false);

  const bg = new WatcherBackgroundService();
  await new Promise((resolve) => bg.handleMessage({
    type: "SAVE_DIAG_CONFIG",
    savedRootDir: "E:\\git",
    testRunner: "",
    extraArgs: "",
    watcherPort: 18775
  }, resolve));

  assert.equal(savedStorage.savedRootDir, "E:\\git");
  assert.equal(savedStorage.customRootDir, "E:\\git");
  assert.equal(savedStorage.watcherPort, 18775);

  const projectSelect = makeEl("SELECT");
  const testActions = {
    lastFailedTests: ["test_old"],
    lastTestsPassed: true,
    resetTestsButton() { this.resetCalled = true; }
  };
  const webMsgs = [];
  const persistedTabs = [];

  const eventsCtrl = new ContentEventsController({
    els: {
      projectSelect, statusPill: makeEl("BUTTON"), purgeBtn: makeEl("BUTTON"),
      eventPill: makeEl("BUTTON"), commitMsgBtn: makeEl("BUTTON"), gitBtn: makeEl("BUTTON"),
      exportBtn: makeEl("BUTTON"), testsBtn: makeEl("BUTTON"), testLogBtn: makeEl("BUTTON"),
      yesBtn: makeEl("BUTTON"), nextBtn: makeEl("BUTTON"), excuseBtn: makeEl("BUTTON")
    },
    blockManager: { resetAutoSuiteQuota() {}, copyAndPurgeAll() {}, purgeAll() {} },
    chatInjector: { insertPrompt() {} },
    gitManager: { panelEl: null, close() {} },
    exportMenu: { menuEl: null, close() {} },
    testActions,
    composerUi: { pickExcuse: () => "x" },
    sendBgMessage: (msg, cb) => {
      webMsgs.push(msg);
      cb?.({ running: true, activeProject: msg.project });
    },
    persistTabProject: (proj) => persistedTabs.push(proj),
    setBtnState() {},
    triggerProjectExport() {},
    updateIndicators() {},
    getWatcherState: () => ({ running: true }),
    setWatcherState() {},
    isStarting: () => false,
    setStarting() {},
    clearCommitMsgFlag() {}
  });

  eventsCtrl.bindAll();
  projectSelect.value = "AudioTranscriber";
  projectSelect.listeners.change();

  assert.equal(testActions.lastFailedTests.length, 0);
  assert.equal(testActions.resetCalled, true);
  assert.deepEqual(persistedTabs, ["AudioTranscriber"]);
  assert.equal(webMsgs.at(-1)?.type, "REFRESH_STATUS");
  assert.equal(webMsgs.at(-1)?.project, "AudioTranscriber");
  assert.equal(webMsgs.some((m) => m.type === "SET_ACTIVE_PROJECT"), false);
});

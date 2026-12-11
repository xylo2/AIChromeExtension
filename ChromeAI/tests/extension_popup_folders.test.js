// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("WatcherPopupController configure rootDirInput et ContentEventsController pilote le projet web", () => {
  const domById = {};
  const sentMsgs = [];
  const makeEl = (tag, id = "") => {
    const el = {
      tagName: tag, id, value: "", textContent: "", title: "", disabled: false, checked: true,
      style: {}, options: [], children: [], listeners: {},
      classList: { set: new Set(), toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); } },
      appendChild(opt) { this.options.push(opt); this.children.push(opt); },
      addEventListener(ev, fn) { this.listeners[ev] = fn; }
    };
    if (id) domById[id] = el;
    return el;
  };

  for (const [id, tag] of [
    ["rootDirInput", "INPUT"], ["customBaseUrl", "INPUT"], ["testRunner", "INPUT"],
    ["extraArgsInput", "INPUT"], ["autoFixPrompt", "TEXTAREA"], ["autoStartWatcher", "INPUT"],
    ["diagHost", "INPUT"], ["diagPort", "INPUT"], ["previewCommand", "CODE"],
    ["installCommandText", "CODE"], ["installHelpBox", "DIV"], ["errText", "DIV"],
    ["dirText", "DIV"], ["lastText", "DIV"], ["badge", "SPAN"], ["activityLogBox", "DIV"],
    ["startBtn", "BUTTON"], ["stopBtn", "BUTTON"], ["saveDiagBtn", "BUTTON"]
  ]) makeEl(tag, id);

  const savedStorage = {};
  const sandbox = {
    window: { addEventListener() {} },
    document: {
      getElementById: (id) => domById[id] || null,
      createElement: (tag) => makeEl(tag),
      createTextNode: (t) => ({ textContent: t }),
      addEventListener() {}
    },
    chrome: {
      runtime: {
        id: "ext-123",
        lastError: null,
        sendMessage(msg, cb) {
          sentMsgs.push(msg);
          if (msg.type === "START_WATCHER") cb({ ok: true, state: { running: true, targetDir: msg.targetDir, checkedAt: "12:00:01" } });
          else if (msg.type === "REFRESH_STATUS") cb({ running: false, checkedAt: "12:00:00" });
          else if (msg.type === "GET_ACTIVITY_LOG") cb({ ok: true, entries: [] });
        }
      },
      storage: {
        local: {
          get: (_keys, cb) => cb({ customRootDir: "D:\\workspace", watchClipboardState: { running: false } }),
          set: (obj) => Object.assign(savedStorage, obj)
        }
      }
    },
    setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {}, setInterval: () => 1, clearInterval() {}
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "popup_view.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "popup.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "content_events.js"), "utf-8"), sandbox);
  const popup = new sandbox.window.GmcPopupController();
  popup.init();
  assert.equal(domById.rootDirInput.value, "D:\\workspace");
  assert.equal(domById.previewCommand.textContent, "python tools\\watch_clipboard\\watch_clipboard.py D:\\workspace");
  domById.startBtn.listeners.click();
  assert.equal(sentMsgs.find((m) => m.type === "START_WATCHER")?.targetDir, "D:\\workspace");

  domById.stopBtn.listeners.click();
  assert.equal(sentMsgs.filter((m) => m.type === "STOP_WATCHER").length, 1);

  const projectSelect = makeEl("SELECT");
  const testActions = { lastFailedTests: ["test_old"], lastTestsPassed: true, resetTestsButton() { this.resetCalled = true; } };
  const webMsgs = [];
  const eventsCtrl = new sandbox.window.GmcContentEventsController({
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
    sendBgMessage: (msg, cb) => { webMsgs.push(msg); cb?.({ running: true, activeProject: msg.project }); },
    setBtnState() {}, triggerProjectExport() {}, updateIndicators() {},
    getWatcherState: () => ({ running: true }), setWatcherState() {},
    isStarting: () => false, setStarting() {}, clearCommitMsgFlag() {}
  });
  eventsCtrl.bindAll();
  projectSelect.value = "AudioTranscriber";
  projectSelect.listeners.change();
  assert.equal(testActions.lastFailedTests.length, 0);
  assert.equal(testActions.resetCalled, true);
  assert.equal(webMsgs.at(-1)?.type, "SET_ACTIVE_PROJECT");
  assert.equal(webMsgs.at(-1)?.project, "AudioTranscriber");
});

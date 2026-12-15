// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/block_ack_helper.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("BlockAckHelper.syncSingleTargetPending supporte HTMLCollection sans .at() et vérifie les compteurs monotones", () => {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "block_ack_helper.js"), "utf-8"), sandbox);
  const AckHelper = sandbox.window.GmcBlockAckHelper;

  const span = { textContent: "📄 utils.js (10 lignes)" };
  const htmlCollectionWithoutAt = { 0: span, length: 1 };
  const row = { children: htmlCollectionWithoutAt, firstElementChild: span };
  const groupListEl = { children: { 0: row, length: 1 } };
  const batchBtn = { textContent: "📋 Copier & purger", disabled: false };
  const purgeBtn = { disabled: false };
  const item = {
    headerName: "utils.js",
    labelEl: { textContent: "" },
    groupListEl,
    batchBtn,
    purgeButtons: [purgeBtn]
  };

  AckHelper.syncSingleTargetPending(item, "En attente...");
  assert.equal(item.awaitingWatcherAck, true);
  assert.ok(span.textContent.includes("En attente..."));
  assert.equal(batchBtn.disabled, true);
  assert.equal(purgeBtn.disabled, true);

  AckHelper.syncSingleTargetPending(item, "");
  assert.equal(item.awaitingWatcherAck, false);
  assert.equal(batchBtn.disabled, false);
  assert.equal(batchBtn.textContent, "📋 Copier & purger");
  assert.equal(purgeBtn.disabled, false);

  const baseCounts = new Map([["app.py | 2/2", 1]]);
  assert.equal(
    AckHelper.hasConfirmedHeaders(
      { running: true, processedSeq: 10, processedHeaderCounts: { "app.py | 2/2": 1 }, processedHeaders: ["app.py | 2/2"] },
      ["app.py | 2/2"],
      10,
      baseCounts
    ),
    false
  );
  assert.equal(
    AckHelper.hasConfirmedHeaders(
      { running: true, processedSeq: 11, processedHeaderCounts: { "app.py | 2/2": 2 }, processedHeaders: ["app.py | 2/2"] },
      ["app.py | 2/2"],
      10,
      baseCounts
    ),
    true
  );
});
test("BlockAckHelper et CodeBlockManager transmettent en HTTP direct ou basculent en repli presse-papiers", async () => {
  const sentMsgs = [];
  let clipboardWriteCalls = 0;
  let lastCopiedClipboard = "";
  let failDirectHttp = false;
  const makeClassList = () => ({
    set: new Set(),
    add(...cs) { cs.forEach((c) => this.set.add(c)); },
    remove(...cs) { cs.forEach((c) => this.set.delete(c)); },
    toggle(c, f) { if (f) this.set.add(c); else this.set.delete(c); },
    contains(c) { return this.set.has(c); }
  });
  const makeEl = (tag, text = "") => ({
    nodeType: 1, tagName: tag, className: "", textContent: text, title: "", type: "",
    disabled: false, style: {}, attrs: {}, children: [], listeners: {},
    parentNode: null, parentElement: null, isConnected: true,
    classList: makeClassList(),
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k] || null; },
    removeAttribute(k) { delete this.attrs[k]; },
    closest: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    append(...items) {
      items.forEach((it) => { it.parentNode = this; it.parentElement = this; this.children.push(it); });
    },
    appendChild(it) {
      it.parentNode = this; it.parentElement = this; this.children.push(it); return it;
    },
    insertBefore(it, ref) {
      it.parentNode = this; it.parentElement = this;
      const idx = this.children.indexOf(ref);
      if (idx >= 0) this.children.splice(idx, 0, it);
      else this.children.push(it);
      return it;
    },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() {}
  });
  const pre1 = makeEl("PRE", "=== FILE_PART: app.py | 1/2 ===\na = 1\n");
  const pre2Old = makeEl("PRE", "=== FILE_PART: app.py | 2/2 ===\nb = 2\n");
  const pre2Live = makeEl("PRE", "=== FILE_PART: app.py | 2/2 ===\nb = 2\n");
  const oldBox = makeEl("DIV");
  oldBox.append(pre2Old);
  const box = makeEl("DIV");
  box.append(pre1, pre2Live);
  let activePres = [pre1, pre2Old];

  const sandbox = {
    window: {},
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async (txt) => { clipboardWriteCalls += 1; lastCopiedClipboard = txt; } } },
    document: {
      body: makeEl("BODY"),
      addEventListener() {},
      createElement: makeEl,
      querySelectorAll: (sel) => (sel === "pre" ? activePres : [])
    },
    chrome: {
      runtime: {
        id: "ext-ack",
        lastError: null,
        sendMessage(msg, cb) {
          sentMsgs.push(msg);
          if (failDirectHttp) { cb(null); return; }
          if (msg.type === "PROCESS_CLIPBOARD_DIRECT") {
            cb({ ok: true, updated: 1, processedSeq: 6, processedHeaderCounts: { "app.py | 1/2": 1, "app.py | 2/2": 1 }, processedHeaders: ["app.py | 1/2", "app.py | 2/2"] });
          }
        }
      }
    },
    setTimeout,
    clearTimeout
  };
  vm.createContext(sandbox);
  for (const mod of ["spill_heuristics.js", "spill_detector.js", "block_controls_render.js", "block_controls_ui.js", "turn_group_renderer.js", "turn_grouper.js", "block_ack_helper.js", "block_purge_helper.js", "block_manager.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf8"), sandbox);
  }
  const AckHelper = sandbox.window.GmcBlockAckHelper;
  assert.equal(AckHelper.hasConfirmedHeaders({ running: true, processedSeq: 6, processedHeaders: ["app.py | 2/2"] }, ["app.py | 2/2"], 5), true);

  const mgr = new sandbox.window.GmcCodeBlockManager(new sandbox.window.GmcSpillDetector(), null);
  mgr.scan(false);
  const item1 = mgr.trackedBlocks.at(0);
  const item2Stale = mgr.trackedBlocks.at(1);
  mgr.purgeDomOnly(item1);
  item2Stale.placeholderPurgeBtn.listeners.pointerdown({ stopPropagation() {} });
  pre2Old.isConnected = false;
  activePres = [pre1, pre2Live];

  const purged = await mgr.copyAndPurgeFrom(item2Stale);
  assert.equal(purged, 1);
  assert.equal(clipboardWriteCalls, 0);
  assert.equal(sentMsgs.some((m) => m.type === "PROCESS_CLIPBOARD_DIRECT"), true);
  assert.equal(mgr.getUnpurgedCount(), 0);

  failDirectHttp = true;
  const fallbackOk = await AckHelper.copyAndConfirmBeforePurge([{ headerName: "fallback.py", purged: false }], "=== FILE: fallback.py ===\nx = 1", mgr);
  assert.equal(fallbackOk, true);
  assert.equal(clipboardWriteCalls, 1);
  assert.match(lastCopiedClipboard, /fallback\.py/);
});
test("BlockAckHelper valide le repli presse-papiers sans erreur en mode console 401", async () => {
  const loggedEvents = [];
  const refreshMsgs = [];
  let copiedText = "";
  const sandbox = {
    window: {},
    navigator: {
      clipboard: {
        writeText: async (txt) => { copiedText = txt; }
      }
    },
    chrome: {
      runtime: {
        id: "ext-console-401",
        lastError: null,
        sendMessage(msg, cb) {
          if (msg.type === "PROCESS_CLIPBOARD_DIRECT") {
            cb({ ok: false, error: "Erreur HTTP 401 (unauthorized)" });
            return;
          }
          if (msg.type === "REFRESH_STATUS") {
            refreshMsgs.push(msg);
            cb({ running: true, processedSeq: 4, processedHeaders: [] });
            return;
          }
          if (msg.type === "LOG_LOCAL_EVENT") {
            loggedEvents.push(msg);
          }
          cb(null);
        }
      }
    },
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {}
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "block_ack_ui.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "block_ack_helper.js"), "utf-8"), sandbox);

  const AckHelper = sandbox.window.GmcBlockAckHelper;
  const mgr = { syncItem() {} };
  const ok = await AckHelper.copyAndConfirmBeforePurge(
    [{ headerName: "console_demo.py", purged: false }],
    "=== FILE: console_demo.py ===\nVAL = 1\n",
    mgr
  );
  assert.equal(ok, true);
  assert.match(copiedText, /console_demo\.py/);
  assert.equal(loggedEvents.length, 0);
  assert.equal(refreshMsgs.some((m) => m.softRefresh === true), true);
});

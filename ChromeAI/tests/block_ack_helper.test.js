// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

/** Charge BlockAckHelper et CodeBlockManager dans un contexte VM isolé. */
function loadBlockAckEnv(runtimeHandler) {
  const { document, body, createElement } = createDomEnvironment();
  const clipboardWrites = [];
  const sandbox = {
    window: { innerWidth: 1200, innerHeight: 800 },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async (t) => { clipboardWrites.push(t); } } },
    document,
    chrome: { runtime: { id: "ext-ack", lastError: null, sendMessage: runtimeHandler } },
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {}
  };
  vm.createContext(sandbox);
  const { SpillDetector } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/parser/spill_detector.ts"), sandbox);
  const { BlockAckHelper } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/blocks/block_ack_helper.ts"), sandbox);
  const { CodeBlockManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/blocks/block_manager.ts"), sandbox);
  const mgr = new CodeBlockManager(new SpillDetector(), null);
  return { body, createElement, BlockAckHelper, mgr, clipboardWrites };
}
test("BlockAckHelper.syncSingleTargetPending supporte HTMLCollection sans .at() et vérifie les compteurs monotones", () => {
  const { createElement, BlockAckHelper } = loadBlockAckEnv((_m, cb) => cb?.({ ok: true }));
  const row = createElement("DIV");
  const badge = createElement("SPAN", "En attente");
  row.appendChild(badge);
  const fakeHtmlCollection = { 0: badge, length: 1 };
  Object.defineProperty(row, "children", { get: () => fakeHtmlCollection });

  const item = { headerName: "a.py", groupListEl: row, purgeButtons: [] };
  assert.doesNotThrow(() => BlockAckHelper.syncSingleTargetPending(item, "⏳ Envoi..."));

  const baseCounts = new Map([["a.py", 1]]);
  const okSt = { running: true, processedSeq: 11, processedHeaderCounts: { "a.py": 2 } };
  const staleSt = { running: true, processedSeq: 10, processedHeaderCounts: { "a.py": 1 } };
  assert.equal(BlockAckHelper.hasConfirmedHeaders(okSt, ["a.py"], 10, baseCounts), true);
  assert.equal(BlockAckHelper.hasConfirmedHeaders(staleSt, ["a.py"], 10, baseCounts), false);
});

test("BlockAckHelper et CodeBlockManager transmettent en HTTP direct sans copie presse-papiers", async () => {
  const { body, createElement, mgr, clipboardWrites } = loadBlockAckEnv((msg, cb) => {
    if (msg.type === "GET_STATUS") {
      cb?.({ ok: true, state: { updated: 1, processedSeq: 5 } });
    } else {
      cb?.({ ok: true, direct: true, updated: 2, processed_seq: 6 });
    }
  });
  const box = createElement("DIV");
  box.appendChild(createElement("PRE", "=== FILE: ok.py ===\nX = 1\n=== END_FILE ==="));
  body.appendChild(box);
  mgr.scan(false);

  await mgr.copyAndPurge(mgr.trackedBlocks[0]);
  assert.equal(clipboardWrites.length, 0);
  assert.equal(mgr.isItemPurged(mgr.trackedBlocks[0]), true);
});

test("BlockAckHelper et CodeBlockManager basculent en repli presse-papiers si HTTP direct indisponible", async () => {
  const { body, createElement, mgr, clipboardWrites } = loadBlockAckEnv((_msg, cb) => {
    cb?.({ ok: false, fallbackClipboard: true });
  });
  const box = createElement("DIV");
  box.appendChild(createElement("PRE", "=== FILE: fb.py ===\nY = 2\n=== END_FILE ==="));
  body.appendChild(box);
  mgr.scan(false);

  await mgr.copyAndPurge(mgr.trackedBlocks[0]);
  assert.equal(clipboardWrites.length, 1);
  assert.match(clipboardWrites[0], /fb\.py/);
});

test("BlockAckHelper valide le repli presse-papiers sans erreur en mode console 401", async () => {
  const { BlockAckHelper, mgr, clipboardWrites } = loadBlockAckEnv((_msg, cb) => {
    cb?.({ ok: false, fallbackClipboard: true });
  });
  const item = { headerName: "c401.py", purged: false, purgeButtons: [] };
  const ok = await BlockAckHelper.copyAndConfirmBeforePurge(
    [item],
    "=== FILE: c401.py ===\nZ = 3\n=== END_FILE ===",
    mgr
  );
  assert.equal(ok, true);
  assert.equal(clipboardWrites.length, 1);
});

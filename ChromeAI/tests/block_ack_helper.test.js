// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/block_ack_helper.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("BlockAckHelper.syncSingleTargetPending supporte HTMLCollection sans .at()", () => {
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
});

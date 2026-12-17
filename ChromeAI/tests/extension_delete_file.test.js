// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("SpillDetector, CodeBlockManager et FloatingBarUiHelper gèrent === DELETE_FILE: ... ===", async () => {
  const { document, body, createElement } = createDomEnvironment();
  let copiedText = "";

  const preDelete = createElement("PRE", "=== DELETE_FILE: tools/old_module.py ===");
  const parentBox = createElement("DIV");
  parentBox.appendChild(preDelete);
  body.appendChild(parentBox);

  const sandbox = {
    window: {},
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async (t) => { copiedText = t; } } },
    document,
    chrome: {
      runtime: {
        id: "ext-del",
        lastError: null,
        sendMessage(_msg, cb) { cb?.(null); }
      }
    },
    setTimeout: () => 1,
    clearTimeout() {}
  };
  vm.createContext(sandbox);

  const { SpillDetector } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/parser/spill_detector.ts"),
    sandbox
  );
  const { CodeBlockManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/blocks/block_manager.ts"),
    sandbox
  );
  const { FloatingBarUiHelper } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/ui/floating_bar_ui.ts"),
    sandbox
  );

  const spill = new SpillDetector();
  assert.equal(spill.isBoundaryTag("=== DELETE_FILE: tools/old_module.py ==="), true);

  const mgr = new CodeBlockManager(spill, null);
  mgr.scan(false);
  assert.equal(mgr.trackedBlocks.length, 1);

  const item = mgr.trackedBlocks.at(0);
  assert.equal(item.isDeleteBlock, true);
  assert.equal(item.headerName, "tools/old_module.py");

  await mgr.copyAndPurge(item);
  assert.equal(copiedText, "=== DELETE_FILE: tools/old_module.py ===\n=== END_FILE ===");
  assert.equal(mgr.isItemPurged(item), true);

  const pill = FloatingBarUiHelper.formatCleanEventPill({
    lastEvent: "[SUPPRIMÉ] tools/old_module.py"
  });
  assert.equal(pill.text, "🗑️ [SUPPRIMÉ]");
  assert.equal(pill.isNonFunc, false);
});

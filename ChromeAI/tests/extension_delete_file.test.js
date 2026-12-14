// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("SpillDetector, CodeBlockManager et FloatingBarUiHelper gèrent === DELETE_FILE: ... ===", async () => {
  let copiedText = "";
  const makeEl = (tag, text = "") => ({
    nodeType: 1, tagName: tag, className: "", textContent: text, title: "", type: "",
    disabled: false, style: {}, attrs: {}, children: [], listeners: {},
    parentNode: null, parentElement: null, isConnected: true,
    classList: { set: new Set(), add(...cs) { cs.forEach((c) => this.set.add(c)); }, remove(...cs) { cs.forEach((c) => this.set.delete(c)); }, toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); }, contains(c) { return this.set.has(c); } },
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] || null; }, removeAttribute(k) { delete this.attrs[k]; },
    closest: () => null, querySelector: () => null, querySelectorAll: () => [],
    append(...items) { items.forEach((it) => { it.parentNode = this; it.parentElement = this; this.children.push(it); }); },
    appendChild(it) { it.parentNode = this; it.parentElement = this; this.children.push(it); return it; },
    insertBefore(it, ref) { it.parentNode = this; it.parentElement = this; const idx = this.children.indexOf(ref); if (idx >= 0) this.children.splice(idx, 0, it); else this.children.push(it); return it; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; }, remove() {}
  });
  const preDelete = makeEl("PRE", "=== DELETE_FILE: tools/old_module.py ===");
  const parentBox = makeEl("DIV");
  parentBox.appendChild(preDelete);

  const sandbox = {
    window: {}, Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async (t) => { copiedText = t; } } },
    document: { body: makeEl("BODY"), addEventListener() {}, createElement: makeEl, querySelectorAll: (sel) => (sel === "pre" ? [preDelete] : []) },
    setTimeout: () => 1, clearTimeout() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["spill_heuristics.js", "spill_detector.js", "block_controls_render.js", "block_controls_ui.js", "block_ack_helper.js", "block_purge_helper.js", "block_manager.js", "floating_bar_ui.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }

  const spill = new sandbox.window.GmcSpillDetector();
  assert.equal(spill.isBoundaryTag("=== DELETE_FILE: tools/old_module.py ==="), true);

  const mgr = new sandbox.window.GmcCodeBlockManager(spill, null);
  mgr.scan(false);
  assert.equal(mgr.trackedBlocks.length, 1);
  const item = mgr.trackedBlocks.at(0);
  assert.equal(item.isDeleteBlock, true);
  assert.equal(item.headerName, "tools/old_module.py");

  await mgr.copyAndPurge(item);
  assert.equal(copiedText, "=== DELETE_FILE: tools/old_module.py ===");
  assert.equal(mgr.isItemPurged(item), true);

  const pill = sandbox.window.GmcFloatingBarUiHelper.formatCleanEventPill({ lastEvent: "[SUPPRIMÉ] tools/old_module.py" });
  assert.equal(pill.text, "🗑️ [SUPPRIMÉ]");
  assert.equal(pill.isNonFunc, false);
});

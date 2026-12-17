// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

/** Crée le bac à sable DOM + VM pour SpillDetector et CodeBlockManager. */
function createDomSandbox() {
  const { document, body, createElement } = createDomEnvironment();
  const copied = [];
  const sandbox = {
    window: { innerWidth: 1200, innerHeight: 800 },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async (t) => { copied.push(t); } } },
    document,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {}
  };
  vm.createContext(sandbox);
  const { SpillDetector } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/parser/spill_detector.ts"), sandbox);
  const { CodeBlockManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/blocks/block_manager.ts"), sandbox);
  const spill = new SpillDetector();
  const mgr = new CodeBlockManager(spill, null);
  return { body, createElement, spill, mgr, copied };
}

test("CodeBlockManager regroupe les blocs d'un tour malgré des data-turn-id individuels et masque la 2e carte", async () => {
  const { body, createElement, mgr, copied } = createDomSandbox();
  const turn = createElement("DIV");
  turn.className = "mZJni";

  const w1 = createElement("DIV");
  w1.setAttribute("data-turn-id", "block-1");
  w1.appendChild(createElement("PRE", "=== FILE: alpha.py ===\nA = 1\n=== END_FILE ==="));

  const w2 = createElement("DIV");
  w2.setAttribute("data-turn-id", "block-2");
  w2.appendChild(createElement("PRE", "=== FILE: beta.py ===\nB = 2\n=== END_FILE ==="));

  turn.append(w1, w2);
  body.appendChild(turn);

  mgr.scan(false);
  assert.equal(mgr.trackedBlocks.length, 2);
  const [item1, item2] = mgr.trackedBlocks;
  assert.equal(item1.placeholderEl.style.display, "flex");
  assert.equal(item2.placeholderEl.style.display, "none");

  await mgr.copyAndPurgeTargets([item1, item2], false);
  assert.equal(copied.length, 1);
  assert.match(copied[0], /alpha\.py[\s\S]*beta\.py/);
});

test("SpillDetector rattache le Markdown avant END_FILE, colore la ligne de groupe en rouge et permet la purge individuelle du dernier bloc", async () => {
  const { body, createElement, spill, mgr, copied } = createDomSandbox();
  const turn = createElement("DIV");
  turn.className = "mZJni";

  const b1 = createElement("DIV");
  b1.appendChild(createElement("PRE", "=== FILE: ok.py ===\nOK = 1\n=== END_FILE ==="));

  const b2 = createElement("DIV");
  const pre2 = createElement("PRE", "=== FILE: doc.md ===\n# Titre");
  const spilledList = createElement("UL", "- item 1");
  const endTag = createElement("P", "=== END_FILE ===");
  b2.append(pre2, spilledList, endTag);

  turn.append(b1, b2);
  body.appendChild(turn);

  const sp = spill.collect(pre2);
  assert.match(sp.afterText, /- item 1/);

  mgr.scan(false);
  const lastItem = mgr.trackedBlocks.at(-1);
  await mgr.copyAndPurge(lastItem);
  assert.match(copied.at(-1), /doc\.md/);
});

test("CodeBlockManager scinde les blocs fusionnés dans un seul <pre> et absorbe les lignes isolées jusqu'à === END_FILE ===", async () => {
  const { body, createElement, mgr, copied } = createDomSandbox();
  const turn = createElement("DIV");
  turn.className = "mZJni";

  const box = createElement("DIV");
  const mergedPre = createElement(
    "PRE",
    "=== FILE: one.py ===\nX = 1\n=== END_FILE ===\n=== FILE: two.py ===\nY = 2"
  );
  const trailingLine = createElement("P", "Z = 3");
  const trailingEnd = createElement("P", "=== END_FILE ===");
  box.append(mergedPre, trailingLine, trailingEnd);
  turn.appendChild(box);
  body.appendChild(turn);

  mgr.scan(false);
  assert.equal(mgr.trackedBlocks.length, 2);
  assert.equal(mgr.trackedBlocks[0].headerName, "one.py");
  assert.equal(mgr.trackedBlocks[1].headerName, "two.py");

  await mgr.copyAndPurge(mgr.trackedBlocks[1]);
  assert.match(copied.at(-1), /Y = 2\nZ = 3\n=== END_FILE ===/);
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("SpillDetector, BlockVerificationHelper et TokenBudgetManager reconnaissent [data-scope-id='turn'] et .aiModeUiCodeBlock__Container", () => {
  const makeNode = (tag, attrs = {}) => ({
    tagName: tag,
    attrs,
    textContent: "",
    parentElement: null,
    children: [],
    matches(sel) {
      return sel.includes('[data-scope-id="turn"]') && this.attrs["data-scope-id"] === "turn";
    },
    closest(sel) {
      if (sel.includes(".aiModeUiCodeBlock__Container") && this.attrs.cls?.includes("aiModeUiCodeBlock__Container")) {
        return this;
      }
      return this.parentElement ? this.parentElement.closest(sel) : null;
    },
    querySelectorAll(sel) {
      if (sel === "pre") return this.children.filter((c) => c.tagName === "PRE");
      return [];
    }
  });

  const turnEl = makeNode("DIV", { "data-scope-id": "turn" });
  turnEl.textContent = "a".repeat(800);
  const blockWrap = makeNode("DIV", { cls: "BpxUDf aiModeUiCodeBlock__Container" });
  const innerBox = makeNode("DIV");
  const preEl = makeNode("PRE");

  blockWrap.parentElement = turnEl;
  innerBox.parentElement = blockWrap;
  preEl.parentElement = innerBox;
  blockWrap.children = [preEl];

  const sandbox = {
    window: {},
    document: { querySelectorAll: (sel) => (sel.includes('[data-scope-id="turn"]') ? [turnEl] : []) }
  };
  vm.createContext(sandbox);

  const { SpillDetector } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/parser/spill_detector.ts"),
    sandbox
  );
  const { BlockVerificationHelper } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/blocks/block_verifier.ts"),
    sandbox
  );
  const { TokenBudgetManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/budget/token_budget.ts"),
    sandbox
  );

  const spill = new SpillDetector();
  assert.equal(spill.findCodeBlockWrapper(preEl), blockWrap);

  const verifier = new BlockVerificationHelper(null, spill);
  assert.equal(verifier.findTurnContainer(preEl), turnEl);

  const budget = new TokenBudgetManager();
  assert.equal(budget.getConversationTurnCount(), 1);
  assert.equal(budget.estimateConversationDomTokens(), 200);
});

test("SpillDetector récupère les titres, listes et citations Markdown débordés jusqu'à === END_FILE ===", () => {
  const makeEl = (tag, children = [], text = "") => {
    const el = {
      nodeType: 1,
      tagName: tag,
      childNodes: [],
      children: [],
      parentElement: null,
      nextSibling: null,
      previousSibling: null,
      classList: { contains: () => false },
      getAttribute: () => null,
      closest: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      get textContent() {
        return this.childNodes.length ? this.childNodes.map((c) => c.textContent).join("") : text;
      }
    };
    children.forEach((c) => {
      c.parentElement = el;
      el.childNodes.push(c);
      if (c.nodeType === 1) el.children.push(c);
    });
    return el;
  };
  const txt = (v) => ({ nodeType: 3, textContent: v });
  const linkSiblings = (nodes) => {
    nodes.forEach((n, i) => {
      n.previousSibling = i > 0 ? nodes.at(i - 1) : null;
      n.nextSibling = i + 1 < nodes.length ? nodes.at(i + 1) : null;
    });
  };

  const sandbox = { window: {}, Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 } };
  vm.createContext(sandbox);

  const { SpillDetector } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/parser/spill_detector.ts"),
    sandbox
  );
  const spill = new SpillDetector();

  const pre = makeEl("PRE", [], "=== FILE: docs/TODO_TEST.md ===\n# Titre 1\n");
  const h2 = makeEl("H2", [txt("Section 2")]);
  const ul = makeEl("UL", [
    makeEl("LI", [txt("[ ] Tâche "), makeEl("CODE", [txt("foo.py")])]),
    makeEl("LI", [txt("[x] Tâche 2")])
  ]);
  const bq = makeEl("BLOCKQUOTE", [txt("Note importante")]);
  const endMarker = makeEl("P", [txt("=== END_FILE ===")]);
  const afterProse = makeEl("P", [txt("Explication hors fichier")]);
  linkSiblings([pre, h2, ul, bq, endMarker, afterProse]);

  const res = spill.collect(pre);
  assert.equal(res.nodes.length, 3);
  assert.ok(res.afterText.includes("## Section 2"));
  assert.ok(res.afterText.includes("- [ ] Tâche `foo.py`"));
  assert.ok(res.afterText.includes("- [x] Tâche 2"));
  assert.ok(res.afterText.includes("> Note importante"));
  assert.equal(res.afterText.includes("Explication hors fichier"), false);

  const ol = makeEl("OL", [
    makeEl("LI", [txt("Premier point")]),
    makeEl("LI", [txt("Second point === END_FILE ===")])
  ]);
  const mdPre = makeEl("PRE", [], "=== FILE: docs/GUIDE.md ===\n# Guide\n");
  const afterMd = makeEl("P", [txt("Veux-tu que je continue ?")]);
  linkSiblings([mdPre, ol, afterMd]);

  const mdRes = spill.collect(mdPre);
  assert.equal(mdRes.nodes.length, 1);
  assert.ok(mdRes.afterText.includes("1. Premier point"));
  assert.ok(mdRes.afterText.includes("2. Second point"));
  assert.equal(mdRes.afterText.includes("END_FILE"), false);
  assert.equal(mdRes.afterText.includes("Veux-tu"), false);

  const deepOuter = makeEl("DIV");
  const lvl1 = makeEl("DIV"), lvl2 = makeEl("DIV"), lvl3 = makeEl("DIV"), lvl4 = makeEl("DIV");
  const deepPre = makeEl("PRE", [], "=== FILE: app.py ===\ndef run():\n");
  const spilledLine = makeEl("P", [txt("    proc = self._run(cmd)")]);

  deepOuter.appendChild = (c) => { c.parentElement = deepOuter; deepOuter.children.push(c); };
  lvl1.appendChild = (c) => { c.parentElement = lvl1; lvl1.children.push(c); };
  lvl2.appendChild = (c) => { c.parentElement = lvl2; lvl2.children.push(c); };
  lvl3.appendChild = (c) => { c.parentElement = lvl3; lvl3.children.push(c); };
  lvl4.appendChild = (c) => { c.parentElement = lvl4; lvl4.children.push(c); };

  deepOuter.appendChild(lvl1);
  lvl1.appendChild(lvl2);
  lvl2.appendChild(lvl3);
  lvl3.appendChild(lvl4);
  lvl4.appendChild(deepPre);
  linkSiblings([deepOuter, spilledLine]);

  assert.equal(spill.findCodeBlockWrapper(deepPre), deepOuter);
  assert.equal(spill.collect(deepPre).afterText, "proc = self._run(cmd)");
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("FileRequestDetectorManager détecte les listes à puces Google AI Mode et affiche les noms (3.36)", () => {
  const makeNode = (tag, text = "") => ({
    tagName: tag.toUpperCase(),
    textContent: text,
    children: [],
    parentNode: null,
    nextSibling: null,
    isConnected: true,
    className: "",
    title: "",
    closest() { return null; },
    contains(other) { return this.children.includes(other); },
    querySelectorAll(sel) {
      if (sel === "code") return this.children.filter((c) => c.tagName === "CODE");
      return [];
    },
    insertBefore(node, ref) {
      node.parentNode = this;
      const idx = this.children.indexOf(ref);
      if (idx >= 0) this.children.splice(idx, 0, node);
      else this.children.push(node);
      return node;
    },
    appendChild(node) { node.parentNode = this; this.children.push(node); return node; },
    addEventListener() {},
    remove() { this.isConnected = false; }
  });

  const outerTurn = makeNode("DIV");
  const leafTurn = makeNode("DIV", "Peux-tu envoyer AnonVault/TODO.md et tools/JOURNAL_REORIENTATIONS_IA.md ?");
  leafTurn.children.push(
    makeNode("CODE", "INSTRUCTIONS_IA.md"),
    makeNode("CODE", "AnonVault/TODO.md"),
    makeNode("CODE", "tools/JOURNAL_REORIENTATIONS_IA.md")
  );
  outerTurn.appendChild(leafTurn);

  const sandbox = {
    window: {},
    document: {
      createElement: makeNode,
      createTextNode: (t) => ({ textContent: t }),
      querySelectorAll(sel) {
        if (sel.includes(".pWvJNd")) return [leafTurn];
        if (sel.includes(".mZJni")) return [outerTurn];
        return [];
      }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "file_request_detector.js"), "utf8"), sandbox);

  const mgr = new sandbox.window.GmcFileRequestDetectorManager({}, (_msg, cb) => {
    cb({
      ok: true,
      found_paths: ["AnonVault/TODO.md", "tools/JOURNAL_REORIENTATIONS_IA.md"],
      related_test_paths: [],
      missing_paths: []
    });
  }, null, () => "AnonVault");

  const pickedTurn = mgr.findLastAssistantTurn();
  assert.equal(pickedTurn, leafTurn);
  const cands = Array.from(mgr.extractCandidatePaths(pickedTurn));
  assert.deepEqual(cands, ["AnonVault/TODO.md", "tools/JOURNAL_REORIENTATIONS_IA.md"]);
  mgr.scanLastTurn(true);
  assert.ok(mgr.barEl);
  assert.match(mgr.barEl.children.at(0).textContent, /TODO\.md, JOURNAL_REORIENTATIONS_IA\.md/);
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/extension_autosuite_cancel.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("CodeBlockManager active auto-Continue uniquement en Cycle ON et annule sur saisie", async () => {
  const { document, body, createElement } = createDomEnvironment();
  const docListeners = {}, scheduled = [], cleared = [], insertedPrompts = [];
  let draftText = "";
  let cycleOn = false;
  document.addEventListener = (ev, fn) => { docListeners[ev] = fn; };

  const composerEl = createElement("DIV");
  composerEl.getBoundingClientRect = () => ({ top: 680, left: 200, width: 600, height: 80 });
  const inputEl = createElement("TEXTAREA");
  composerEl.appendChild(inputEl);
  body.appendChild(composerEl);

  const sandbox = {
    window: { innerWidth: 1200, innerHeight: 800 },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async () => {} } },
    document,
    setTimeout(fn) {
      const id = scheduled.length + 1;
      scheduled.push({ id, fn });
      return id;
    },
    clearTimeout(id) { cleared.push(id); },
    setInterval: () => 1,
    clearInterval() {}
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

  const spill = new SpillDetector();
  const fakeChat = {
    findChatInputElement: () => inputEl,
    findComposerContainer: () => composerEl,
    getInputText: () => draftText,
    insertPrompt(txt, auto) { insertedPrompts.push({ txt, auto }); return true; }
  };

  const mgr = new CodeBlockManager(
    spill, fakeChat, null, null, null, null, () => cycleOn
  );

  const turnNode = createElement("MODEL-RESPONSE");
  const blockEl = createElement("PRE", "x = 1");
  const followP = createElement("P", "Réponds Continue pour recevoir la suite.");
  turnNode.append(blockEl, followP);
  body.appendChild(turnNode);

  assert.equal(mgr.hasSuitePromptAfterBlock({ el: blockEl }), true);
  followP.textContent = "Dis-moi **Continue** pour recevoir la suite.";
  assert.equal(mgr.hasSuitePromptAfterBlock({ el: blockEl }), true);

  assert.equal(mgr.maybeAutoSendSuite({ el: blockEl }), false);
  assert.equal(body.querySelector(".gmc-autosuite-banner"), null);

  cycleOn = true;
  draftText = "Attends, j'ai une question";
  assert.equal(mgr.maybeAutoSendSuite({ el: blockEl }), false);

  draftText = "";
  const autoBlockEl = createElement("PRE", "=== FILE: auto.py ===\ny = 2");
  turnNode.insertBefore(autoBlockEl, followP);
  mgr.scan(false);
  const autoItem = mgr.trackedBlocks.find((b) => b.headerName === "auto.py");
  await mgr.copyAndPurgeTargets([autoItem], true);
  assert.equal(body.querySelector(".gmc-autosuite-banner"), null);
  assert.equal(scheduled.length, 0);

  const spilledItem = mgr.controlsUi.buildTrackedBlockItem(blockEl, "a.py", false, mgr);
  spilledItem.hasSpill = true;
  mgr.trackedBlocks.push(spilledItem);
  await mgr.copyAndPurge(spilledItem);
  assert.ok(body.querySelector(".gmc-autosuite-banner"));

  docListeners.keydown({
    type: "keydown",
    isTrusted: true,
    ctrlKey: false,
    metaKey: false,
    altKey: false
  });
  assert.equal(mgr.suiteHelper.pendingSuiteTimer, null);
  assert.equal(body.querySelector(".gmc-autosuite-banner"), null);
  assert.ok(cleared.includes(1));

  mgr.suiteHelper.autoSentSuiteForTurn = null;
  assert.equal(mgr.maybeAutoSendSuite({ el: blockEl }), true);
  scheduled.at(-1).fn();
  assert.deepEqual(insertedPrompts, [{ txt: "Continue", auto: true }]);
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/extension_logic.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("manifest.json déclare les bundles dist/ et aucun module TS ne contient d'anti-pattern", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(EXTENSION_DIR, "manifest.json"), "utf-8")
  );
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background.service_worker, "dist/background.js");
  assert.deepEqual(manifest.content_scripts.at(0).js, ["dist/content.js"]);

  const bt = String.fromCharCode(96).repeat(3);
  const srcRoot = path.join(EXTENSION_DIR, "src");
  for (const entry of fs.readdirSync(srcRoot, { recursive: true })) {
    const full = path.join(srcRoot, String(entry));
    if (!fs.statSync(full).isFile() || !full.endsWith(".ts")) continue;
    const code = fs.readFileSync(full, "utf-8");
    assert.equal(code.includes(bt), false, "Triple backtick: " + entry);
    assert.equal(/\b(?:scrollIntoView|scrollBy)\b/.test(code), false, "Scroll auto: " + entry);
    assert.equal(code.includes('insertPrompt("Suite"'), false, "Suite seul: " + entry);
  }

  const css = fs.readFileSync(path.join(EXTENSION_DIR, "styles.css"), "utf-8");
  assert.ok(css.includes(".gmc-offline-bar"));
  assert.ok(css.includes(".gmc-floating-row:empty"));
  assert.ok(css.includes(".gmc-code-header-btn"));
});

test("SpillDetector, CodeBlockManager et TokenBudgetManager extraient et purgent proprement", async () => {
  const { document, body, createElement } = createDomEnvironment();
  let statusCalls = 0;

  const turnNode = createElement("DIV", "x".repeat(400));
  turnNode.setAttribute("data-scope-id", "turn");
  body.appendChild(turnNode);

  const sandbox = {
    require,
    __dirname: EXTENSION_DIR,
    window: { scrollX: 0, scrollY: 310, scrollTo() {} },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    document,
    chrome: {
      runtime: {
        id: "test-ext-id",
        lastError: null,
        sendMessage(msg, cb) {
          if (msg?.type === "REFRESH_STATUS" || msg?.type === "PROCESS_CLIPBOARD_DIRECT") {
            statusCalls += 1;
            cb({ ok: true, processedSeq: statusCalls, processedHeaders: statusCalls > 1 ? ["a.py"] : [] });
            return;
          }
          cb({ ok: true });
        }
      },
      storage: { local: { get: (_k, cb) => cb({}) } }
    },
    setTimeout: (fn, ms) => (ms === 220 && statusCalls > 0 ? fn() : 1),
    clearTimeout() {},
    requestAnimationFrame: (fn) => fn()
  };
  vm.createContext(sandbox);

  const { TokenBudgetManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/budget/token_budget.ts"), sandbox);
  const { SpillDetector } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/parser/spill_detector.ts"), sandbox);
  const { CodeBlockManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/blocks/block_manager.ts"), sandbox);

  const budget = new TokenBudgetManager();
  assert.equal(budget.getTotalEstimatedTokens(), 100);

  const spill = new SpillDetector();
  assert.equal(spill.looksLikeSpilledCode("const x = 42;"), true);
  assert.equal(spill.isBoundaryTag("=== END_FILE ==="), true);

  let purgeNotified = 0;
  const blockMgr = new CodeBlockManager(spill, null, () => { purgeNotified += 1; });
  assert.equal(blockMgr.MAX_SAFE_LINES, 75);
  assert.equal(blockMgr.buildFallbackAttachmentName("tools/ChromeAI/content.js | 2/4"), "content.js.part2.txt");

  const fakePre = createElement("PRE", "print(1)");
  const item = { el: fakePre, headerName: "a.py", spilledNodes: [], purgeButtons: [] };
  assert.equal(blockMgr.extractSingleItemCode(item), "=== FILE: a.py ===\nprint(1)");

  await blockMgr.copyAndPurge(item);
  assert.equal(purgeNotified, 1);
});
test("GitPanelManager et ExportMenuManager préservent le scroll et formatent les prompts", async () => {
  const { document, body, createElement } = createDomEnvironment();
  const state = { blurred: false, scrollRestores: 0, sentJournalPrompts: [] };

  const scrollerParent = createElement("DIV");
  scrollerParent.scrollTop = 420;
  scrollerParent.scrollHeight = 1500;
  scrollerParent.clientHeight = 600;

  const preCommit = createElement("PRE", "=== COMMIT_MESSAGE ===\nfeat: test\n");
  scrollerParent.appendChild(preCommit);
  body.appendChild(scrollerParent);

  const sandbox = {
    require,
    __dirname: EXTENSION_DIR,
    window: {
      scrollX: 0,
      scrollY: 310,
      scrollTo(_x, y) { this.scrollY = y; state.scrollRestores += 1; }
    },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    document,
    chrome: {
      runtime: {
        id: "test-ext-id",
        lastError: null,
        sendMessage(_msg, cb) {
          scrollerParent.scrollTop = 999;
          sandbox.window.scrollY = 888;
          cb({ ok: true });
        }
      },
      storage: { local: { get: (_k, cb) => cb({}) } }
    },
    setTimeout: () => 1,
    clearTimeout() {},
    requestAnimationFrame: (fn) => fn()
  };
  vm.createContext(sandbox);

  const { TokenBudgetManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/budget/token_budget.ts"), sandbox);
  const { SpillDetector } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/parser/spill_detector.ts"), sandbox);
  const { GitPanelManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/git/git_panel.ts"), sandbox);
  const { ExportMenuManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/export/export_menu.ts"), sandbox);

  const budget = new TokenBudgetManager();
  const spill = new SpillDetector();
  const fakeChat = {
    insertPrompt(t, a) { state.sentJournalPrompts.push({ t, a }); return true; }
  };

  const gitMgr = new GitPanelManager(spill, fakeChat);
  gitMgr.scanCommitBlocks();

  const commitBtn = scrollerParent.querySelector(".gmc-git-commit-btn");
  commitBtn.blur = () => { state.blurred = true; };
  commitBtn.click();
  await new Promise((r) => setImmediate(r));

  assert.equal(state.blurred, true);
  assert.equal(scrollerParent.scrollTop, 420);
  assert.equal(sandbox.window.scrollY, 310);
  assert.ok(state.scrollRestores >= 1);
  assert.equal(state.sentJournalPrompts.length, 0);

  const pCommit = gitMgr.buildCommitPrompt(["app.py"], "git_changes.diff.txt", "commit");
  assert.ok(pCommit.includes("toute la documentation impactée"));

  const pDiff = gitMgr.buildCommitPrompt(["app.py"], "git_changes.diff.txt", "diff");
  assert.equal(pDiff.includes("toute la documentation impactée"), false);

  const expPrompt = new ExportMenuManager(budget).buildExportPrompt("full", "proj_export.txt", 10, 60000);
  assert.equal(expPrompt.includes("INSTRUCTIONS_IA.md"), false);

  const pushSample = [
    "To https:" + "//example.com",
    " ! [rejected] HEAD -> main (non-fast-forward)",
    "fatal: failed to push"
  ].join("\n");
  assert.equal(gitMgr.extractPushErrorSummary(pushSample), "! [rejected] HEAD -> main (non-fast-forward)");
});

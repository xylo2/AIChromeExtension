// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/extension_logic.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");
const JS_MODULES = [
  "spill_heuristics.js", "spill_detector.js", "prompt_queue_ui.js",
  "file_attacher_shield.js", "file_attacher.js", "chat_injector.js",
  "token_budget_storage.js", "token_budget.js",
  "panel_resize_math.js", "panel_drag_helper.js",
  "prompt_templates.js", "composer_ui.js", "composer_buttons.js",
  "export_prompt_helper.js", "export_menu.js", "export_chunk_sender.js",
  "git_push_ui_helper.js", "git_commit_ui.js",
  "git_commit_runner.js", "git_scan_ui_helper.js",
  "git_panel.js", "event_history_diff_ui.js", "event_history_panel.js",
  "todo_panel.js", "test_panel.js", "test_args_menu.js",
  "test_actions_helper.js", "test_runner_launcher.js", "test_actions.js",
  "build_package_runner.js", "svg_sanitizer.js", "svg_preview.js",
  "suite_banner.js", "suite_prompt_detector.js", "block_verifier.js",
  "block_header_helper.js", "block_controls_render.js",
  "block_controls_ui.js", "turn_compactor.js",
  "turn_group_renderer.js", "turn_grouper.js", "block_ack_ui.js",
  "block_ack_helper.js", "block_purge_helper.js", "block_manager.js",
  "file_request_parser.js", "file_request_bar_ui.js",
  "file_request_detector.js", "floating_bar_ui.js",
  "cycle_quota_helper.js", "cycle_directives.js",
  "cycle_action_runner.js", "cycle_automation.js",
  "content_automation.js", "watcher_start_dialog.js",
  "content_events_bindings.js", "content_events.js",
  "content_runtime_handlers.js", "content_bootstrap.js", "content.js"
];

test("manifest.json déclare les permissions et tous les modules", () => {
  const raw = fs.readFileSync(
    path.join(EXTENSION_DIR, "manifest.json"), "utf-8"
  );
  const manifest = JSON.parse(raw);
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background.service_worker, "background.js");
  assert.deepEqual(manifest.content_scripts.at(0).js, JS_MODULES);
  const bgPath = path.join(EXTENSION_DIR, "break_guard.js");
  assert.equal(fs.existsSync(bgPath), false);
});
test("chaque module respecte les règles d'affichage web", () => {
  const extra = [
    "bg_tab_reinjector.js", "bg_native_flow.js", "bg_native_helper.js",
    "bg_status_helper.js", "bg_routes.js", "bg_lifecycle_helper.js",
    "background.js", "popup_view.js", "popup.js"
  ];
  const bt = String.fromCharCode(96).repeat(3);
  for (const mod of [...JS_MODULES, ...extra]) {
    const code = fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8");
    assert.equal(code.includes(bt), false, "Triple backtick: " + mod);
    const hasScroll = /\b(?:scrollIntoView|scrollBy)\b/.test(code);
    assert.equal(hasScroll, false, "Scroll auto: " + mod);
    const hasSuite = code.includes('insertPrompt("Suite"');
    assert.equal(hasSuite, false, "Suite seul: " + mod);
  }
  const css = fs.readFileSync(path.join(EXTENSION_DIR, "styles.css"), "utf-8");
  assert.ok(css.includes(".gmc-offline-bar"));
  assert.ok(css.includes(".gmc-floating-row:empty"));
  assert.ok(css.includes(".gmc-code-header-btn"));
});
test("SpillDetector, CodeBlockManager, GitPanel et Popup", async () => {
  let blurred = false;
  let scrollRestores = 0;
  let statusCalls = 0;
  const sentJournalPrompts = new Array();
  const scrollerParent = {
    tagName: "DIV", scrollTop: 420, scrollLeft: 0,
    scrollHeight: 1500, clientHeight: 600,
    parentElement: null, children: new Array(),
    insertBefore(n) {
      n.parentElement = this;
      n.parentNode = this;
      this.children.push(n);
    }
  };
  const makeNode = (tag) => ({
    tagName: tag, className: "", textContent: "",
    type: "", checked: false, dataset: {}, attrs: {},
    children: new Array(), listeners: {},
    parentNode: scrollerParent, parentElement: scrollerParent,
    nextSibling: null,
    classList: {
      add(c) {
        this._owner.className = `${this._owner.className} ${c}`.trim();
      },
      remove() {},
      _owner: null
    },
    getAttribute(k) { return this.attrs[k] || null; },
    setAttribute(k, v) { this.attrs[k] = v; },
    querySelector(sel) {
      const cls = sel ? sel.replace(/^\./, "") : "";
      const hit = (c) => cls && c.className && c.className.includes(cls);
      return this.children.find(hit) || null;
    },
    blur() { blurred = true; },
    append(...items) { this.children.push(...items); },
    appendChild(n) {
      this.parentElement = this;
      n.parentNode = this;
      this.children.push(n);
    },
    insertBefore(n) {
      this.parentElement = this;
      n.parentNode = this;
      this.children.push(n);
    },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() {}
  });
  const createWiredNode = (tag) => {
    const n = makeNode(tag);
    n.classList._owner = n;
    return n;
  };
  const preCommit = createWiredNode("PRE");
  preCommit.textContent = "=== COMMIT_MESSAGE ===\nfeat: test\n";
  const sandbox = {
    require, __dirname: EXTENSION_DIR,
    window: {
      scrollX: 0, scrollY: 310,
      scrollTo(_x, y) { this.scrollY = y; scrollRestores += 1; }
    },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    document: {
      getElementById: () => null, addEventListener() {},
      createElement: createWiredNode, body: createWiredNode("BODY"),
      querySelectorAll: (s) => (
        s === "pre" ? [preCommit] : [{ textContent: "x".repeat(400) }]
      )
    },
    chrome: {
      runtime: {
        id: "test-ext-id", lastError: null,
        sendMessage(msg, cb) {
          const isAck = msg?.type === "REFRESH_STATUS"
            || msg?.type === "PROCESS_CLIPBOARD_DIRECT";
          if (isAck) {
            statusCalls += 1;
            const h = statusCalls > 1 ? ["a.py"] : new Array();
            cb({ ok: true, processedSeq: statusCalls, processedHeaders: h });
            return;
          }
          scrollerParent.scrollTop = 999;
          sandbox.window.scrollY = 888;
          cb({ ok: true });
        }
      },
      storage: { local: { get: (_k, cb) => cb({}) } }
    },
    setTimeout: (fn, ms) => (ms === 220 && statusCalls > 0 ? fn() : 1),
    clearTimeout() {}, requestAnimationFrame: (fn) => fn()
  };
  vm.createContext(sandbox);
  for (const mod of [
    "spill_heuristics.js", "spill_detector.js", "file_attacher_shield.js",
    "file_attacher.js", "chat_injector.js", "token_budget_storage.js",
    "token_budget.js", "prompt_templates.js", "export_prompt_helper.js",
    "export_menu.js", "git_push_ui_helper.js", "git_commit_ui.js",
    "git_commit_runner.js", "git_scan_ui_helper.js", "git_panel.js",
    "suite_banner.js", "suite_prompt_detector.js", "block_verifier.js",
    "block_header_helper.js", "block_controls_render.js",
    "block_controls_ui.js", "turn_compactor.js",
    "turn_group_renderer.js", "turn_grouper.js", "block_ack_ui.js",
    "block_ack_helper.js", "block_purge_helper.js", "block_manager.js",
    "cycle_quota_helper.js", "cycle_directives.js",
    "cycle_action_runner.js", "cycle_automation.js",
    "content_events_bindings.js", "content_events.js",
    "popup_view.js", "popup.js"
  ]) {
    vm.runInContext(
      fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox
    );
  }
  const budget = new sandbox.window.GmcTokenBudgetManager();
  assert.equal(budget.getTotalEstimatedTokens(), 100);
  const spill = new sandbox.window.GmcSpillDetector();
  assert.equal(spill.looksLikeSpilledCode("const x = 42;"), true);
  assert.equal(spill.isBoundaryTag("=== END_FILE ==="), true);
  let purgeNotified = 0;
  const blockMgr = new sandbox.window.GmcCodeBlockManager(
    spill, null, () => { purgeNotified += 1; }
  );
  assert.equal(blockMgr.MAX_SAFE_LINES, 75);
  const partName = blockMgr.buildFallbackAttachmentName(
    "tools/ChromeAI/content.js | 2/4"
  );
  assert.equal(partName, "content.js.part2.txt");
  const fakePre = {
    tagName: "PRE", textContent: "print(1)", attrs: {},
    getAttribute(k) { return this.attrs[k] || null; },
    setAttribute(k, v) { this.attrs[k] = v; },
    querySelector: () => null, classList: { add() {} }
  };
  const item = {
    el: fakePre, headerName: "a.py",
    spilledNodes: new Array(), purgeButtons: new Array()
  };
  assert.equal(blockMgr.extractSingleItemCode(item), "=== FILE: a.py ===\nprint(1)");
  await blockMgr.copyAndPurge(item);
  assert.equal(purgeNotified, 1);
  statusCalls = 0;
  const fakeChat = {
    insertPrompt(t, a) { sentJournalPrompts.push({ t, a }); return true; }
  };
  const gitMgr = new sandbox.window.GmcGitPanelManager(spill, fakeChat);
  gitMgr.scanCommitBlocks();
  const commitBtn = scrollerParent.children.at(0).children.at(0);
  await commitBtn.listeners.click({
    preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}
  });
  assert.equal(
    blurred && scrollerParent.scrollTop === 420
      && sandbox.window.scrollY === 310
      && scrollRestores >= 1 && sentJournalPrompts.length === 0,
    true
  );
  const pCommit = gitMgr.buildCommitPrompt(["app.py"], "git_changes.diff.txt", "commit");
  assert.ok(pCommit.includes("toute la documentation impactée"));
  const pDiff = gitMgr.buildCommitPrompt(["app.py"], "git_changes.diff.txt", "diff");
  assert.equal(pDiff.includes("toute la documentation impactée"), false);
  const expPrompt = new sandbox.window.GmcExportMenuManager(budget)
    .buildExportPrompt("full", "proj_export.txt", 10, 60000);
  assert.equal(expPrompt.includes("INSTRUCTIONS_IA.md"), false);
  const pushSample = [
    "To https:" + "//example.com",
    " ! [rejected] HEAD -> main (non-fast-forward)",
    "fatal: failed to push"
  ].join("\n");
  assert.equal(
    gitMgr.extractPushErrorSummary(pushSample),
    "! [rejected] HEAD -> main (non-fast-forward)"
  );
});

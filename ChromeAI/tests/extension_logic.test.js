// Lancer avec : node --test tools/ChromeAI/tests/extension_logic.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");
const JS_MODULES = [
  "spill_heuristics.js", "spill_detector.js", "prompt_queue_ui.js",
  "file_attacher.js", "chat_injector.js", "token_budget_storage.js",
  "token_budget.js", "panel_drag_helper.js", "prompt_templates.js",
  "composer_ui.js", "composer_buttons.js", "export_prompt_helper.js",
  "export_menu.js", "export_chunk_sender.js", "git_commit_ui.js",
  "git_panel.js", "event_history_panel.js", "todo_panel.js",
  "test_panel.js", "test_args_menu.js", "test_actions_helper.js",
  "test_runner_launcher.js", "test_actions.js",
  "build_package_runner.js", "svg_sanitizer.js", "svg_preview.js",
  "suite_banner.js", "suite_prompt_detector.js", "block_verifier.js",
  "block_header_helper.js", "block_controls_ui.js", "turn_compactor.js", "turn_grouper.js",
  "block_ack_helper.js", "block_manager.js",
  "file_request_parser.js", "file_request_detector.js", "floating_bar_ui.js",
  "cycle_quota_helper.js", "cycle_directives.js", "cycle_action_runner.js",
  "cycle_automation.js", "content_automation.js", "watcher_start_dialog.js",
  "content_events.js", "content.js"
];

test("manifest.json déclare les permissions et tous les modules", () => {
  const raw = fs.readFileSync(path.join(EXTENSION_DIR, "manifest.json"), "utf-8");
  const manifest = JSON.parse(raw);
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background.service_worker, "background.js");
  assert.deepEqual(manifest.content_scripts.at(0).js, JS_MODULES);
  assert.equal(fs.existsSync(path.join(EXTENSION_DIR, "break_guard.js")), false);
});

test("chaque module respecte les règles d'affichage web", () => {
  const extra = [
    "bg_native_helper.js", "bg_status_helper.js", "bg_routes.js",
    "background.js", "popup_view.js", "popup.js"
  ];
  for (const mod of [...JS_MODULES, ...extra]) {
    const code = fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8");
    assert.equal(code.includes("\x60\x60\x60"), false, "Triple backtick dans " + mod);
    assert.equal(/\b(?:scrollIntoView|scrollBy)\b/.test(code), false, "Scroll auto dans " + mod);
    assert.equal(code.includes('insertPrompt("Suite"'), false, "Suite seul dans " + mod);
  }
  const stylesCss = fs.readFileSync(path.join(EXTENSION_DIR, "styles.css"), "utf-8");
  assert.ok(stylesCss.includes(".gmc-offline-bar"));
  assert.ok(stylesCss.includes(".gmc-floating-row:empty"));
  assert.ok(stylesCss.includes(".gmc-code-header-btn"));
});
test("SpillDetector, CodeBlockManager, GitPanelManager et Popup fonctionnent", async () => {
  let blurred = false, scrollRestores = 0, statusCalls = 0;
  const sentJournalPrompts = [];
  const scrollerParent = {
    tagName: "DIV", scrollTop: 420, scrollLeft: 0, scrollHeight: 1500, clientHeight: 600,
    parentElement: null, children: [],
    insertBefore(n) { n.parentElement = this; n.parentNode = this; this.children.push(n); }
  };
  const makeNode = (tag) => ({
    tagName: tag, className: "", textContent: "", type: "", checked: false,
    dataset: {}, attrs: {}, children: [], listeners: {},
    parentNode: scrollerParent, parentElement: scrollerParent, nextSibling: null,
    classList: {
      add(c) { this._owner.className = `${this._owner.className} ${c}`.trim(); },
      remove() {},
      _owner: null
    },
    getAttribute(k) { return this.attrs[k] || null; },
    setAttribute(k, v) { this.attrs[k] = v; },
    querySelector(sel) {
      const cls = sel ? sel.replace(/^\./, "") : "";
      return this.children.find((c) => cls && c.className && c.className.includes(cls)) || null;
    },
    blur() { blurred = true; },
    append(...items) { this.children.push(...items); },
    appendChild(n) { this.parentElement = this; n.parentNode = this; this.children.push(n); },
    insertBefore(n) { this.parentElement = this; n.parentNode = this; this.children.push(n); },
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
    require,
    __dirname: EXTENSION_DIR,
    window: { scrollX: 0, scrollY: 310, scrollTo(_x, y) { this.scrollY = y; scrollRestores += 1; } },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    document: {
      getElementById: () => null,
      addEventListener() {},
      createElement: createWiredNode,
      body: createWiredNode("BODY"),
      querySelectorAll: (sel) => (sel === "pre" ? [preCommit] : [{ textContent: "x".repeat(400) }])
    },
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
          scrollerParent.scrollTop = 999;
          sandbox.window.scrollY = 888;
          cb({ ok: true });
        }
      },
      storage: { local: { get: (_k, cb) => cb({}) } }
    },
    setTimeout: (fn, ms) => { if (ms === 220 && statusCalls > 0) fn(); return 1; },
    clearTimeout() {},
    requestAnimationFrame: (fn) => fn()
  };
  vm.createContext(sandbox);
  for (const mod of [
    "spill_heuristics.js", "spill_detector.js", "file_attacher.js", "chat_injector.js",
    "token_budget_storage.js", "token_budget.js", "prompt_templates.js",
    "export_prompt_helper.js", "export_menu.js", "git_commit_ui.js", "git_panel.js",
    "suite_banner.js", "suite_prompt_detector.js", "block_verifier.js", "block_header_helper.js",
    "block_controls_ui.js", "turn_compactor.js", "turn_grouper.js", "block_ack_helper.js",
    "block_manager.js", "cycle_quota_helper.js", "cycle_directives.js", "cycle_action_runner.js",
    "cycle_automation.js", "content_events.js", "popup_view.js", "popup.js"
  ]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const budget = new sandbox.window.GmcTokenBudgetManager();
  assert.equal(budget.getTotalEstimatedTokens(), 100);
  const spill = new sandbox.window.GmcSpillDetector();
  assert.equal(spill.looksLikeSpilledCode("const x = 42;"), true);
  assert.equal(spill.isBoundaryTag("=== END_FILE ==="), true);
  let purgeNotified = 0;
  const blockMgr = new sandbox.window.GmcCodeBlockManager(spill, null, () => { purgeNotified += 1; });
  assert.equal(blockMgr.MAX_SAFE_LINES, 75);
  assert.equal(blockMgr.buildFallbackAttachmentName("tools/ChromeAI/content.js | 2/4"), "content.js.part2.txt");
  const fakePre = {
    tagName: "PRE", textContent: "print(1)", attrs: {},
    getAttribute(k) { return this.attrs[k] || null; },
    setAttribute(k, v) { this.attrs[k] = v; },
    querySelector() { return null; },
    classList: { add() {} }
  };
  const fakeItem = { el: fakePre, headerName: "a.py", spilledNodes: [], purgeButtons: [] };
  assert.equal(blockMgr.extractSingleItemCode(fakeItem), "=== FILE: a.py ===\nprint(1)");
  await blockMgr.copyAndPurge(fakeItem);
  assert.equal(purgeNotified, 1);
  statusCalls = 0;
  const btnStub = () => ({ textContent: "", disabled: false, classList: { toggle() {} }, addEventListener() {} });
  const eventsCtrl = new sandbox.window.GmcContentEventsController({
    els: {
      statusPill: btnStub(), purgeBtn: btnStub(), eventPill: btnStub(), commitMsgBtn: btnStub(),
      gitBtn: btnStub(), exportBtn: btnStub(), testsBtn: btnStub(), testLogBtn: btnStub(),
      yesBtn: btnStub(), nextBtn: btnStub(), excuseBtn: btnStub()
    },
    blockManager: blockMgr, chatInjector: { insertPrompt() {} }, gitManager: { panelEl: null }, exportMenu: null,
    testActions: { panel: { toggle() {} } }, composerUi: { pickExcuse: () => "x" },
    sendBgMessage() {}, setBtnState() {}, triggerProjectExport() {}, updateIndicators() {},
    getWatcherState: () => ({ running: false }), setWatcherState() {},
    isStarting: () => false, setStarting() {}, clearCommitMsgFlag() {}
  });
  eventsCtrl.bindAll();
  const gitMgr = new sandbox.window.GmcGitPanelManager(spill, {
    insertPrompt(txt, auto) { sentJournalPrompts.push({ txt, auto }); return true; }
  });
  gitMgr.scanCommitBlocks();
  const commitBtn = scrollerParent.children.at(0).children.at(0);
  await commitBtn.listeners.click({ preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(blurred, true);
  assert.equal(scrollerParent.scrollTop, 420);
  assert.equal(sandbox.window.scrollY, 310);
  assert.ok(scrollRestores >= 1);
  assert.equal(sentJournalPrompts.length, 0);
  gitMgr.open([{ status: "M", path: "app.py" }]);
  assert.deepEqual(
    Array.from(gitMgr.panelEl.children.at(2).children).map((b) => b.textContent),
    ["Fermer", "📤 Diff seul et fermer", "📝 Diff -> Docs & Commit"]
  );
  gitMgr.close();
  assert.ok(gitMgr.buildCommitPrompt(["app.py"], "git_changes.diff.txt", "commit").includes("toute la documentation impactée"));
  assert.equal(gitMgr.buildCommitPrompt(["app.py"], "git_changes.diff.txt", "diff").includes("toute la documentation impactée"), false);
  const expMenu = new sandbox.window.GmcExportMenuManager(budget);
  assert.equal(expMenu.buildExportPrompt("full", "proj_export.txt", 10, 60000).includes("INSTRUCTIONS_IA.md"), false);
  const pushSample = "To https:" + "//example" + ".com\n ! [rejected] HEAD -> main (non-fast-forward)\nfatal: failed to push";
  assert.equal(gitMgr.extractPushErrorSummary(pushSample), "! [rejected] HEAD -> main (non-fast-forward)");
});

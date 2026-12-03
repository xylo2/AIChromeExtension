// Lancer avec : node --test tools/ChromeAI/tests/extension_logic.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");
const JS_MODULES = [
  "spill_heuristics.js", "spill_detector.js", "file_attacher.js", "chat_injector.js",
  "token_budget.js", "panel_drag_helper.js", "composer_ui.js", "export_menu.js",
  "git_commit_ui.js", "git_panel.js", "event_history_panel.js", "todo_panel.js",
  "test_panel.js", "test_args_menu.js", "test_actions.js", "svg_sanitizer.js",
  "svg_preview.js", "block_verifier.js", "block_controls_ui.js", "block_manager.js",
  "content_events.js", "content.js"
];

test("manifest.json déclare les permissions et tous les modules modulaires dans l'ordre", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, "manifest.json"), "utf-8"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background.service_worker, "background.js");
  assert.deepEqual(manifest.content_scripts.at(0).js, JS_MODULES);
  assert.equal(fs.existsSync(path.join(EXTENSION_DIR, "break_guard.js")), false);
});
test("chaque module est sans triple backtick littéral ni scroll auto", () => {
  for (const mod of [...JS_MODULES, "bg_native_helper.js", "background.js", "popup_view.js", "popup.js"]) {
    const code = fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8");
    assert.equal(code.includes("\x60\x60\x60"), false, "Triple backtick littéral dans " + mod);
    assert.equal(/\b(?:scrollIntoView|scrollBy)\b/.test(code), false, "Scroll auto interdit dans " + mod);
  }
  const popupHtml = fs.readFileSync(path.join(EXTENSION_DIR, "popup.html"), "utf-8");
  assert.ok(popupHtml.includes('href="popup.css"'));
  assert.ok(popupHtml.includes('src="popup_view.js"'));
  const stylesCss = fs.readFileSync(path.join(EXTENSION_DIR, "styles.css"), "utf-8");
  assert.ok(stylesCss.includes("max-width: calc(100vw - 32px)"));
  assert.ok(stylesCss.includes(".gmc-offline-bar"));
  assert.ok(stylesCss.includes(".gmc-floating-row:empty"));
  assert.ok(stylesCss.includes(".gmc-code-header-btn"));
  assert.ok(/\.gmc-global-status-pill\s*\{[^}]*margin-right:\s*auto/s.test(stylesCss));
  assert.ok(/\.gmc-global-event-pill\s*\{[^}]*margin-right:\s*auto/s.test(stylesCss));
  const contentJs = fs.readFileSync(path.join(EXTENSION_DIR, "content.js"), "utf-8");
  assert.equal((contentJs.match(/const setBtnState\s*=/g) || []).length, 1);
  assert.ok(contentJs.includes("GmcContentEventsController"));
  assert.ok(contentJs.includes("GmcEventHistoryPanelManager"));
  assert.ok(contentJs.includes("GmcTodoPanelManager"));
  assert.ok(contentJs.includes("checkPendingFreshExport"));
  assert.ok(contentJs.includes('floatingBar.classList.toggle("gmc-offline-bar", !running)'));
  assert.ok(contentJs.includes('statusPill: makeBtn("gmc-global-status-pill offline", "🔴 Watcher OFF", "", false, serviceRow)'));
  assert.ok(contentJs.includes('els.purgeBtn.style.display = running && unpurgedCount > 0 ? "inline-flex" : "none"'));
  assert.equal(contentJs.includes("copyPurgeAllBtn"), false);
  const eventsJs = fs.readFileSync(path.join(EXTENSION_DIR, "content_events.js"), "utf-8");
  assert.ok(eventsJs.includes('insertPrompt("Oui", true)'));
  assert.ok(eventsJs.includes('insertPrompt("Continue", true)'));
  assert.equal(eventsJs.includes('insertPrompt("Suite"'), false);
  assert.ok(eventsJs.includes("composerUi.pickExcuse()"));
  assert.ok(eventsJs.includes("exportMenu.toggle"));
  const blockMgrJs = fs.readFileSync(path.join(EXTENSION_DIR, "block_manager.js"), "utf-8");
  const verifierJs = fs.readFileSync(path.join(EXTENSION_DIR, "block_verifier.js"), "utf-8");
  const watchPy = fs.readFileSync(path.resolve(EXTENSION_DIR, "..", "watch_clipboard", "watch_clipboard.py"), "utf-8");
  for (const src of [contentJs, eventsJs, blockMgrJs, verifierJs, watchPy]) {
    assert.ok(/serveur IA/i.test(src), "Commentaire explicatif sur les plantages serveur IA manquant");
  }
});
test("SpillDetector, CodeBlockManager, GitPanelManager (sans scroll au commit, 2 boutons) et WatcherPopupController fonctionnent", async () => {
  let blurred = false, scrollRestores = 0;
  const scrollerParent = {
    tagName: "DIV", scrollTop: 420, scrollLeft: 0, scrollHeight: 1500, clientHeight: 600, parentElement: null, children: [],
    insertBefore(n) { n.parentElement = this; n.parentNode = this; this.children.push(n); }
  };
  const makeNode = (tag) => ({
    tagName: tag, className: "", textContent: "", type: "", checked: false, dataset: {}, attrs: {}, children: [], listeners: {},
    parentNode: scrollerParent, parentElement: scrollerParent, nextSibling: null,
    classList: { add() {}, remove() {} },
    getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; },
    querySelector() { return null; }, blur() { blurred = true; },
    append(...items) { this.children.push(...items); }, appendChild(n) { this.parentElement = this; n.parentNode = this; this.children.push(n); },
    insertBefore(n) { this.parentElement = this; n.parentNode = this; this.children.push(n); },
    addEventListener(ev, fn) { this.listeners[ev] = fn; }, remove() {}
  });
  const preCommit = makeNode("PRE");
  preCommit.textContent = "=== COMMIT_MESSAGE ===\nfeat: test\n";
  const sandbox = {
    window: { scrollX: 0, scrollY: 310, scrollTo(_x, y) { this.scrollY = y; scrollRestores += 1; } },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async () => {} } },
    document: { getElementById: () => null, addEventListener() {}, createElement: makeNode, body: makeNode("BODY"), querySelectorAll: (sel) => (sel === "pre" ? [preCommit] : [{ textContent: "x".repeat(400) }]) },
    chrome: { runtime: { id: "test-ext-id", lastError: null, sendMessage(_p, cb) { scrollerParent.scrollTop = 999; sandbox.window.scrollY = 888; cb({ ok: true }); } }, storage: { local: { get: (_k, cb) => cb({}) } } },
    setTimeout: () => 1, clearTimeout() {}, requestAnimationFrame: (fn) => fn()
  };
  vm.createContext(sandbox);
  for (const mod of ["spill_heuristics.js", "spill_detector.js", "file_attacher.js", "chat_injector.js", "token_budget.js", "export_menu.js", "git_commit_ui.js", "git_panel.js", "block_verifier.js", "block_controls_ui.js", "block_manager.js", "content_events.js", "popup_view.js", "popup.js"]) {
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
  const fakePre = { tagName: "PRE", textContent: "print(1)", attrs: {}, getAttribute(k) { return this.attrs[k] || null; }, setAttribute(k, v) { this.attrs[k] = v; }, querySelector() { return null; }, classList: { add() {} } };
  await blockMgr.copyAndPurge({ el: fakePre, headerName: "a.py", spilledNodes: [], purgeButtons: [] });
  assert.equal(purgeNotified, 1);
  const btnStub = () => ({ textContent: "", disabled: false, classList: { toggle() {} }, addEventListener() {} });
  const eventsCtrl = new sandbox.window.GmcContentEventsController({
    els: { statusPill: btnStub(), purgeBtn: btnStub(), eventPill: btnStub(), commitMsgBtn: btnStub(), gitBtn: btnStub(), exportBtn: btnStub(), testsBtn: btnStub(), testLogBtn: btnStub(), yesBtn: btnStub(), nextBtn: btnStub(), excuseBtn: btnStub() },
    blockManager: blockMgr, chatInjector: { insertPrompt() {} }, gitManager: { panelEl: null }, exportMenu: null,
    testActions: { panel: { toggle() {} } }, composerUi: { pickExcuse: () => "x" }, sendBgMessage() {}, setBtnState() {},
    triggerProjectExport() {}, updateIndicators() {}, getWatcherState: () => ({ running: false }), setWatcherState() {},
    isStarting: () => false, setStarting() {}, clearCommitMsgFlag() {}
  });
  eventsCtrl.bindAll();
  const gitMgr = new sandbox.window.GmcGitPanelManager(spill, null);
  gitMgr.scanCommitBlocks();
  const commitBtn = scrollerParent.children.at(0).children.at(0);
  await commitBtn.listeners.click({ preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  assert.equal(blurred, true);
  assert.equal(scrollerParent.scrollTop, 420);
  assert.equal(sandbox.window.scrollY, 310);
  assert.ok(scrollRestores >= 1);

  gitMgr.open([{ status: "M", path: "app.py" }]);
  const actionBtns = gitMgr.panelEl.children.at(2).children;
  assert.deepEqual(Array.from(actionBtns).map((b) => b.textContent), ["Fermer", "📤 Transmettre à l'IA et fermer"]);
  gitMgr.close();
  const commitPrompt = gitMgr.buildCommitPrompt(["app.py"], "git_changes.diff.txt");
  assert.ok(commitPrompt.includes("correction"));
  assert.ok(commitPrompt.includes("=== COMMIT_MESSAGE ==="));
  assert.equal(commitPrompt.includes("75 lignes"), false);
  assert.ok(gitMgr.buildCommitMessageOnlyPrompt().includes("=== COMMIT_MESSAGE ==="));
  assert.equal(gitMgr.buildCommitMessageOnlyPrompt().includes("FILE ==="), false);
  const expMenu = new sandbox.window.GmcExportMenuManager(budget);
  const expPrompt = expMenu.buildExportPrompt("full", "proj_export.txt", 10, 60000);
  assert.equal(expPrompt.includes("INSTRUCTIONS_IA.md"), false);
  assert.equal(expPrompt.includes("75 lignes"), false);
  const rawPushErr = "To https:" + "//example" + ".com\n ! [rejected] HEAD -> main (non-fast-forward)\nfatal: failed to push";
  assert.equal(gitMgr.extractPushErrorSummary(rawPushErr), "! [rejected] HEAD -> main (non-fast-forward)");
});

test("checkPendingFreshExport attend le champ de saisie puis déclenche EXPORT_PROJECT", () => {
  const storageData = { pendingFreshExportAt: Date.now() };
  const sentMsgs = [], timers = [], docListeners = {};
  let chatReady = false;
  const makeEl = () => ({
    tagName: "DIV", className: "", textContent: "", title: "", type: "", dataset: {}, disabled: false, style: {}, children: [], listeners: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {}, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [],
    append(...items) { this.children.push(...items); }, appendChild(n) { this.children.push(n); return n; },
    insertBefore(n) { this.children.push(n); return n; }, addEventListener(ev, fn) { this.listeners[ev] = fn; }, remove() {}
  });
  const hostName = ["www", "google", "com"].join(".");
  const sandbox = {
    window: { location: { hostname: hostName, href: "https://" + hostName + "/search?udm=50" }, addEventListener() {} },
    document: { hidden: false, body: makeEl(), createElement: makeEl, querySelector: () => null, querySelectorAll: () => [], addEventListener(ev, fn) { docListeners[ev] = fn; } },
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout(fn) { timers.push(fn); return timers.length; }, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    chrome: {
      runtime: {
        id: "ext-1", lastError: null,
        onMessage: { addListener() {} },
        sendMessage(msg, cb) {
          sentMsgs.push(msg);
          if (msg.type === "REFRESH_STATUS") cb({ running: true, hasExporter: true });
          else if (msg.type === "EXPORT_PROJECT") cb({ ok: true, filename: "proj_export.txt", content: "OK", file_count: 1, estimated_tokens: 10 });
        }
      },
      storage: {
        onChanged: { addListener() {} },
        local: {
          get(keys, cb) { if (typeof cb === "function") cb({ ...storageData }); },
          remove(k) { delete storageData[k]; }
        }
      }
    }
  };
  vm.createContext(sandbox);
  sandbox.window.GmcSpillDetector = class {};
  sandbox.window.GmcChatInjector = class { findChatInputElement() { return chatReady ? makeEl() : null; } dropFile() {} insertPrompt() {} };
  sandbox.window.GmcGitPanelManager = class { scanCommitBlocks() {} };
  sandbox.window.GmcSvgPreviewManager = class { scanStandaloneBlocks() {} };
  sandbox.window.GmcTestActionsController = class { constructor() { this.panel = { isRunning: false }; } invalidateOnNewFiles() {} renderCoverageIndicator() {} hasPendingFailure() { return false; } getFailedTests() { return []; } };
  sandbox.window.GmcCodeBlockManager = class { getUnpurgedCount() { return 0; } scan() {} };
  sandbox.window.GmcComposerQuickButtonsManager = class { constructor() { this.groupEl = makeNode(); } resolveGuidedAction() { return null; } mount() {} };
  sandbox.window.GmcContentEventsController = class { constructor(ctx) { this.ctx = ctx; } bindAll() {} handleStateUpdate(s) { this.ctx.setWatcherState(s); this.ctx.updateIndicators(); } };
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "content.js"), "utf-8"), sandbox);
  assert.equal(Boolean(storageData.pendingFreshExportAt), true);
  assert.equal(sentMsgs.some((m) => m.type === "EXPORT_PROJECT"), false);
  chatReady = true;
  docListeners.visibilitychange();
  assert.equal(storageData.pendingFreshExportAt, undefined);
  for (const fn of timers) fn();
  assert.equal(sentMsgs.some((m) => m.type === "EXPORT_PROJECT"), true);
});

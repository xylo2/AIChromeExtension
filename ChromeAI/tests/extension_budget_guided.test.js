// Lancer avec : node --test tools/ChromeAI/tests/extension_budget_guided.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("TokenBudgetManager persiste par conversation et migre un export récent", () => {
  const baseSearch = ["https:/", "://google.com", "search"].join("/");
  let storageData = { gmcTokenBudgets: {} };
  let turnNodes = [];
  const mainNode = { textContent: "x".repeat(400) };

  const sandbox = {
    window: { location: { href: baseSearch + "?udm=50&mstk=thread1" } },
    document: { querySelectorAll: () => turnNodes, querySelector: () => mainNode },
    chrome: {
      storage: {
        local: {
          get: (_k, cb) => cb({ ...storageData }),
          set: (obj) => { Object.assign(storageData, obj); },
          remove: (k) => { delete storageData[k]; }
        }
      }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "token_budget.js"), "utf-8"), sandbox);

  const budget = new sandbox.window.GmcTokenBudgetManager();
  const thread1Key = budget.getConversationKey();
  storageData.gmcTokenBudgets[thread1Key] = 12000;
  budget.syncFromStorage();
  assert.equal(budget.sessionTokens, 12000);
  assert.equal(budget.estimateConversationDomTokens(), 100);
  assert.equal(budget.getTotalEstimatedTokens(), 12100);

  budget.recordPayload("y".repeat(400));
  assert.equal(storageData.gmcTokenBudgets[thread1Key], 12100);

  sandbox.window.location.href = baseSearch + "?udm=50";
  budget.syncFromStorage();
  budget.recordPayload("z".repeat(400), 130500);
  assert.equal(storageData.gmcPendingBudget.tokens, 130500);

  sandbox.window.location.href = baseSearch + "?udm=50&mstk=newThread";
  const newThreadKey = budget.getConversationKey();
  budget.syncFromStorage();
  assert.equal(budget.sessionTokens, 130500);
  assert.equal(storageData.gmcTokenBudgets[newThreadKey], 130500);
});
test("ExportMenuManager, TestActionsController et ComposerQuickButtonsManager", async () => {
  let turnCount = 3, confirmCalls = 0, confirmReply = false;
  const prompts = [], timers = [], bgMsgs = [];
  const makeNode = (tag = "DIV") => ({
    tagName: tag, type: "", className: "", textContent: "", title: "",
    disabled: false, checked: false, dataset: {}, style: {},
    scrollTop: 0, scrollHeight: 100, children: [], listeners: {},
    parentElement: null, nextSibling: null, nextElementSibling: null,
    classList: {
      set: new Set(),
      add(...cs) { cs.forEach((c) => this.set.add(c)); },
      remove(...cs) { cs.forEach((c) => this.set.delete(c)); },
      toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); },
      contains(c) { return this.set.has(c); }
    },
    getBoundingClientRect: () => ({ top: 680, width: 640, height: 80 }),
    getAttribute: () => "", closest: () => null,
    querySelector: () => null, querySelectorAll: () => [],
    contains(t) { return t === this || this.children.some((c) => c.contains?.(t)); },
    append(...items) { items.forEach((it) => { it.parentElement = this; this.children.push(it); }); },
    appendChild(n) { n.parentElement = this; this.children.push(n); return n; },
    insertBefore(n, ref) {
      n.parentElement = this; n.nextSibling = ref || null;
      const idx = this.children.indexOf(ref);
      if (idx >= 0) this.children.splice(idx, 0, n); else this.children.push(n);
    },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() { this.parentElement = null; }
  });
  const sandbox = {
    window: { innerHeight: 800, confirm: () => { confirmCalls += 1; return confirmReply; } },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; }, clearTimeout() {},
    document: {
      hidden: false, createElement: makeNode, createTextNode: (t) => ({ textContent: t }),
      body: { appendChild() {} }, querySelector: () => null,
      querySelectorAll: () => new Array(turnCount).fill({})
    },
    chrome: {
      runtime: {
        id: "ext-id",
        sendMessage(msg, cb) {
          if (msg.type === "EXPORT_PREVIEW") {
            cb({ ok: true, modes: { skeleton: { files: 10, tokens: 2000 }, code: { files: 10, tokens: 20000 }, tests: { files: 5, tokens: 10000 }, full: { files: 15, tokens: 65000 } } });
          }
        }
      }
    }
  };
  vm.createContext(sandbox);
  for (const mod of ["spill_heuristics.js", "spill_detector.js", "token_budget.js", "composer_ui.js", "export_menu.js", "test_panel.js", "test_actions.js", "block_controls_ui.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const budget = new sandbox.window.GmcTokenBudgetManager();
  assert.equal(budget.getRecommendedExportMode(), "skeleton");
  assert.equal(budget.shouldConfirmHeavyExport(65000), true);
  assert.equal(budget.formatBadgeState().level, "pass");
  assert.ok(budget.formatBadgeState().label.includes("/ 1M tok"));
  budget.recordPayload("x".repeat(1650000));
  assert.equal(budget.formatBadgeState().level, "warn");
  budget.recordPayload("x".repeat(1200000));
  assert.equal(budget.formatBadgeState().level, "fail");
  budget.reset();

  let selectedMode = null;
  const menu = new sandbox.window.GmcExportMenuManager(budget);
  menu.toggle((m) => { selectedMode = m; }, []);
  menu.menuEl.children.at(1).children.at(3).listeners.click({ stopPropagation() {} });
  assert.equal(confirmCalls, 1);
  assert.equal(selectedMode, null);

  const outerCard = makeNode("DIV"), leftRow = makeNode("DIV"), rightRow = makeNode("DIV");
  const plusBtn = makeNode("BUTTON"); plusBtn.textContent = "+";
  const micBtn = makeNode("BUTTON"); micBtn.getAttribute = (k) => (k === "aria-label" ? "Microphone" : "");
  const sendBtn = makeNode("BUTTON"); sendBtn.getAttribute = (k) => (k === "aria-label" ? "Envoyer" : "");
  const inputEl = makeNode("TEXTAREA");
  leftRow.append(plusBtn); rightRow.append(micBtn, sendBtn);
  outerCard.append(inputEl, leftRow, rightRow);
  outerCard.querySelectorAll = (sel) => (sel.includes("button") ? [plusBtn, micBtn, sendBtn] : []);

  const fakeChat = {
    findChatInputElement: () => inputEl, getInputText: () => "",
    insertPrompt: (t, auto) => { prompts.push({ t, auto }); return true; },
    insertTestResults: (t, auto) => { prompts.push({ t, auto }); return true; }
  };
  const composerUi = new sandbox.window.GmcComposerQuickButtonsManager(fakeChat, makeNode(), makeNode(), budget);
  budget.recordPayload("x".repeat(1650000));
  composerUi.mount();
  assert.equal(outerCard.classList.contains("gmc-composer-budget-orange"), true);
  assert.equal(composerUi.tokenPillEl.parentElement, rightRow);
  assert.equal(composerUi.tokenPillEl.nextSibling, micBtn);
  assert.equal(composerUi.groupEl.parentElement, outerCard);

  const testsBtn = makeNode("BUTTON"), rerunBtn = makeNode("BUTTON");
  let testCtrl = null;
  testCtrl = new sandbox.window.GmcTestActionsController(
    fakeChat, (msg) => { bgMsgs.push(msg); }, () => {},
    { testsBtn, rerunFailedBtn: rerunBtn, coverageBtn: makeNode() },
    () => ({ running: true, hasRunTestsClip: true, lastEvent: "[OK] a.py" }),
    () => { testCtrl?.renderCoverageIndicator(); }, budget
  );
  await testCtrl.finalizeTestRun({ ok: true, passed: false, output: "FAIL: test_draft (t.S)" });
  assert.equal(rerunBtn.style.display, "inline-flex");
  assert.equal(composerUi.resolveGuidedAction({ watcherState: { running: true, hasSyntaxError: true }, canCommitMsg: true }).id, "fix_syntax");
});

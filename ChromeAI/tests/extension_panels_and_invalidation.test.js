// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("En-têtes projet sur les popins, fermeture auto Export/Git (Diff seul vs Commit) et détection « Continue »", () => {
  const bodyChildren = [];
  const sentPrompts = [];
  const makeNode = (tag = "DIV") => ({
    tagName: tag, className: "", textContent: "", title: "", type: "",
    disabled: false, checked: false, dataset: {}, style: {},
    children: [], listeners: {},
    get firstChild() { return this.children.at(0) || null; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); },
    classList: {
      set: new Set(),
      add(...cs) { cs.forEach((c) => this.set.add(c)); },
      remove(...cs) { cs.forEach((c) => this.set.delete(c)); },
      toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); },
      contains(c) { return this.set.has(c); }
    },
    append(...items) { this.children.push(...items); },
    appendChild(n) { this.children.push(n); return n; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() {
      const i = bodyChildren.indexOf(this);
      if (i >= 0) bodyChildren.splice(i, 1);
    }
  });

  const sandbox = {
    window: {},
    require,
    __dirname: EXTENSION_DIR,
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    document: {
      createElement: makeNode,
      createTextNode: (t) => ({ textContent: t }),
      body: { appendChild(n) { bodyChildren.push(n); } }
    },
    chrome: {
      runtime: {
        id: "ext-1",
        sendMessage(msg, cb) {
          if (msg.type === "GIT_DIFF_SELECTED") {
            cb({ ok: true, filename: "git_changes.diff.txt", content: "diff --git a/x b/x" });
          } else if (msg.type === "EXPORT_PREVIEW") {
            cb({ ok: true, modes: {} });
          }
        }
      },
      storage: { local: { set() {} } }
    },
    setTimeout: () => 1, clearTimeout() {}
  };
  vm.createContext(sandbox);
  for (const mod of [
    "spill_heuristics.js", "spill_detector.js", "panel_drag_helper.js",
    "prompt_templates.js", "export_menu.js", "git_scan_ui_helper.js",
    "git_panel.js", "todo_panel.js", "event_history_panel.js",
    "test_args_menu.js", "suite_banner.js", "suite_prompt_detector.js",
    "block_verifier.js"
  ]) {
    vm.runInContext(
      fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox
    );
  }
  const fakeChat = {
    dropFile() {},
    insertPrompt(txt) { sentPrompts.push(txt); return true; }
  };
  const expMenu = new sandbox.window.GmcExportMenuManager();
  let chosenMode = "";
  expMenu.toggle((m) => { chosenMode = m; }, [], "AudioTranscriber");
  assert.ok(expMenu.menuEl.children.at(0).textContent.includes("[AudioTranscriber]"));
  expMenu.menuEl.children.at(1).children.at(0).listeners.click({ stopPropagation() {} });
  assert.equal(chosenMode, "skeleton");
  assert.equal(expMenu.menuEl, null);

  const gitMgr = new sandbox.window.GmcGitPanelManager(
    new sandbox.window.GmcSpillDetector(), fakeChat
  );
  gitMgr.open([{ status: "M", path: "app.py" }], "ContactsNormalizer");
  assert.ok(gitMgr.panelEl.children.at(0).textContent.includes("[ContactsNormalizer]"));
  const diffOnlyBtn = gitMgr.panelEl.children.at(2).children.at(1);
  const commitBtn = gitMgr.panelEl.children.at(2).children.at(2);
  assert.equal(diffOnlyBtn.textContent, "📤 Diff seul et fermer");
  assert.equal(commitBtn.textContent, "📝 Diff -> Docs & Commit");
  diffOnlyBtn.listeners.click({ preventDefault() {}, stopPropagation() {} });
  assert.equal(gitMgr.panelEl, null);
  assert.ok(sentPrompts.at(-1).includes("ne génère pas de message de commit"));
  gitMgr.open([{ status: "M", path: "app.py" }], "ContactsNormalizer");
  gitMgr.panelEl.children.at(2).children.at(2).listeners.click({
    preventDefault() {}, stopPropagation() {}
  });
  assert.equal(gitMgr.panelEl, null);
  assert.ok(sentPrompts.at(-1).includes("toute la documentation impactée"));

  const todoMgr = new sandbox.window.GmcTodoPanelManager(fakeChat);
  todoMgr.open("TODO.md", "- [ ] A", "DocumentExtractor");
  assert.ok(todoMgr.panelEl.children.at(0).textContent.includes("[DocumentExtractor]"));
  todoMgr.close();

  const histMgr = new sandbox.window.GmcEventHistoryPanelManager(fakeChat, () => {});
  histMgr.toggle(() => ({ activeProject: "TextAnonymizer", recentEvents: ["[OK] a.py"] }));
  assert.ok(histMgr.headerEl.textContent.includes("[TextAnonymizer]"));
  histMgr.close();

  const argsMgr = new sandbox.window.GmcTestArgsMenuManager();
  argsMgr.open("run_tests_clip.py", [], {}, () => {}, "tools");
  assert.ok(argsMgr.menuEl.children.at(0).textContent.includes("[tools]"));
  argsMgr.close();

  const verifier = new sandbox.window.GmcBlockVerificationHelper(
    fakeChat, new sandbox.window.GmcSpillDetector()
  );
  const turnNode = {
    querySelectorAll: () => [{ textContent: "Dites « Continue » pour recevoir la suite." }]
  };
  const blockEl = { tagName: "PRE", closest: () => turnNode };
  assert.equal(verifier.hasSuitePromptAfterBlock({ el: blockEl }), true);
});
test("Bouton 'git status et fermer' au vert, fermeture sur envoi échec, arrêt neutre et préservation des KO sur copie", async () => {
  let watcherState = {
    running: true, hasRunTestsClip: true,
    activeProject: "tools", lastEvent: "[OK] app.py"
  };
  let resetBtnCalls = 0;
  let gitOpenedCalls = 0;

  const makeNode = (tag = "DIV") => ({
    tagName: tag, className: "", textContent: "", title: "", type: "",
    disabled: false, style: {}, scrollTop: 0, scrollHeight: 100,
    children: [], listeners: {},
    classList: {
      set: new Set(),
      add(...cs) { cs.forEach((c) => this.set.add(c)); },
      remove(...cs) { cs.forEach((c) => this.set.delete(c)); },
      toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); },
      contains(c) { return this.set.has(c); }
    },
    append(...items) { this.children.push(...items); },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() { this.removed = true; }
  });
  const sandbox = {
    window: {},
    navigator: { clipboard: { writeText: async () => {} } },
    document: { createElement: makeNode, body: { appendChild() {} } },
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {}
  };
  vm.createContext(sandbox);
  for (const mod of [
    "panel_drag_helper.js", "test_panel.js", "test_args_menu.js",
    "test_actions_helper.js", "test_runner_launcher.js", "test_actions.js"
  ]) {
    vm.runInContext(
      fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox
    );
  }

  const testsBtn = makeNode("BUTTON");
  const rerunFailedBtn = makeNode("BUTTON");
  testsBtn.state = null;
  const ctrl = new sandbox.window.GmcTestActionsController(
    { insertTestResults: () => true },
    () => {},
    (btn, st, lbl) => {
      btn.state = st;
      if (lbl) btn.textContent = lbl;
      if (lbl === "🧪 Lancer les tests") resetBtnCalls += 1;
    },
    { testsBtn, rerunFailedBtn, coverageBtn: makeNode("BUTTON") },
    () => watcherState,
    () => { ctrl.renderCoverageIndicator(); },
    null,
    () => { gitOpenedCalls += 1; }
  );

  ctrl.panel.open("⏳ Tests...", "", true, "Suite complète", "tools");
  await ctrl.finalizeTestRun({ ok: true, passed: true, output: "OK (10 tests)" });
  assert.equal(ctrl.panel.panelEl.classList.contains("gmc-panel-pass"), true);
  assert.equal(ctrl.panel.sendBtnEl.textContent, "🔀 git status et fermer");
  ctrl.panel.sendBtnEl.listeners.click();
  assert.equal(gitOpenedCalls, 1);
  assert.equal(ctrl.panel.panelEl, null);

  ctrl.panel.open("⏳ Tests...", "", true, "Suite complète", "tools");
  await ctrl.finalizeTestRun({ ok: true, passed: false, output: "FAIL: test_demo" });
  assert.equal(ctrl.panel.panelEl, null);
  assert.deepEqual(Array.from(ctrl.getFailedTests()), ["test_demo"]);
  assert.equal(rerunFailedBtn.style.display, "inline-flex");

  watcherState = { ...watcherState, lastEvent: "[OK] new_code.py" };
  ctrl.invalidateOnNewFiles();
  assert.equal(testsBtn.textContent, "🧪 Lancer les tests");
  assert.ok(resetBtnCalls >= 1);
  assert.deepEqual(Array.from(ctrl.getFailedTests()), ["test_demo"]);
  assert.equal(rerunFailedBtn.style.display, "inline-flex");

  ctrl.panel.open("⏳ Tests...", "", true, "Suite complète", "tools");
  await ctrl.finalizeTestRun({ ok: false, stopped: true });
  assert.equal(ctrl.panel.panelEl.classList.contains("gmc-panel-fail"), false);
  assert.equal(ctrl.panel.sendBtnEl.textContent, "→ Envoyer à l'IA");
  assert.equal(testsBtn.state, null);
  assert.equal(testsBtn.textContent, "🧪 Lancer les tests");
});

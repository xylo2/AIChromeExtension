// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("En-têtes projet sur les popins, fermeture auto Export/Git et détection « Continue »", () => {
  const { document, createElement } = createDomEnvironment();
  const sentPrompts = [];

  const sandbox = {
    window: {},
    require,
    __dirname: EXTENSION_DIR,
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    document,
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
    setTimeout: () => 1,
    clearTimeout() {}
  };
  vm.createContext(sandbox);

  const { SpillDetector } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/parser/spill_detector.ts"), sandbox);
  const { ExportMenuManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/export/export_menu.ts"), sandbox);
  const { GitPanelManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/git/git_panel.ts"), sandbox);
  const { TodoPanelManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/panels/todo_panel.ts"), sandbox);
  const { EventHistoryPanelManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/panels/event_history_panel.ts"), sandbox);
  const { TestArgsMenuManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/tests/test_args_menu.ts"), sandbox);
  const { BlockVerificationHelper } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/blocks/block_verifier.ts"), sandbox);

  const fakeChat = {
    dropFile() {},
    insertPrompt(txt) { sentPrompts.push(txt); return true; }
  };

  const expMenu = new ExportMenuManager();
  let chosenMode = "";
  expMenu.toggle((m) => { chosenMode = m; }, [], "AudioTranscriber");
  assert.ok(expMenu.menuEl.querySelector(".gmc-git-panel-header").textContent.includes("[AudioTranscriber]"));
  expMenu.menuEl.querySelector(".gmc-export-mode-btn").click();
  assert.equal(chosenMode, "skeleton");
  assert.equal(expMenu.menuEl, null);

  const gitMgr = new GitPanelManager(new SpillDetector(), fakeChat);
  gitMgr.open([{ status: "M", path: "app.py" }], "ContactsNormalizer");
  assert.ok(gitMgr.panelEl.querySelector(".gmc-git-panel-header").textContent.includes("[ContactsNormalizer]"));

  const diffOnlyBtn = gitMgr.panelEl.querySelector(".gmc-git-btn-verify");
  const commitBtn = gitMgr.panelEl.querySelector(".gmc-git-btn-validate");
  assert.equal(diffOnlyBtn.textContent, "📤 Diff seul et fermer");
  assert.equal(commitBtn.textContent, "📝 Diff -> Docs & Commit");

  diffOnlyBtn.click();
  assert.equal(gitMgr.panelEl, null);
  assert.ok(sentPrompts.at(-1).includes("ne génère pas de message de commit"));

  gitMgr.open([{ status: "M", path: "app.py" }], "ContactsNormalizer");
  gitMgr.panelEl.querySelector(".gmc-git-btn-validate").click();
  assert.equal(gitMgr.panelEl, null);
  assert.ok(sentPrompts.at(-1).includes("toute la documentation impactée"));

  const todoMgr = new TodoPanelManager(fakeChat);
  todoMgr.open("TODO.md", "- [ ] A", "DocumentExtractor");
  assert.ok(todoMgr.panelEl.querySelector(".gmc-git-panel-header").textContent.includes("[DocumentExtractor]"));
  todoMgr.close();

  const histMgr = new EventHistoryPanelManager(fakeChat, () => {});
  histMgr.toggle(() => ({ activeProject: "TextAnonymizer", recentEvents: ["[OK] a.py"] }));
  assert.ok(histMgr.headerEl.textContent.includes("[TextAnonymizer]"));
  histMgr.close();

  const argsMgr = new TestArgsMenuManager();
  argsMgr.open("run_tests_clip.py", [], {}, () => {}, "tools");
  assert.ok(argsMgr.menuEl.querySelector(".gmc-git-panel-header").textContent.includes("[tools]"));
  argsMgr.close();

  const verifier = new BlockVerificationHelper(fakeChat, new SpillDetector());
  const turnNode = createElement("MODEL-RESPONSE");
  const blockEl = createElement("PRE");
  const followP = createElement("P", "Dites « Continue » pour recevoir la suite.");
  turnNode.append(blockEl, followP);
  assert.equal(verifier.hasSuitePromptAfterBlock({ el: blockEl }), true);
});
test("Bouton 'git status et fermer' au vert, fermeture sur envoi échec, arrêt neutre et préservation des KO sur copie", async () => {
  const { document, createElement } = createDomEnvironment();
  let watcherState = {
    running: true,
    hasRunTestsClip: true,
    activeProject: "tools",
    lastEvent: "[OK] app.py"
  };
  let resetBtnCalls = 0;
  let gitOpenedCalls = 0;

  const sandbox = {
    window: {},
    navigator: { clipboard: { writeText: async () => {} } },
    document,
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {}
  };
  vm.createContext(sandbox);

  const { TestActionsController } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/tests/test_actions.ts"),
    sandbox
  );

  const testsBtn = createElement("BUTTON");
  const rerunFailedBtn = createElement("BUTTON");
  testsBtn.state = null;

  const ctrl = new TestActionsController(
    { insertTestResults: () => true },
    () => {},
    (btn, st, lbl) => {
      btn.state = st;
      if (lbl) btn.textContent = lbl;
      if (lbl === "🧪 Lancer les tests") resetBtnCalls += 1;
    },
    { testsBtn, rerunFailedBtn, coverageBtn: createElement("BUTTON") },
    () => watcherState,
    () => { ctrl.renderCoverageIndicator(); },
    null,
    () => { gitOpenedCalls += 1; }
  );

  ctrl.panel.open("⏳ Tests...", "", true, "Suite complète", "tools");
  await ctrl.finalizeTestRun({ ok: true, passed: true, output: "OK (10 tests)" });
  assert.equal(ctrl.panel.panelEl.classList.contains("gmc-panel-pass"), true);
  assert.equal(ctrl.panel.sendBtnEl.textContent, "🔀 git status et fermer");
  ctrl.panel.sendBtnEl.click();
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

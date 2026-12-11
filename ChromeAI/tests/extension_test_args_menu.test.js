// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("TestActionsController gère les options CLI, verrouille --no-clipboard, failed-tests en cases cochables et les états du bouton tests", () => {
  const bgMsgs = [];
  let storageData = { gmcTestRunnerArgValues: { "custom.py": { no_clipboard: false, verbose: true, tag: "smoke" } } };
  let argSpecsReply = [
    { name: "no_clipboard", flag: "--no-clipboard", flags: ["--no-clipboard"], kind: "bool", default: false, help: "Sans presse-papiers" },
    { name: "report_file", flag: "--report-file", flags: ["--report-file"], kind: "value", default: "<auto>", help: "Rapport" },
    { name: "failed_tests", flag: "--failed-tests", flags: ["--failed-tests"], kind: "value", default: "", help: "Tests KO" },
    { name: "verbose", flag: "--verbose", flags: ["-v", "--verbose"], kind: "bool", default: false, help: "Verbeux" },
    { name: "tag", flag: "--tag", flags: ["--tag"], kind: "value", default: "", help: "Tag" }
  ];
  const bodyChildren = [];
  const makeNode = (tag = "DIV") => ({
    tagName: tag, type: "", className: "", textContent: "", title: "", placeholder: "",
    value: "", checked: false, disabled: false, style: {}, scrollTop: 0, scrollHeight: 100,
    children: [], listeners: {},
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); } },
    append(...items) { this.children.push(...items); },
    appendChild(n) { this.children.push(n); return n; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() { const i = bodyChildren.indexOf(this); if (i >= 0) bodyChildren.splice(i, 1); }
  });
  const sandbox = {
    window: { innerHeight: 900 },
    document: { createElement: makeNode, body: { appendChild(n) { bodyChildren.push(n); } } },
    chrome: { storage: { local: { get: (_k, cb) => cb({ ...storageData }), set: (o) => Object.assign(storageData, o) } } },
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["test_panel.js", "test_args_menu.js", "test_actions_helper.js", "test_runner_launcher.js", "test_actions.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const testsBtn = makeNode("BUTTON");
  const rerunFailedBtn = makeNode("BUTTON");
  const ctrl = new sandbox.window.GmcTestActionsController(
    { insertTestResults: () => true },
    (msg, cb) => {
      bgMsgs.push(msg);
      if (msg.type === "GET_TEST_RUNNER_ARGS") cb({ ok: true, script: "custom.py", args: argSpecsReply });
    },
    (btn, _st, lbl) => { if (lbl) btn.textContent = lbl; },
    { testsBtn, rerunFailedBtn, coverageBtn: makeNode("BUTTON") },
    () => ({ running: true, hasRunTestsClip: true }),
    () => {}
  );
  testsBtn.listeners.click({ isTrusted: true });
  const openedMenu = ctrl.argsMenu.menuEl;
  assert.notEqual(openedMenu, null);
  testsBtn.listeners.click({ isTrusted: true });
  assert.equal(ctrl.argsMenu.menuEl, openedMenu);
  assert.equal(bgMsgs.filter((m) => m.type === "GET_TEST_RUNNER_ARGS").length, 1);
  const noClipCtrl = ctrl.argsMenu.controls.at(0);
  assert.equal(noClipCtrl.inputEl.checked, true);
  assert.equal(noClipCtrl.inputEl.disabled, true);
  const noClipRow = ctrl.argsMenu.menuEl.children.at(1).children.at(0);
  assert.ok(noClipRow.children.at(2).textContent.includes("obligatoire navigateur"));
  assert.equal(ctrl.argsMenu.controls.at(1).inputEl.value, "<auto>");
  assert.equal(ctrl.argsMenu.controls.at(3).inputEl.checked, true);
  assert.ok(ctrl.argsMenu.menuEl.style.maxHeight.endsWith("px"));
  const startBtn = ctrl.argsMenu.menuEl.children.at(2).children.at(1);
  assert.equal(startBtn.textContent, "▶️ Lancer les tests et fermer");
  startBtn.listeners.click({ stopPropagation() {} });
  assert.equal(ctrl.argsMenu.menuEl, null);
  assert.equal(storageData.gmcTestRunnerArgValues["custom.py"].no_clipboard, undefined);
  const startMsg = bgMsgs.find((m) => m.type === "START_PROJECT_TESTS");
  assert.deepEqual(Array.from(startMsg.extraArgs), ["--no-clipboard", "--verbose", "--tag", "smoke"]);
  ctrl.panel.close();
  assert.equal(ctrl.panel.panelEl, null);
  testsBtn.listeners.click({ isTrusted: true });
  assert.notEqual(ctrl.panel.panelEl, null);
  ctrl.panel.close();
  ctrl.panel.isRunning = false;
  testsBtn.disabled = false;
  const fullId1 = "test_contact_sms (tests.test_ui_mixins.TestUiMixins.test_contact_sms)";
  const fullId2 = "test_beta (tests.test_beta.TestBeta.test_beta)";
  ctrl.lastFailedTests = [fullId1, fullId2];
  rerunFailedBtn.listeners.click({ isTrusted: true });
  const failedCtrl = Array.from(ctrl.argsMenu.controls).find((c) => c.spec.name === "failed_tests");
  assert.equal(failedCtrl.failedCheckboxes.length, 2);
  assert.equal(failedCtrl.failedCheckboxes.at(0).checked, true);
  assert.equal(failedCtrl.failedCheckboxes.at(0).value, fullId1);
  assert.equal(failedCtrl.inputEl.value, "");
  assert.equal(ctrl.argsMenu.formatTestDisplayName(fullId1), "test_contact_sms (TestUiMixins.test_contact_sms)");
  failedCtrl.failedCheckboxes.at(1).checked = false;
  failedCtrl.inputEl.value = "test_custom_extra";
  const startFailedBtn = ctrl.argsMenu.menuEl.children.at(2).children.at(1);
  startFailedBtn.listeners.click({ stopPropagation() {} });
  assert.equal(ctrl.argsMenu.menuEl, null);
  const rerunMsg = bgMsgs.filter((m) => m.type === "START_PROJECT_TESTS").at(-1);
  assert.deepEqual(Array.from(rerunMsg.extraArgs), ["--no-clipboard", "--failed-tests", JSON.stringify([fullId1, "test_custom_extra"]), "--verbose", "--tag", "smoke"]);

  ctrl.panel.close();
  ctrl.panel.isRunning = false;
  testsBtn.disabled = false;
  argSpecsReply = [];
  const startsBeforeEmpty = bgMsgs.filter((m) => m.type === "START_PROJECT_TESTS").length;
  testsBtn.listeners.click({ isTrusted: true });
  assert.notEqual(ctrl.argsMenu.menuEl, null);
  ctrl.argsMenu.menuEl.children.at(2).children.at(1).listeners.click({ stopPropagation() {} });
  assert.equal(ctrl.argsMenu.menuEl, null);
  assert.equal(bgMsgs.filter((m) => m.type === "START_PROJECT_TESTS").length, startsBeforeEmpty + 1);
});
test("TestActionsController bloque tout lancement de tests tant qu'un fichier est en [ATTENTE]", () => {
  const makeNode = () => ({
    tagName: "BUTTON", type: "", className: "", textContent: "", title: "", value: "",
    checked: false, disabled: false, style: {}, children: [], listeners: {},
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); } },
    append(...items) { this.children.push(...items); },
    appendChild(n) { this.children.push(n); return n; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() {}
  });
  const sandbox = {
    window: { innerHeight: 900 },
    document: { createElement: makeNode, body: { appendChild() {} } },
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["test_panel.js", "test_args_menu.js", "test_actions_helper.js", "test_runner_launcher.js", "test_actions.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const testsBtn = makeNode();
  const rerunFailedBtn = makeNode();
  const bgMsgs = [];
  let watcherSt = {
    running: true,
    hasRunTestsClip: true,
    lastEvent: "[OK] tools/README.md",
    recentEvents: ["[ATTENTE] tools/ChromeAI/test_actions.js (2/6, manque [1, 3, 4, 5, 6])", "[OK] tools/README.md"]
  };
  const ctrl = new sandbox.window.GmcTestActionsController(
    { insertTestResults: () => true },
    (msg, cb) => { bgMsgs.push(msg); cb?.({ ok: true, args: [] }); },
    (btn, _st, lbl) => { if (lbl) btn.textContent = lbl; },
    { testsBtn, rerunFailedBtn, coverageBtn: makeNode() },
    () => watcherSt,
    () => {}
  );
  ctrl.renderCoverageIndicator();
  assert.equal(testsBtn.disabled, true);
  assert.match(testsBtn.title, /test_actions\.js/);
  ctrl.startTestExecution(false, true, []);
  assert.equal(bgMsgs.length, 0);

  watcherSt = {
    running: true,
    hasRunTestsClip: true,
    lastEvent: "[COMPLET] tools/ChromeAI/test_actions.js",
    recentEvents: ["[COMPLET] tools/ChromeAI/test_actions.js"]
  };
  ctrl.renderCoverageIndicator();
  assert.equal(testsBtn.disabled, false);
  ctrl.startTestExecution(false, true, []);
  assert.equal(bgMsgs.filter((m) => m.type === "START_PROJECT_TESTS").length, 1);

  assert.deepEqual(
    Array.from(ctrl.extractFailedTestNames("FAIL: test_alpha (mod.TestA) -> Commentaire ignoré\n✖ test_beta (2.1ms)")),
    ["test_alpha (mod.TestA)", "test_beta"]
  );
  assert.deepEqual(
    Array.from(sandbox.window.GmcTestActionsHelper.stripCoverageArgs(["--no-clipboard", "--coverage-file", "cov.txt", "--coverage-file=x.txt", "-v"])),
    ["--no-clipboard", "-v"]
  );
  const covBtn = makeNode("BUTTON");
  const covCtrl = new sandbox.window.GmcTestActionsController(
    { insertTestResults: () => true },
    (msg, cb) => { bgMsgs.push(msg); if (msg.type === "START_PROJECT_TESTS") cb({ ok: true }); },
    (btn, _st, lbl) => { if (lbl) btn.textContent = lbl; },
    { testsBtn: makeNode("BUTTON"), rerunFailedBtn: makeNode("BUTTON"), coverageBtn: covBtn },
    () => watcherSt,
    () => {}
  );
  covCtrl.finalizeTestRun({ ok: true, passed: false, output: "COUVERTURE GLOBALE : 61.2%\nÉCHEC COUVERTURE < 85%" });
  assert.equal(covCtrl.isCoverageOnlyFailure, true);
  assert.equal(covCtrl.lastFailedTests.length, 0);
  covCtrl.renderCoverageIndicator();
  assert.equal(covBtn.style.display, "inline-flex");
  assert.ok(covBtn.textContent.includes("Couverture insuffisante"));
  covCtrl.runSingleFileTest("watch_clipboard/tests/test_syntax_checker.py");
  const singleMsg = bgMsgs.filter((m) => m.type === "START_PROJECT_TESTS").at(-1);
  assert.deepEqual(Array.from(singleMsg.failedTests), ["test_syntax_checker.py"]);
});

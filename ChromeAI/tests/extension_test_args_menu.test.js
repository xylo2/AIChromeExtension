// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("TestActionsController pré-remplit les options par défaut et --failed-tests sur relance KO", () => {
  const bgMsgs = [];
  let storageData = { gmcTestRunnerArgValues: { "custom.py": { verbose: true, tag: "smoke" } } };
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
  for (const mod of ["test_panel.js", "test_args_menu.js", "test_actions.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const testsBtn = makeNode("BUTTON");
  const rerunFailedBtn = makeNode("BUTTON");
  const ctrl = new sandbox.window.GmcTestActionsController(
    { insertTestResults: () => true },
    (msg, cb) => {
      bgMsgs.push(msg);
      if (msg.type === "GET_TEST_RUNNER_ARGS") {
        cb({
          ok: true,
          script: "custom.py",
          args: [
            { name: "no_clipboard", flag: "--no-clipboard", flags: ["--no-clipboard"], kind: "bool", default: true, help: "Sans presse-papiers" },
            { name: "report_file", flag: "--report-file", flags: ["--report-file"], kind: "value", default: "<auto>", help: "Rapport" },
            { name: "failed_tests", flag: "--failed-tests", flags: ["--failed-tests"], kind: "value", default: "", help: "Tests KO" },
            { name: "verbose", flag: "--verbose", flags: ["-v", "--verbose"], kind: "bool", default: false, help: "Verbeux" },
            { name: "tag", flag: "--tag", flags: ["--tag"], kind: "value", default: "", help: "Tag" }
          ]
        });
      }
    },
    (btn, _st, lbl) => { if (lbl) btn.textContent = lbl; },
    { testsBtn, rerunFailedBtn, coverageBtn: makeNode("BUTTON") },
    () => ({ running: true, hasRunTestsClip: true }),
    () => {}
  );
  testsBtn.listeners.click({ isTrusted: true });
  assert.equal(ctrl.argsMenu.controls.at(0).inputEl.checked, true);
  assert.equal(ctrl.argsMenu.controls.at(1).inputEl.value, "<auto>");
  assert.equal(ctrl.argsMenu.controls.at(3).inputEl.checked, true);
  assert.ok(ctrl.argsMenu.menuEl.style.maxHeight.endsWith("px"));
  const startBtn = ctrl.argsMenu.menuEl.children.at(2).children.at(1);
  assert.equal(startBtn.textContent, "▶️ Lancer les tests et fermer");
  startBtn.listeners.click({ stopPropagation() {} });
  assert.equal(ctrl.argsMenu.menuEl, null);
  const startMsg = bgMsgs.find((m) => m.type === "START_PROJECT_TESTS");
  assert.deepEqual(Array.from(startMsg.extraArgs), ["--no-clipboard", "--verbose", "--tag", "smoke"]);

  ctrl.panel.isRunning = false;
  testsBtn.disabled = false;
  ctrl.lastFailedTests = ["test_alpha", "test_beta"];
  rerunFailedBtn.listeners.click({ isTrusted: true });
  const failedCtrl = Array.from(ctrl.argsMenu.controls).find((c) => c.spec.name === "failed_tests");
  assert.equal(failedCtrl.inputEl.value, '["test_alpha","test_beta"]');
  const startFailedBtn = ctrl.argsMenu.menuEl.children.at(2).children.at(1);
  startFailedBtn.listeners.click({ stopPropagation() {} });
  assert.equal(ctrl.argsMenu.menuEl, null);
  const rerunMsg = bgMsgs.filter((m) => m.type === "START_PROJECT_TESTS").at(-1);
  assert.deepEqual(Array.from(rerunMsg.extraArgs), ["--no-clipboard", "--failed-tests", '["test_alpha","test_beta"]', "--verbose", "--tag", "smoke"]);
});

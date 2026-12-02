// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("TestActionsController ouvre le menu d'options CLI et transmet les cases cochées au démarrage", () => {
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
    window: {},
    document: { createElement: makeNode, body: { appendChild(n) { bodyChildren.push(n); } } },
    chrome: { storage: { local: { get: (_k, cb) => cb({ ...storageData }), set: (o) => Object.assign(storageData, o) } } },
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["test_panel.js", "test_args_menu.js", "test_actions.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const testsBtn = makeNode("BUTTON");
  const ctrl = new sandbox.window.GmcTestActionsController(
    { insertTestResults: () => true },
    (msg, cb) => {
      bgMsgs.push(msg);
      if (msg.type === "GET_TEST_RUNNER_ARGS") {
        cb({
          ok: true,
          script: "custom.py",
          args: [
            { name: "verbose", flag: "--verbose", flags: ["-v", "--verbose"], kind: "bool", default: false, help: "Verbeux" },
            { name: "fast", flag: "--fast", flags: ["--fast"], kind: "bool", default: false, help: "Rapide" },
            { name: "tag", flag: "--tag", flags: ["--tag"], kind: "value", default: "", help: "Tag" }
          ]
        });
      }
    },
    (btn, _st, lbl) => { if (lbl) btn.textContent = lbl; },
    { testsBtn, coverageBtn: makeNode("BUTTON") },
    () => ({ running: true, hasRunTestsClip: true }),
    () => {}
  );
  testsBtn.listeners.click({ isTrusted: true });
  assert.equal(bodyChildren.length, 1);
  assert.equal(ctrl.argsMenu.controls.length, 3);
  assert.equal(ctrl.argsMenu.controls.at(0).inputEl.checked, true);
  ctrl.argsMenu.controls.at(1).inputEl.checked = true;
  const closeBtn = bodyChildren.at(0).children.at(2).children.at(0);
  const startBtn = bodyChildren.at(0).children.at(2).children.at(1);
  startBtn.listeners.click({ stopPropagation() {} });
  assert.notEqual(ctrl.argsMenu.menuEl, null);
  closeBtn.listeners.click({ stopPropagation() {} });
  assert.equal(ctrl.argsMenu.menuEl, null);
  const startMsg = bgMsgs.find((m) => m.type === "START_PROJECT_TESTS");
  assert.deepEqual(Array.from(startMsg.extraArgs), ["--verbose", "--fast", "--tag", "smoke"]);
});

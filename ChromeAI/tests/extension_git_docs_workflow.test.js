// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

const makeNode = (tag = "DIV") => ({
  tagName: tag, textContent: "", className: "", style: {}, attrs: {}, dataset: {},
  checked: false, disabled: false, children: [], listeners: {},
  setAttribute(k, v) { this.attrs[k] = v; },
  getAttribute(k) { return this.attrs[k] || null; },
  removeAttribute(k) { delete this.attrs[k]; },
  classList: {
    set: new Set(),
    add(...cs) { cs.forEach((c) => this.set.add(c)); },
    remove(...cs) { cs.forEach((c) => this.set.delete(c)); },
    toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); },
    contains(c) { return this.set.has(c); }
  },
  append(...items) { items.forEach((it) => this.appendChild(it)); },
  appendChild(n) { this.children.push(n); return n; },
  insertBefore(n) { this.children.push(n); return n; },
  addEventListener(ev, fn) { this.listeners[ev] = fn; },
  remove() {}
});
test("Workflow Git Diff -> Docs & Commit + pièce jointe contexte sur Générer commit", () => {
  const dropped = [];
  const prompts = [];
  const bodyChildren = [];
  const sandbox = {
    window: {},
    globalThis: {},
    require,
    __dirname: EXTENSION_DIR,
    document: {
      body: { appendChild(n) { bodyChildren.push(n); } },
      createElement: makeNode,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {}
    },
    chrome: {
      storage: { local: { set() {}, remove() {} } },
      runtime: {
        id: "ext-test",
        sendMessage(msg, cb) {
          if (msg.type === "GIT_COMMIT_CONTEXT") {
            cb?.({ ok: true, filename: "git_commit_context.txt", content: "=== GIT STATUS ===\nM TODO.md\n\n--- tools/TODO.md ---\n# TODO" });
            return;
          }
          cb?.({ ok: true, content: "diff --git a/x b/x" });
        }
      }
    },
    setTimeout() { return 1; },
    clearTimeout() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["spill_heuristics.js", "spill_detector.js", "prompt_templates.js", "git_panel.js", "composer_ui.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf8"), sandbox);
  }
  const fakeChat = {
    findChatInputElement: () => null,
    dropFile(name, content, auto) { dropped.push({ name, content, auto }); },
    insertPrompt(txt, opts) { prompts.push({ txt, opts }); return true; }
  };
  const templates = new sandbox.window.GmcPromptTemplatesManager();
  assert.equal(templates.renderOrAlert("inexistant_prompt_id"), "");
  assert.equal(bodyChildren.some((el) => el.className.includes("gmc-missing-prompt-panel")), true);

  const gitMgr = new sandbox.window.GmcGitPanelManager(new sandbox.window.GmcSpillDetector(), fakeChat, null, templates);
  gitMgr.open([{ status: "M", path: "ChromeAI/git_panel.js" }], "tools");
  const docsBtn = gitMgr.panelEl.children.at(2).children.at(2);
  assert.equal(docsBtn.textContent, "📝 Diff -> Docs & Commit");
  docsBtn.listeners.click({ preventDefault() {}, stopPropagation() {} });
  assert.match(prompts.at(0).txt, /toute la documentation impactée/);

  gitMgr.requestCommitMessageWithContext();
  assert.equal(dropped.at(-1).name, "git_commit_context.txt");
  assert.match(dropped.at(-1).content, /--- tools\/TODO\.md ---/);
  assert.match(prompts.at(-1).txt, /git_commit_context\.txt/);

  const composer = new sandbox.window.GmcComposerQuickButtonsManager(fakeChat, makeNode("DIV"), makeNode("BUTTON"));
  assert.equal(composer.resolveGuidedAction({ watcherState: { running: true, lastEvent: "[OK] TODO.md" }, canCommitMsg: true }), null);
  assert.equal(composer.resolveGuidedAction({ watcherState: { running: true, hasSyntaxError: true } }).id, "fix_syntax");
});

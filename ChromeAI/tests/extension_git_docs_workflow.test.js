// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

const makeNode = (tag = "DIV") => ({
  tagName: tag, textContent: "", className: "", style: {},
  attrs: {}, dataset: {}, checked: false, disabled: false,
  children: [], listeners: {},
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
  const dropped = [], prompts = [], bodyChildren = [];
  const sandbox = {
    window: {}, globalThis: {}, require, __dirname: EXTENSION_DIR,
    document: {
      body: { appendChild(n) { bodyChildren.push(n); } },
      createElement: makeNode, querySelector: () => null,
      querySelectorAll: () => [], addEventListener() {}
    },
    chrome: {
      storage: { local: { set() {}, remove() {} } },
      runtime: {
        id: "ext-test",
        sendMessage(msg, cb) {
          if (msg.type === "GIT_COMMIT_CONTEXT") {
            cb?.({
              ok: true, filename: "git_commit_context.txt",
              content: "=== GIT STATUS ===\nM TODO.md\n\n--- tools/TODO.md ---"
            });
            return;
          }
          cb?.({ ok: true, content: "diff --git a/x b/x" });
        }
      }
    },
    setTimeout() { return 1; }, clearTimeout() {}
  };
  vm.createContext(sandbox);
  for (const mod of [
    "spill_heuristics.js", "spill_detector.js", "prompt_templates.js",
    "git_scan_ui_helper.js", "git_panel.js", "composer_ui.js"
  ]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf8"), sandbox);
  }
  const fakeChat = {
    findChatInputElement: () => null,
    dropFile(name, content, auto) { dropped.push({ name, content, auto }); return true; },
    insertPrompt(txt, opts) { prompts.push({ txt, opts }); return true; }
  };
  const templates = new sandbox.window.GmcPromptTemplatesManager();
  assert.equal(templates.renderOrAlert("inexistant_prompt_id"), "");
  assert.equal(bodyChildren.some((el) => el.className.includes("gmc-missing-prompt-panel")), true);
  const gitMgr = new sandbox.window.GmcGitPanelManager(
    new sandbox.window.GmcSpillDetector(), fakeChat, null, templates
  );
  gitMgr.open([{ status: "M", path: "ChromeAI/git_panel.js" }], "tools");
  const docsBtn = gitMgr.panelEl.children.at(2).children.at(2);
  assert.equal(docsBtn.textContent, "📝 Diff -> Docs & Commit");
  docsBtn.listeners.click({ preventDefault() {}, stopPropagation() {} });
  assert.match(prompts.at(0).txt, /toute la documentation impactée/);
  gitMgr.requestCommitMessageWithContext();
  assert.equal(dropped.at(-1).name, "git_commit_context.txt");
  assert.match(dropped.at(-1).content, /--- tools\/TODO\.md ---/);
  assert.match(prompts.at(-1).txt, /git_commit_context\.txt/);
  const composer = new sandbox.window.GmcComposerQuickButtonsManager(
    fakeChat, makeNode("DIV"), makeNode("BUTTON")
  );
  assert.equal(
    composer.resolveGuidedAction({
      watcherState: { running: true, lastEvent: "[OK] TODO.md" },
      canCommitMsg: true
    }),
    null
  );
  assert.equal(
    composer.resolveGuidedAction({ watcherState: { running: true, hasSyntaxError: true } }).id,
    "fix_syntax"
  );
});
test("Lot D : scanJournalBlocks, bouton CI GitHub, bloc code commit et préfixe TODO", async () => {
  const runtimeCalls = [], openedUrls = [], prompts = [];
  const makeEl = (tag) => ({
    tagName: tag, className: "", textContent: "", title: "",
    disabled: false, children: [], attrs: {}, listeners: {},
    classList: { add() {}, remove() {}, toggle() {} },
    getAttribute(k) { return this.attrs[k] || ""; },
    setAttribute(k, v) { this.attrs[k] = v; },
    append(...items) { this.children.push(...items); },
    appendChild(c) { this.children.push(c); return c; },
    querySelector() { return null; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    blur() {}, remove() {}
  });
  const preJournal = makeEl("PRE");
  preJournal.textContent = "=== JOURNAL_ENTRY ===\nsession_start: 2026-12-10 15:59\n=== END_JOURNAL ===";
  const parentWrap = makeEl("DIV");
  parentWrap.insertBefore = (node) => parentWrap.children.push(node);
  preJournal.parentNode = parentWrap;
  const doc = {
    body: makeEl("BODY"),
    createElement: (t) => makeEl(t.toUpperCase()),
    querySelectorAll: (sel) => (sel === "pre" ? [preJournal] : [])
  };
  const sandbox = {
    window: { open: (u) => openedUrls.push(u) },
    document: doc, setTimeout() { return 1; }, clearTimeout() {},
    chrome: {
      runtime: {
        id: "ext-1",
        sendMessage(msg, cb) {
          runtimeCalls.push(msg);
          if (msg.type === "JOURNAL_ENTRY") cb({ ok: true, duration: "~12 min" });
          else if (msg.type === "GIT_PUSH") {
            cb({ ok: true, output: "pushed", ci_url: "https://example.org" });
          } else cb({ ok: true, content: "diff" });
        }
      }
    }
  };
  vm.createContext(sandbox);
  for (const mod of [
    "spill_detector.js", "prompt_templates.js", "git_push_ui_helper.js",
    "git_commit_ui.js", "git_scan_ui_helper.js", "git_panel.js", "todo_panel.js"
  ]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf8"), sandbox);
  }
  const tplMgr = new sandbox.window.GmcPromptTemplatesManager();
  const gvBody = fs.readFileSync(path.join(EXTENSION_DIR, "prompts", "git_verify.md"), "utf8");
  const gcBody = fs.readFileSync(path.join(EXTENSION_DIR, "prompts", "git_commit_only.md"), "utf8");
  tplMgr.templates = [
    { id: "git_verify", content: gvBody },
    { id: "git_commit_only", content: gcBody }
  ];
  assert.match(gvBody, /=== JOURNAL_ENTRY ===/);
  assert.match(gcBody, /bloc de code Markdown/);
  const fakeChat = { dropFile() { return true; }, insertPrompt(txt) { prompts.push(txt); return true; } };
  const gitMgr = new sandbox.window.GmcGitPanelManager(
    new sandbox.window.GmcSpillDetector(), fakeChat, null, tplMgr
  );
  gitMgr.scanCommitBlocks();
  const actionBar = parentWrap.children.at(0);
  assert.equal(actionBar.children.length, 2);
  actionBar.children.at(0).listeners.click({ preventDefault() {}, stopPropagation() {} });
  assert.equal(runtimeCalls.at(0).type, "JOURNAL_ENTRY");
  assert.match(actionBar.children.at(0).textContent, /~12 min/);
  actionBar.children.at(1).listeners.click({ preventDefault() {}, stopPropagation() {} });
  assert.match(prompts.at(0), /Message de commit final/);
  assert.match(prompts.at(0), /`git_commit_context\.txt`/);
  const pushBar = makeEl("DIV");
  const pushBtn = gitMgr.uiHelper.createPushButton(pushBar, gitMgr);
  pushBar.appendChild(pushBtn);
  pushBtn.listeners.click({ preventDefault() {}, stopPropagation() {} });
  const ciBtn = pushBar.children.find((c) => c.className.includes("gmc-git-ci-btn"));
  assert.ok(ciBtn);
  ciBtn.listeners.click({ preventDefault() {}, stopPropagation() {} });
  assert.equal(openedUrls.at(0), "https://example.org");
  const todoMgr = new sandbox.window.GmcTodoPanelManager(fakeChat, null, null, () => {});
  todoMgr.projectName = "tools";
  todoMgr.filename = "TODO.md";
  todoMgr.getCurrentContent = () => "- [ ] Tâche";
  await todoMgr.sendToAi();
  assert.match(prompts.at(-1), /`tools\/TODO\.md`/);
});

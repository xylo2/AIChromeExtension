// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("PanelDragHelper rend mobile, borne dans l'écran et redimensionne les popins", () => {
  const docListeners = {};
  const makeNode = () => ({
    title: "", className: "", style: {}, listeners: {}, children: [],
    querySelector: () => null,
    appendChild(c) { this.children.push(c); return c; },
    getBoundingClientRect: () => ({ left: 500, top: 250, width: 420, height: 220 }),
    addEventListener(ev, fn) { this.listeners[ev] = fn; }
  });
  const sandbox = {
    window: { innerWidth: 1280, innerHeight: 800 },
    document: {
      createElement: makeNode,
      addEventListener(ev, fn) { docListeners[ev] = fn; },
      removeEventListener(ev, fn) { if (docListeners[ev] === fn) delete docListeners[ev]; }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "panel_drag_helper.js"), "utf-8"), sandbox);

  const panel1 = makeNode();
  const header1 = makeNode();
  sandbox.window.GmcPanelDragHelper.attach(panel1, header1, "todo_panel");
  header1.listeners.mousedown({ button: 0, clientX: 550, clientY: 270, preventDefault() {} });
  docListeners.mousemove({ clientX: 350, clientY: 170 });
  docListeners.mouseup();
  assert.equal(panel1.style.left, "300px");
  assert.equal(panel1.style.top, "150px");

  header1.listeners.mousedown({ button: 0, clientX: 550, clientY: 270, preventDefault() {} });
  docListeners.mousemove({ clientX: 550, clientY: -200 });
  docListeners.mouseup();
  assert.equal(panel1.style.top, "8px");

  const grip = panel1.children.find((c) => c.className === "gmc-panel-resize-handle");
  assert.ok(grip);
  grip.listeners.mousedown({ button: 0, clientX: 920, clientY: 470, preventDefault() {}, stopPropagation() {} });
  docListeners.mousemove({ clientX: 1040, clientY: 590 });
  docListeners.mouseup();
  assert.equal(panel1.style.width, "540px");
  assert.equal(panel1.style.height, "340px");

  sandbox.window.GmcPanelDragHelper.positions.set("todo_panel", { left: 300, top: 150 });
  const panel2 = makeNode();
  sandbox.window.GmcPanelDragHelper.attach(panel2, makeNode(), "todo_panel");
  assert.equal(panel2.style.left, "300px");
  assert.equal(panel2.style.top, "150px");
  assert.equal(panel2.style.width, "540px");
  assert.equal(panel2.style.height, "340px");
});
test("content.js affiche .gmc-todo-btn, gère les onglets multi-TODO et enregistre sans passer par l'IA", () => {
  const createdNodes = [];
  const bodyChildren = [];
  const droppedFiles = [];
  const sentPrompts = [];
  const savedTodoMsgs = [];
  let onMessageCb = null;

  const makeNode = (tag = "DIV") => {
    const node = {
      tagName: String(tag).toUpperCase(), className: "", textContent: "", title: "",
      type: "", value: "", placeholder: "", disabled: false, style: {}, dataset: {}, attrs: {},
      children: [], listeners: {}, parentElement: null,
      get firstChild() { return this.children.at(0) || null; },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); },
      getBoundingClientRect: () => ({ left: 400, top: 200, width: 420, height: 220 }),
      classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); }, contains(c) { return this.set.has(c); } },
      setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; },
      querySelector: () => null, querySelectorAll: () => [],
      append(...items) { items.forEach((it) => this.appendChild(it)); },
      appendChild(n) { n.parentElement = this; this.children.push(n); return n; },
      insertBefore(n) { n.parentElement = this; this.children.push(n); return n; },
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
      remove() { const i = bodyChildren.indexOf(this); if (i >= 0) bodyChildren.splice(i, 1); }
    };
    createdNodes.push(node);
    return node;
  };
  const hostName = ["www", "google", "com"].join(".");
  const sandbox = {
    window: { innerWidth: 1280, innerHeight: 800, location: { hostname: hostName, href: "https://" + hostName + "/search?udm=50" }, addEventListener() {} },
    document: {
      hidden: false,
      body: { appendChild(n) { bodyChildren.push(n); } },
      createElement: makeNode,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
      removeEventListener() {}
    },
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    chrome: {
      runtime: {
        id: "ext-todo", lastError: null,
        onMessage: { addListener(fn) { onMessageCb = fn; } },
        sendMessage(msg, cb) {
          if (msg.type === "REFRESH_STATUS") cb({ running: true, targetDir: "C:\\git", activeProject: "ProjA", hasTodo: true });
          else if (msg.type === "LIST_WORKSPACE_PROJECTS") cb({ ok: true, projects: ["ProjA", "ProjSansTodo"] });
          else if (msg.type === "GET_TODO_FILE") {
            if (msg.file === "docs/TODO_BUGS.md") cb({ ok: true, filename: "docs/TODO_BUGS.md", content: "- [ ] Corriger bug Z\n" });
            else cb({ ok: true, filename: "TODO.md", content: "- [ ] Implémenter X\n", files: [{ path: "TODO.md", label: "TODO.md" }, { path: "docs/TODO_BUGS.md", label: "BUGS" }] });
          } else if (msg.type === "SAVE_TODO_FILE") { savedTodoMsgs.push(msg); cb({ ok: true, filename: msg.file || "TODO.md" }); }
          else if (msg.type === "SET_ACTIVE_PROJECT") cb({ running: true, targetDir: "C:\\git", activeProject: msg.project, hasTodo: false });
        }
      },
      storage: { onChanged: { addListener() {} }, local: { get(_k, cb) { cb?.({}); }, set() {} } }
    }
  };
  vm.createContext(sandbox);
  sandbox.window.GmcSpillDetector = class {};
  sandbox.window.GmcChatInjector = class {
    findChatInputElement() { return null; }
    dropFile(name, content, auto) { droppedFiles.push({ name, content, auto }); }
    insertPrompt(txt, auto) { sentPrompts.push({ txt, auto }); return true; }
  };
  sandbox.window.GmcGitPanelManager = class { scanCommitBlocks() {} close() {} };
  sandbox.window.GmcSvgPreviewManager = class { scanStandaloneBlocks() {} };
  sandbox.window.GmcTestActionsController = class { constructor() { this.panel = { isRunning: false }; } invalidateOnNewFiles() {} renderCoverageIndicator() {} hasPendingFailure() { return false; } getFailedTests() { return []; } };
  sandbox.window.GmcCodeBlockManager = class { getUnpurgedCount() { return 0; } scan() {} resetAutoSuiteQuota() {} };
  sandbox.window.GmcComposerQuickButtonsManager = class { constructor() { this.groupEl = makeNode(); } resolveGuidedAction() { return null; } mount() {} pickExcuse() { return ""; } };
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "panel_drag_helper.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "todo_panel.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "content_events.js"), "utf-8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "content.js"), "utf-8"), sandbox);

  const todoBtn = createdNodes.find((n) => n.className === "gmc-todo-btn");
  assert.equal(todoBtn.style.display, "inline-flex");

  todoBtn.listeners.click({ preventDefault() {}, stopPropagation() {} });
  const popin = bodyChildren.at(-1);
  assert.ok(popin.className.includes("gmc-todo-panel"));
  const tabsBar = popin.children.at(1);
  assert.equal(tabsBar.children.length, 2);
  tabsBar.children.at(1).listeners.click({ stopPropagation() {} });

  const editor = popin.children.at(2);
  assert.equal(editor.tagName, "TEXTAREA");
  assert.equal(editor.value, "- [ ] Corriger bug Z\n");
  editor.value = "- [x] Corriger bug Z\n";
  editor.listeners.input();
  const actionBtns = popin.children.at(3).children;
  actionBtns.at(0).listeners.click({ stopPropagation() {} });
  assert.equal(savedTodoMsgs.length, 1);
  assert.equal(savedTodoMsgs.at(0).project, "ProjA");
  assert.equal(savedTodoMsgs.at(0).file, "docs/TODO_BUGS.md");
  assert.equal(savedTodoMsgs.at(0).content, "- [x] Corriger bug Z\n");
  assert.equal(sentPrompts.length, 0);

  actionBtns.at(1).listeners.click({ stopPropagation() {} });
  assert.equal(droppedFiles.at(0).name, "docs_TODO_BUGS.md");
  assert.equal(droppedFiles.at(0).content, "- [x] Corriger bug Z\n");
  assert.equal(sentPrompts.at(0).auto.waitForFile, "docs_TODO_BUGS.md");
  assert.equal(bodyChildren.includes(popin), true);

  actionBtns.at(2).listeners.click({ stopPropagation() {} });
  assert.equal(bodyChildren.includes(popin), false);

  onMessageCb({ type: "WATCHER_STATE_CHANGED", state: { running: true, activeProject: "ProjSansTodo", hasTodo: false } });
  assert.equal(todoBtn.style.display, "none");
});

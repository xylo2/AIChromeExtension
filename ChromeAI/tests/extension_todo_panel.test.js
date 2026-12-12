// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("PanelDragHelper rend mobile, borne et redimensionne", () => {
  const docListeners = {};
  const makeNode = () => ({
    title: "", className: "", style: {}, listeners: {}, children: [],
    querySelector: () => null,
    appendChild(c) { this.children.push(c); return c; },
    getBoundingClientRect: () => ({
      left: 500, top: 250, width: 420, height: 220
    }),
    addEventListener(ev, fn) { this.listeners[ev] = fn; }
  });
  const sandbox = {
    window: { innerWidth: 1280, innerHeight: 800 },
    document: {
      createElement: makeNode,
      addEventListener(ev, fn) { docListeners[ev] = fn; },
      removeEventListener(ev, fn) {
        if (docListeners[ev] === fn) delete docListeners[ev];
      }
    }
  };
  vm.createContext(sandbox);
  const dragPath = path.join(EXTENSION_DIR, "panel_drag_helper.js");
  vm.runInContext(fs.readFileSync(dragPath, "utf-8"), sandbox);
  const helper = sandbox.window.GmcPanelDragHelper;
  const panel1 = makeNode();
  const header1 = makeNode();
  helper.attach(panel1, header1, "todo_panel");
  const downEv = {
    button: 0, clientX: 550, clientY: 270, preventDefault() {}
  };
  header1.listeners.mousedown(downEv);
  docListeners.mousemove({ clientX: 350, clientY: 170 });
  docListeners.mouseup();
  assert.equal(panel1.style.left, "300px");
  assert.equal(panel1.style.top, "150px");
  header1.listeners.mousedown(downEv);
  docListeners.mousemove({ clientX: 550, clientY: -200 });
  docListeners.mouseup();
  assert.equal(panel1.style.top, "8px");
  const grip = panel1.children.find(
    (c) => c.className === "gmc-panel-resize-handle"
  );
  assert.ok(grip);
  grip.listeners.mousedown({
    button: 0, clientX: 920, clientY: 470,
    preventDefault() {}, stopPropagation() {}
  });
  docListeners.mousemove({ clientX: 1040, clientY: 590 });
  docListeners.mouseup();
  assert.equal(panel1.style.width, "540px");
  assert.equal(panel1.style.height, "340px");
  helper.positions.set("todo_panel", { left: 300, top: 150 });
  const panel2 = makeNode();
  helper.attach(panel2, makeNode(), "todo_panel");
  assert.equal(panel2.style.left, "300px");
  assert.equal(panel2.style.top, "150px");
  assert.equal(panel2.style.width, "540px");
  assert.equal(panel2.style.height, "340px");
});
test("content.js affiche .gmc-todo-btn et gère les onglets", () => {
  const createdNodes = [];
  const bodyChildren = [];
  const droppedFiles = [];
  const sentPrompts = [];
  const savedTodoMsgs = [];
  let onMessageCb = null;
  const makeNode = (tag = "DIV") => {
    const node = {
      tagName: String(tag).toUpperCase(), className: "",
      textContent: "", title: "", type: "", value: "",
      placeholder: "", disabled: false, style: {},
      dataset: {}, attrs: {}, children: [], listeners: {},
      parentElement: null,
      get firstChild() { return this.children.at(0) || null; },
      removeChild(c) {
        this.children = this.children.filter((x) => x !== c);
      },
      getBoundingClientRect: () => ({
        left: 400, top: 200, width: 420, height: 220
      }),
      classList: {
        set: new Set(),
        add(c) { this.set.add(c); },
        remove(c) { this.set.delete(c); },
        toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); },
        contains(c) { return this.set.has(c); }
      },
      setAttribute(k, v) { this.attrs[k] = v; },
      removeAttribute(k) { delete this.attrs[k]; },
      querySelector: () => null,
      querySelectorAll: () => [],
      append(...items) { items.forEach((it) => this.appendChild(it)); },
      appendChild(n) {
        n.parentElement = this;
        this.children.push(n);
        return n;
      },
      insertBefore(n) {
        n.parentElement = this;
        this.children.push(n);
        return n;
      },
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
      remove() {
        const i = bodyChildren.indexOf(this);
        if (i >= 0) bodyChildren.splice(i, 1);
      }
    };
    createdNodes.push(node);
    return node;
  };
  const hostName = ["www", "google", "com"].join(".");
  const sandbox = {
    window: {
      innerWidth: 1280, innerHeight: 800,
      location: { hostname: hostName, href: "https://" + hostName },
      addEventListener() {}
    },
    document: {
      hidden: false, body: { appendChild(n) { bodyChildren.push(n); } },
      createElement: makeNode, querySelector: () => null,
      querySelectorAll: () => [], addEventListener() {},
      removeEventListener() {}
    },
  const hostName = ["www", "google", "com"].join(".");
  const sandbox = {
    window: {
      innerWidth: 1280, innerHeight: 800,
      location: { hostname: hostName, href: "https://" + hostName },
      addEventListener() {}
    },
    document: {
      hidden: false, body: { appendChild(n) { bodyChildren.push(n); } },
      createElement: makeNode, querySelector: () => null,
      querySelectorAll: () => [], addEventListener() {},
      removeEventListener() {}
    },
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout: () => 1, clearTimeout() {},
    setInterval: () => 1, clearInterval() {},
    chrome: {
      runtime: {
        id: "ext-todo", lastError: null,
        onMessage: { addListener(fn) { onMessageCb = fn; } },
        sendMessage(msg, cb) {
          if (msg.type === "REFRESH_STATUS") {
            cb({ running: true, activeProject: "ProjA", hasTodo: true });
          } else if (msg.type === "LIST_WORKSPACE_PROJECTS") {
            cb({ ok: true, projects: ["ProjA", "ProjSansTodo"] });
          } else if (msg.type === "GET_TODO_FILE") {
            const files = [
              { path: "TODO.md", label: "TODO.md" },
              { path: "docs/TODO_BUGS.md", label: "BUGS" }
            ];
            cb({ ok: true, filename: "TODO.md", content: "- [ ] X\n", files });
          } else if (msg.type === "SAVE_TODO_FILE") {
            savedTodoMsgs.push(msg);
            cb({ ok: true, filename: msg.file || "TODO.md" });
          }
        }
      },
      storage: {
        onChanged: { addListener() {} },
        local: { get(_k, cb) { cb?.({}); }, set() {} }
      }
    }
  };
  vm.createContext(sandbox);
  sandbox.window.GmcSpillDetector = class {};
  sandbox.window.GmcChatInjector = class {
    findChatInputElement() { return null; }
    dropFile(n, c, a) { droppedFiles.push({ n, c, a }); }
    insertPrompt(t, a) { sentPrompts.push({ t, a }); return true; }
  };
  sandbox.window.GmcGitPanelManager = class { scanCommitBlocks() {} close() {} };
  sandbox.window.GmcSvgPreviewManager = class { scanStandaloneBlocks() {} };
  sandbox.window.GmcTestActionsController = class {
    constructor() { this.panel = { isRunning: false }; }
    invalidateOnNewFiles() {}
    renderCoverageIndicator() {}
  };
  sandbox.window.GmcCodeBlockManager = class {
    getUnpurgedCount() { return 0; }
    scan() {}
    resetAutoSuiteQuota() {}
  };
  sandbox.window.GmcComposerQuickButtonsManager = class {
    constructor() { this.groupEl = makeNode(); }
    resolveGuidedAction() { return null; }
    mount() {}
    pickExcuse() { return ""; }
  };
  const mods = [
    "panel_drag_helper.js", "todo_panel.js", "content_events.js",
    "content_runtime_handlers.js", "content_bootstrap.js", "content.js"
  ];
  for (const mod of mods) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const todoBtn = createdNodes.find((n) => n.className === "gmc-todo-btn");
  assert.equal(todoBtn.style.display, "inline-flex");
  todoBtn.listeners.click({ preventDefault() {}, stopPropagation() {} });
  const popin = bodyChildren.at(-1);
  assert.ok(popin.className.includes("gmc-todo-panel"));
  onMessageCb({
    type: "WATCHER_STATE_CHANGED",
    state: { running: true, activeProject: "ProjSansTodo", hasTodo: false }
  });
  assert.equal(todoBtn.style.display, "none");
});

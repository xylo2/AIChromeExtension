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
  const sessionStore = new Map();
  const makeNode = (tag = "DIV") => {
    const node = {
      tagName: String(tag).toUpperCase(), className: "",
      textContent: "", title: "", type: "", value: "",
      placeholder: "", disabled: false, style: {},
      dataset: {}, attrs: {}, children: [], listeners: {},
      parentElement: null,
      get firstChild() { return this.children.at(0) || null; },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); },
      getBoundingClientRect: () => ({ left: 400, top: 200, width: 420, height: 220 }),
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
      appendChild(n) { n.parentElement = this; this.children.push(n); return n; },
      insertBefore(n) { n.parentElement = this; this.children.push(n); return n; },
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
    sessionStorage: {
      getItem: (k) => (sessionStore.has(k) ? sessionStore.get(k) : null),
      setItem: (k, v) => sessionStore.set(k, String(v))
    },
    window: {
      innerWidth: 1280, innerHeight: 800,
      location: { hostname: hostName, href: "https://" + hostName },
      addEventListener() {}, removeEventListener() {}
    },
    document: {
      hidden: false,
      body: { appendChild(n) { bodyChildren.push(n); }, querySelector: () => null, querySelectorAll: () => [] },
      createElement: makeNode, querySelector: () => null,
      querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}
    },
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout: (fn) => { if (typeof fn === "function") fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1, clearInterval() {},
    chrome: {
      runtime: {
        id: "ext-todo", lastError: null,
        onMessage: { addListener() {} },
        sendMessage(msg, cb) {
          if (msg?.type === "REFRESH_STATUS") {
            const proj = msg.project ?? "ProjA";
            cb?.({ running: true, activeProject: proj, hasTodo: proj !== "ProjSansTodo" });
          } else if (msg?.type === "LIST_WORKSPACE_PROJECTS") {
            cb?.({ ok: true, projects: ["ProjA", "ProjSansTodo"] });
          } else if (msg?.type === "GET_TODO_FILE") {
            const files = [
              { path: "TODO.md", label: "TODO.md" },
              { path: "docs/TODO_BUGS.md", label: "BUGS" }
            ];
            const content = msg.file === "docs/TODO_BUGS.md" ? "- Bug 1\n" : "- X\n";
            cb?.({ ok: true, filename: msg.file || "TODO.md", content, files });
          } else if (msg?.type === "SAVE_TODO_FILE") {
            savedTodoMsgs.push(msg);
            cb?.({ ok: true, filename: msg.file || "TODO.md" });
          } else {
            cb?.({ ok: true });
          }
        }
      },
      storage: { onChanged: { addListener() {} }, local: { get(_k, cb) { cb?.({}); }, set() {} } }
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
    "panel_drag_helper.js", "floating_bar_ui.js", "todo_panel.js",
    "content_events.js", "content_runtime_handlers.js", "content_bootstrap.js", "content.js"
  ];
  for (const mod of mods) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const todoBtn = createdNodes.find((n) => n.className === "gmc-todo-btn");
  assert.ok(todoBtn);
  assert.equal(todoBtn.style.display, "inline-flex");
  todoBtn.listeners.click({ preventDefault() {}, stopPropagation() {} });
  const popin = bodyChildren.find((n) => n.className.includes("gmc-todo-panel"));
  assert.ok(popin);
  const tabs = popin.children.at(1).children;
  assert.equal(tabs.length, 2);
  tabs.at(1).listeners.click({ stopPropagation() {} });
  const editor = createdNodes.find((n) => n.tagName === "TEXTAREA");
  assert.equal(editor.value, "- Bug 1\n");
  editor.value = "- [x] Bug 1 résolu\n";
  editor.listeners.input();
  const actionsRow = popin.children.find((c) => c.className === "gmc-git-panel-actions");
  actionsRow.children.at(0).listeners.click({ stopPropagation() {} });
  assert.equal(savedTodoMsgs.at(-1)?.file, "docs/TODO_BUGS.md");
  const projectSelect = createdNodes.find((n) => n.tagName === "SELECT");
  projectSelect.value = "ProjSansTodo";
  projectSelect.listeners.change();
  assert.equal(todoBtn.style.display, "none");
  assert.equal(bodyChildren.some((n) => n.className.includes("gmc-todo-panel")), false);
});

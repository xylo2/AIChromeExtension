// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("PanelDragHelper rend mobile, borne et redimensionne", () => {
  const { document, createElement } = createDomEnvironment();
  const docListeners = {};
  document.addEventListener = (ev, fn) => { docListeners[ev] = fn; };
  document.removeEventListener = (ev, fn) => {
    if (docListeners[ev] === fn) delete docListeners[ev];
  };

  const sandbox = {
    window: { innerWidth: 1280, innerHeight: 800 },
    document
  };
  vm.createContext(sandbox);

  const { PanelDragHelper } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/ui/panel_drag_helper.ts"),
    sandbox
  );

  const panel1 = createElement("DIV");
  panel1.getBoundingClientRect = () => ({ left: 500, top: 250, width: 420, height: 220 });
  const header1 = createElement("DIV");

  PanelDragHelper.attach(panel1, header1, "todo_panel");
  const downEv = { button: 0, clientX: 550, clientY: 270, preventDefault() {} };
  header1.listeners.mousedown[0](downEv);
  docListeners.mousemove({ clientX: 350, clientY: 170 });
  docListeners.mouseup();
  assert.equal(panel1.style.left, "300px");
  assert.equal(panel1.style.top, "150px");

  header1.listeners.mousedown[0](downEv);
  docListeners.mousemove({ clientX: 550, clientY: -200 });
  docListeners.mouseup();
  assert.equal(panel1.style.top, "8px");

  const grip = panel1.querySelector(".gmc-panel-resize-handle");
  assert.ok(grip);
  grip.listeners.mousedown[0]({
    button: 0,
    clientX: 920,
    clientY: 470,
    preventDefault() {},
    stopPropagation() {}
  });
  docListeners.mousemove({ clientX: 1040, clientY: 590 });
  docListeners.mouseup();
  assert.equal(panel1.style.width, "540px");
  assert.equal(panel1.style.height, "340px");

  PanelDragHelper.positions.set("todo_panel", { left: 300, top: 150 });
  const panel2 = createElement("DIV");
  panel2.getBoundingClientRect = () => ({ left: 500, top: 250, width: 420, height: 220 });
  PanelDragHelper.attach(panel2, createElement("DIV"), "todo_panel");
  assert.equal(panel2.style.left, "300px");
  assert.equal(panel2.style.top, "150px");
  assert.equal(panel2.style.width, "540px");
  assert.equal(panel2.style.height, "340px");
});

test("src/content/index.ts affiche .gmc-todo-btn et gère les onglets", () => {
  const { document, body } = createDomEnvironment();
  const savedTodoMsgs = [];
  const sessionStore = new Map();
  const hostName = ["www", "google", "com"].join(".");

  const sandbox = {
    sessionStorage: {
      getItem: (k) => (sessionStore.has(k) ? sessionStore.get(k) : null),
      setItem: (k, v) => sessionStore.set(k, String(v))
    },
    window: {
      innerWidth: 1280,
      innerHeight: 800,
      location: { hostname: hostName, href: "https://" + hostName },
      addEventListener() {},
      removeEventListener() {}
    },
    document,
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout: (fn) => { if (typeof fn === "function") fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    chrome: {
      runtime: {
        id: "ext-todo",
        lastError: null,
        onMessage: { addListener() {} },
        sendMessage(msg, cb) {
          if (msg?.type === "WAKEUP_WATCHER" || msg?.type === "REFRESH_STATUS") {
            const proj = msg.project ?? "ProjA";
            const st = { running: true, activeProject: proj, hasTodo: proj !== "ProjSansTodo" };
            cb?.(msg.type === "WAKEUP_WATCHER" ? { ok: true, state: st } : st);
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

  runModuleInContext(path.join(EXTENSION_DIR, "src/content/index.ts"), sandbox);

  const todoBtn = body.querySelector(".gmc-todo-btn");
  assert.ok(todoBtn);
  assert.equal(todoBtn.style.display, "inline-flex");

  todoBtn.click();
  const popin = body.querySelector(".gmc-todo-panel");
  assert.ok(popin);

  const tabs = popin.querySelectorAll(".gmc-todo-tab");
  assert.equal(tabs.length, 2);
  tabs[1].click();

  const editor = popin.querySelector("textarea");
  assert.equal(editor.value, "- Bug 1\n");
  editor.value = "- [x] Bug 1 résolu\n";
  editor.dispatchEvent({ type: "input" });

  popin.querySelector(".gmc-git-btn-verify").click();
  assert.equal(savedTodoMsgs.at(-1)?.file, "docs/TODO_BUGS.md");

  const projectSelect = body.querySelector(".gmc-project-select");
  projectSelect.value = "ProjSansTodo";
  projectSelect.dispatchEvent({ type: "change" });
  assert.equal(todoBtn.style.display, "none");
  assert.equal(body.querySelector(".gmc-todo-panel"), null);
});

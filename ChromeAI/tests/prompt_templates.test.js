// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");

const EXTENSION_DIR = path.resolve(__dirname, "..");

function loadPromptTemplatesClass() {
  const created = [];
  const makeNode = (tag) => {
    const el = {
      tagName: String(tag || "div").toUpperCase(),
      className: "",
      textContent: "",
      title: "",
      style: {},
      children: [],
      listeners: {},
      appendChild(c) { this.children.push(c); return c; },
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
      remove() { this.removed = true; }
    };
    created.push(el);
    return el;
  };

  const sandbox = {
    window: { innerWidth: 1280, innerHeight: 800 },
    require,
    __dirname: EXTENSION_DIR,
    document: {
      createElement: makeNode,
      body: { appendChild: (el) => el }
    }
  };
  vm.createContext(sandbox);

  const { PromptTemplatesManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/prompts/prompt_templates.ts"),
    sandbox
  );
  return { PromptTemplatesManager, created };
}

test("PromptTemplatesManager interpole, synchronise et insere sans envoi", () => {
  const { PromptTemplatesManager } = loadPromptTemplatesClass();
  let lastReq = null;

  const mgr = new PromptTemplatesManager((msg, cb) => {
    lastReq = msg;
    cb({
      ok: true,
      templates: [
        { id: "custom_1", kind: "manual", label: "Consigne Test", content: "Texte test" }
      ]
    });
  });

  const rendered = mgr.render("fix_syntax", {
    file: "app.py",
    message: "err",
    snippet: "x = 1"
  });
  assert.ok(rendered.includes("app.py") && rendered.includes("x = 1"));

  mgr.syncFromServer("MonProjet");
  assert.equal(lastReq.type, "GET_PROMPT_TEMPLATES");
  assert.equal(lastReq.project, "MonProjet");

  let inserted = null;
  const anchor = {
    getBoundingClientRect: () => ({ top: 600, left: 100, height: 28 })
  };
  mgr.toggleMenu(anchor, {
    insertPrompt: (txt, auto) => { inserted = { txt, auto }; }
  });

  const customBtn = mgr.menuEl.children.find((b) => b.textContent === "Consigne Test");
  assert.ok(customBtn);
  customBtn.listeners.click({});

  assert.deepEqual(inserted, { txt: "Texte test", auto: false });
  assert.equal(mgr.menuEl, null);
});

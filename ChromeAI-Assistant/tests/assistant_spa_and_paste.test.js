// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");

const EXT_DIR = path.resolve(__dirname, "..");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

/** Prépare un environnement simulé avec navigation SPA et collage presse-papiers. */
function buildSpaAndPasteEnv(host, initialHref) {
  const dom = createDomEnvironment();
  const storage = {};
  const captureListeners = new Map();
  const origAdd = dom.document.addEventListener.bind(dom.document);
  dom.document.addEventListener = (ev, fn, cap) => {
    if (cap) {
      const list = captureListeners.get(ev) || new Array();
      list.push(fn);
      captureListeners.set(ev, list);
    }
    return origAdd(ev, fn, cap);
  };
  const loc = { hostname: host, host, pathname: "/", href: initialHref };
  const sandbox = {
    window: {
      innerHeight: 800,
      location: loc,
      getComputedStyle: () => ({ display: "block", visibility: "visible" }),
    },
    document: dom.document,
    Event,
    InputEvent: class InputEvent extends Event {},
    chrome: {
      runtime: { id: "ext-spa" },
      storage: {
        local: {
          get: (_k, cb) => cb?.(storage),
          set: (obj, cb) => { Object.assign(storage, obj); cb?.(); },
          remove: (k) => { delete storage[k]; },
        },
      },
    },
    setTimeout(fn) { fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
  };
  vm.createContext(sandbox);
  const exportsMap = runModuleInContext(
    path.join(EXT_DIR, "src/content/quick_bar.ts"),
    sandbox
  );
  return { ...dom, ...exportsMap, storage, captureListeners, loc };
}
test("ChromeAI-Assistant : navigation SPA, purge > 40 fils et collage Ctrl+V", () => {
  const dsHost = ["chat", "deepseek", "com"].join(".");
  const env = buildSpaAndPasteEnv(dsHost, `https://${dsHost}/a/chat/s/fil-alpha`);
  const { createElement, body, AssistantQuickBar, storage, captureListeners, loc } = env;
  const bar = new AssistantQuickBar();

  const box = createElement("DIV");
  const plus = createElement("BUTTON", "+");
  plus.setAttribute("aria-label", "Ajouter");
  const input = createElement("TEXTAREA");
  const sendBtn = createElement("BUTTON", "Envoyer");
  sendBtn.setAttribute("aria-label", "Envoyer");
  box.append(plus, input, sendBtn);
  body.appendChild(box);
  bar.mount();

  for (const fn of captureListeners.get("paste") || new Array()) {
    fn({ clipboardData: { files: [{ name: "capture.png", size: 200000 }] } });
  }
  assert.ok(bar.budget.state.promptTokens >= 50000);
  assert.ok(box.classList.contains("gmc-composer-budget-orange"));

  loc.href = `https://${dsHost}/a/chat/s/fil-beta`;
  loc.pathname = "/a/chat/s/fil-beta";
  bar.mount();
  assert.equal(bar.budget.state.promptTokens, 0);
  assert.ok(box.classList.contains("gmc-composer-budget-green"));

  loc.href = `https://${dsHost}/a/chat/s/fil-alpha`;
  loc.pathname = "/a/chat/s/fil-alpha";
  bar.mount();
  assert.ok(bar.budget.state.promptTokens >= 50000);

  for (let i = 0; i < 45; i++) {
    loc.href = `https://${dsHost}/a/chat/s/fil-${i}`;
    loc.pathname = `/a/chat/s/fil-${i}`;
    bar.budget.syncFromStorage();
    bar.budget.recordPayload("message test");
  }
  const savedKeys = Object.keys(storage.gmcTokenBudgetsByConv || {});
  assert.ok(savedKeys.length <= 40);
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXT_DIR = path.resolve(__dirname, "..");

test("Position à droite du +, action au clic et survie après mutation", () => {
  const dom = createDomEnvironment();
  const sandbox = {
    window: {
      innerHeight: 800,
      location: { hostname: "google.com" },
      getComputedStyle: () => ({ display: "block", visibility: "visible" }),
    },
    document: dom.document,
    Event,
    InputEvent: class InputEvent extends Event {},
    chrome: { runtime: { id: "ext-1" }, storage: { local: { get: (_k, cb) => cb?.({}), set: () => {} } } },
    setTimeout(fn) { fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
  };
  vm.createContext(sandbox);
  const { AssistantQuickBar } = runModuleInContext(path.join(EXT_DIR, "src/content/quick_bar.ts"), sandbox);

  const box = dom.createElement("DIV");
  const plus = dom.createElement("BUTTON", "+");
  plus.setAttribute("aria-label", "Ajouter");
  const input = dom.createElement("TEXTAREA");
  const send = dom.createElement("BUTTON", "Envoyer");
  send.setAttribute("aria-label", "Envoyer");
  box.append(plus, input, send);
  dom.body.appendChild(box);

  const bar = new AssistantQuickBar();
  bar.mount();
  const group = box.querySelector(".gmc-composer-quick-group");
  assert.ok(group && box.children.indexOf(group) > box.children.indexOf(plus));

  let sent = 0;
  send.addEventListener("click", () => { sent += 1; });
  group.querySelectorAll("button")[0].click();
  assert.equal(input.value, "Oui");
  assert.equal(sent, 1);

  bar.mount();
  assert.equal(box.querySelectorAll(".gmc-composer-quick-group").length, 1);
});

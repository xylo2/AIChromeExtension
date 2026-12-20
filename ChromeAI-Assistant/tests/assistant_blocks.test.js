// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("../../ChromeAI/tests/helpers/vm_loader");
const { createDomEnvironment } = require("../../ChromeAI/tests/helpers/dom_stub");

const EXT_DIR = path.resolve(__dirname, "..");

test("ChromeAI-Assistant : streaming progressif, blocs fusionnés et bascule OFF à chaud", async () => {
  const { document, body, createElement } = createDomEnvironment();
  const copied = [];
  let observerCb = null;
  let storageChangeCb = null;
  const turn = createElement("DIV");
  turn.className = "mZJni";

  const preStream = createElement("PRE", "=== FILE: tools/a.py ===\nX = 1");
  turn.appendChild(preStream);
  body.appendChild(turn);

  const sandbox = {
    window: { location: { hostname: ["www", "google", "com"].join(".") } },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async (t) => { copied.push(t); } } },
    document,
    MutationObserver: class { constructor(cb) { observerCb = cb; } observe() {} disconnect() {} },
    chrome: {
      storage: {
        local: { get: (_k, cb) => cb({ gmcAssistantEnabled: true }) },
        onChanged: { addListener(fn) { storageChangeCb = fn; } }
      }
    },
    setTimeout: () => 1,
    clearTimeout() {}
  };
  vm.createContext(sandbox);

  runModuleInContext(path.join(EXT_DIR, "src/content/index.ts"), sandbox);

  assert.equal(body.querySelectorAll(".gmc-assistant-card").length, 0, "Bloc incomplet non figé");

  const spillP = createElement("P", "Y = 2");
  const endP = createElement("P", "=== END_FILE ===");
  const preMerged = createElement(
    "PRE",
    "=== FILE: tools/b.py ===\nB = 1\n=== END_FILE ===\n=== FILE: tools/c.py ===\nC = 2\n=== END_FILE ==="
  );
  turn.append(spillP, endP, preMerged);
  observerCb?.();

  const cards = body.querySelectorAll(".gmc-assistant-card");
  assert.equal(cards.length, 1, "1 carte unique pour les 3 fichiers du tour");
  const rows = cards[0].querySelectorAll(".gmc-assistant-row");
  assert.equal(rows.length, 3, "a.py + b.py + c.py regroupés");
  assert.equal(spillP.classList.contains("gmc-assistant-hidden"), true);

  const btns = cards[0].querySelectorAll("button");
  assert.equal(btns.some((b) => /purger/i.test(b.textContent)), false);

  btns[0].click();
  assert.equal(preStream.classList.contains("gmc-assistant-collapsed"), false);
  assert.equal(btns[0].textContent, "Masquer");

  btns[1].click();
  await Promise.resolve();
  assert.match(copied[0], /X = 1\nY = 2/);

  btns[2].click();
  assert.equal(preMerged.classList.contains("gmc-assistant-collapsed"), false);
  assert.equal(btns[4].textContent, "Masquer");

  storageChangeCb?.({ gmcAssistantEnabled: { newValue: false } });
  assert.equal(body.querySelectorAll(".gmc-assistant-card").length, 0, "Cartes retirées sur OFF");
  assert.equal(preMerged.classList.contains("gmc-assistant-collapsed"), false, "<pre> restauré");
});

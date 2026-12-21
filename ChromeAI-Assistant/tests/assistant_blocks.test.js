// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("../../ChromeAI/tests/helpers/vm_loader");
const { createDomEnvironment } = require("../../ChromeAI/tests/helpers/dom_stub");

const EXT_DIR = path.resolve(__dirname, "..");

/** Crée un environnement DOM isolé pour tester ChromeAI-Assistant. */
function buildAssistantSandbox(extraGlobals = {}) {
  const { document, body, createElement } = createDomEnvironment();
  let observerCb = null;
  let storageChangeCb = null;
  const timers = [];
  const sandbox = {
    window: {
      innerHeight: 800,
      location: { hostname: ["www", "google", "com"].join(".") },
      getComputedStyle: () => ({ display: "block", visibility: "visible" }),
    },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async () => {} } },
    document,
    Event: class { constructor(t) { this.type = t; } },
    InputEvent: class { constructor(t) { this.type = t; } },
    MutationObserver: class { constructor(cb) { observerCb = cb; } observe() {} disconnect() {} },
    chrome: {
      storage: {
        local: { get: (_k, cb) => cb({ gmcAssistantEnabled: true }) },
        onChanged: { addListener(fn) { storageChangeCb = fn; } },
      },
    },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout() {},
    ...extraGlobals,
  };
  vm.createContext(sandbox);
  return {
    document,
    body,
    createElement,
    sandbox,
    timers,
    triggerMutation: () => observerCb?.(),
    triggerStorage: (chg) => storageChangeCb?.(chg),
  };
}
test("ChromeAI-Assistant : streaming progressif, blocs fusionnés et bascule OFF à chaud", async () => {
  const copied = [];
  const env = buildAssistantSandbox({
    navigator: { clipboard: { writeText: async (t) => { copied.push(t); } } },
  });
  const turn = env.createElement("DIV");
  turn.className = "mZJni";
  const preStream = env.createElement("PRE", "=== FILE: tools/a.py ===\nX = 1");
  turn.appendChild(preStream);
  env.body.appendChild(turn);

  runModuleInContext(path.join(EXT_DIR, "src/content/index.ts"), env.sandbox);
  const initCards = env.body.querySelectorAll(".gmc-assistant-card");
  assert.equal(initCards.length, 1, "Repliage immédiat dès l'en-tête");
  assert.equal(initCards[0].classList.contains("gmc-spilled"), true);

  const spillP = env.createElement("P", "Y = 2");
  const endP = env.createElement("P", "=== END_FILE ===");
  const preMerged = env.createElement(
    "PRE",
    "=== FILE: tools/b.py ===\nB = 1\n=== END_FILE ===\n=== FILE: tools/c.py ===\nC = 2\n=== END_FILE ==="
  );
  turn.append(spillP, endP, preMerged);
  env.triggerMutation();

  const cards = env.body.querySelectorAll(".gmc-assistant-card");
  assert.equal(cards.length, 1);
  assert.equal(cards[0].querySelectorAll(".gmc-assistant-row").length, 3);
  assert.equal(spillP.classList.contains("gmc-assistant-hidden"), true);

  const firstRowBtns = cards[0].querySelectorAll(".gmc-assistant-row")[0].querySelectorAll("button");
  firstRowBtns[0].click();
  assert.equal(preStream.classList.contains("gmc-assistant-collapsed"), false);
  const copyBtn = firstRowBtns.find((b) => b.textContent.includes("Copier"));
  copyBtn.click();
  await Promise.resolve();
  assert.match(copied[0], /X = 1\nY = 2/);

  env.triggerStorage({ gmcAssistantEnabled: { newValue: false } });
  assert.equal(env.body.querySelectorAll(".gmc-assistant-card").length, 0);
  assert.equal(preMerged.classList.contains("gmc-assistant-collapsed"), false);
});

test("ChromeAI-Assistant : bloc coupé sans END_FILE, en-tête décalé et bouton Corriger", () => {
  let submitted = 0;
  const env = buildAssistantSandbox();
  const turn = env.createElement("DIV");
  turn.className = "mZJni";
  turn.setAttribute("aria-hidden", "true");
  const preShifted = env.createElement(
    "PRE",
    "markdown\n=== FILE: docs/INTERFACE.md ===\n# Titre\n=== END_FILE ==="
  );
  const preCut = env.createElement("PRE", "=== FILE: src/cut.py ===\ndef f():\n    return 1");
  turn.append(preShifted, preCut);

  const form = env.createElement("DIV");
  form.className = "composer-box";
  const input = env.createElement("TEXTAREA");
  input.id = "chat-input";
  const sendBtn = env.createElement("BUTTON", "Envoyer");
  sendBtn.setAttribute("aria-label", "Envoyer");
  sendBtn.addEventListener("click", () => { submitted += 1; });
  form.append(input, sendBtn);
  env.body.append(turn, form);

  runModuleInContext(path.join(EXT_DIR, "src/content/index.ts"), env.sandbox);

  const card = env.body.querySelector(".gmc-assistant-card");
  assert.ok(card && card.classList.contains("gmc-spilled"));
  const fixBtns = card.querySelectorAll(".gmc-assistant-fix-btn");
  assert.equal(fixBtns.length, 2);

  fixBtns[1].click();
  assert.ok(input.value.includes("src/cut.py"));
  assert.ok(input.value.includes("FILE_PART"));
  env.timers.forEach((fn) => fn());
  assert.equal(submitted, 1);
});

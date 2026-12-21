// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXT_DIR = path.resolve(__dirname, "..");
const { createDomEnvironment } = require("../../ChromeAI/tests/helpers/dom_stub");

/** Construit un bac à sable DOM complet pour tester dist/content.js. */
function buildAssistantSandbox(opts = {}) {
  const bundlePath = path.join(EXT_DIR, "dist", "content.js");
  const code = fs.readFileSync(bundlePath, "utf8");
  const dom = createDomEnvironment();
  let observerCb = null;
  let storageChangeCb = null;
  const timers = [];
  const storage = { gmcAssistantEnabled: true };
  const googleHost = ["www", "google", "com"].join(".");
  const sandbox = {
    window: {
      location: {
        hostname: googleHost,
        href: "https://" + googleHost + "/search?udm=50",
        pathname: "/search",
        host: googleHost,
      },
      innerWidth: 1280,
      innerHeight: 800,
      addEventListener() {},
      removeEventListener() {},
      getComputedStyle: () => ({ display: "block", visibility: "visible" }),
    },
    document: dom.document,
    Event,
    InputEvent: class InputEvent extends Event {},
    MutationObserver: class {
      constructor(cb) {
        observerCb = cb;
      }
      observe() {}
      disconnect() {}
    },
    navigator: {
      clipboard: {
        async writeText(txt) {
          opts.copied?.push(txt);
        },
      },
    },
    chrome: {
      runtime: { id: "ext-1", getURL: (p) => p },
      storage: {
        local: {
          get: (_k, cb) => cb?.(storage),
          set: (obj, cb) => {
            Object.assign(storage, obj);
            cb?.();
          },
        },
        onChanged: {
          addListener(fn) {
            storageChangeCb = fn;
          },
          removeListener() {},
        },
      },
    },
    setTimeout(fn) {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout() {},
    clearInterval() {},
    console,
  };
  vm.createContext(sandbox);
  const runScript = () => vm.runInContext(code, sandbox);
  runScript();
  const triggerMutation = (records = []) => observerCb?.(records);
  const setEnabled = (val) => {
    storage.gmcAssistantEnabled = val;
    storageChangeCb?.({ gmcAssistantEnabled: { newValue: val } });
  };
  return { ...dom, triggerMutation, setEnabled, timers, runScript };
}

test("ChromeAI-Assistant : streaming progressif, blocs fusionnés et bascule OFF à chaud", () => {
  const copied = [];
  const env = buildAssistantSandbox({ copied });
  const turn = env.createElement("DIV");
  turn.setAttribute("data-scope-id", "turn");
  const streamCode = env.createElement("CODE", "=== FILE: tools/a.py ===\nX = 1");
  const preStream = env.createElement("PRE");
  preStream.appendChild(streamCode);
  turn.appendChild(preStream);
  env.body.appendChild(turn);
  env.triggerMutation();
  env.timers.splice(0).forEach((fn) => fn());

  const initCards = env.body.querySelectorAll(".gmc-assistant-card");
  assert.equal(initCards.length, 1);
  assert.ok(initCards[0].textContent.includes("bloc coupé sans END_FILE"));

  streamCode.textContent = "=== FILE: tools/a.py ===\nX = 1\nY = 2\n=== END_FILE ===";
  env.triggerMutation();
  env.timers.splice(0).forEach((fn) => fn());
  assert.ok(!initCards[0].textContent.includes("bloc coupé sans END_FILE"));

  const preMerged = env.createElement(
    "PRE",
    "=== FILE: tools/b.py ===\nB = 1\n=== END_FILE ===\n=== FILE: tools/c.py ===\nC = 2\n=== END_FILE ==="
  );
  turn.appendChild(preMerged);
  env.triggerMutation();
  env.timers.splice(0).forEach((fn) => fn());

  const cards = env.body.querySelectorAll(".gmc-assistant-card");
  assert.equal(cards.length, 1);
  assert.equal(cards[0].querySelectorAll(".gmc-assistant-row").length, 3);

  env.setEnabled(false);
  assert.equal(env.body.querySelectorAll(".gmc-assistant-card").length, 0);
  env.setEnabled(true);
  assert.equal(env.body.querySelectorAll(".gmc-assistant-card").length, 1);
});
test("ChromeAI-Assistant : bloc coupé sans END_FILE, en-tête décalé et bouton Corriger", () => {
  let submitted = 0;
  const env = buildAssistantSandbox();
  const turn = env.createElement("DIV");
  turn.setAttribute("data-scope-id", "turn");
  const preShifted = env.createElement(
    "PRE",
    "python\n=== FILE: src/shifted.py ===\nX = 1\n=== END_FILE ==="
  );
  const preCut = env.createElement("PRE", "=== FILE: src/cut.py ===\ndef f():\n    return 1");
  const form = env.createElement("DIV");
  const input = env.createElement("TEXTAREA");
  const sendBtn = env.createElement("BUTTON", "Envoyer");
  sendBtn.addEventListener("click", () => { submitted += 1; });
  form.append(input, sendBtn);
  turn.append(preShifted, preCut);
  env.body.append(turn, form);
  env.triggerMutation();
  env.timers.splice(0).forEach((fn) => fn());

  const card = env.body.querySelector(".gmc-assistant-card");
  assert.ok(card.classList.contains("gmc-spilled"));
  const fixBtns = card.querySelectorAll(".gmc-assistant-fix-btn");
  assert.equal(fixBtns.length, 2);
  fixBtns[0].click();
  assert.ok(input.value.includes("src/shifted.py"));
  env.timers.splice(0).forEach((fn) => fn());
  assert.equal(submitted, 1);
});

test("ChromeAI-Assistant : réinjection à chaud remplace l'instance sans doublon ni F5", () => {
  const env = buildAssistantSandbox();
  const turn = env.createElement("DIV");
  turn.setAttribute("data-scope-id", "turn");
  const pre = env.createElement("PRE", "=== FILE: src/hot.py ===\nX = 1\n=== END_FILE ===");
  const form = env.createElement("DIV");
  const plus = env.createElement("BUTTON", "+");
  const input = env.createElement("TEXTAREA");
  const send = env.createElement("BUTTON", "Envoyer");
  form.append(plus, input, send);
  turn.appendChild(pre);
  env.body.append(turn, form);
  env.triggerMutation();
  env.timers.splice(0).forEach((fn) => fn());

  assert.equal(env.body.querySelectorAll(".gmc-assistant-card").length, 1);
  assert.equal(env.body.querySelectorAll(".gmc-composer-quick-group").length, 1);

  env.runScript();
  assert.equal(env.body.querySelectorAll(".gmc-assistant-card").length, 1);
  assert.equal(env.body.querySelectorAll(".gmc-composer-quick-group").length, 1);
});
test("ChromeAI-Assistant : END_FILE hors des blocs et bouton Copié persistant recliquable", async () => {
  const copied = [];
  const env = buildAssistantSandbox({ copied });
  const turn = env.createElement("DIV");
  turn.setAttribute("data-scope-id", "turn");
  const pre1 = env.createElement("PRE", "=== FILE_PART: mod.py | 3/4 ===\ndef f():\n    return 1");
  const pre2 = env.createElement("PRE", "=== FILE_PART: mod.py | 4/4 ===\ndef g():\n    return 2");
  const end1 = env.createElement("P", "=== END_FILE ===");
  const end2 = env.createElement("P", "=== END_FILE ===");
  turn.append(pre1, pre2, end1, end2);
  env.body.appendChild(turn);
  env.triggerMutation();
  env.timers.splice(0).forEach((fn) => fn());

  const card = env.body.querySelector(".gmc-assistant-card");
  assert.ok(!card.classList.contains("gmc-spilled"), "Aucune fausse alerte rouge");
  assert.equal(card.querySelectorAll(".gmc-assistant-fix-btn").length, 0);
  assert.ok(end1.classList.contains("gmc-assistant-hidden"));
  assert.ok(end2.classList.contains("gmc-assistant-hidden"));

  const copyBtn = card.querySelectorAll("button").find((b) => b.textContent.includes("Copier"));
  copyBtn.click();
  await new Promise((r) => setImmediate(r));
  assert.equal(copied.length, 1);
  assert.ok(copyBtn.classList.contains("gmc-copied-btn"));
  assert.equal(copyBtn.textContent, "✅ Copié");

  copyBtn.click();
  await new Promise((r) => setImmediate(r));
  assert.equal(copied.length, 2, "Le bouton reste recliquable après le premier clic");
  assert.equal(copyBtn.textContent, "📋 Recopié !");
  env.timers.splice(0).forEach((fn) => fn());
  assert.equal(copyBtn.textContent, "✅ Copié");
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createDomEnvironment } = require("../../ChromeAI/tests/helpers/dom_stub");

const EXT_DIR = path.resolve(__dirname, "..");

/** Charge le bundle compilé dist/content.js dans une doublure DOM. */
function runAssistantBundle(setupDom) {
  const bundlePath = path.join(EXT_DIR, "dist", "content.js");
  const code = fs.readFileSync(bundlePath, "utf8");
  const dom = createDomEnvironment();
  const downloads = [];
  const captureListeners = {};
  const storage = { gmcAssistantEnabled: true };
  dom.document.addEventListener = (ev, fn, cap) => {
    if (cap) {
      captureListeners[ev] = captureListeners[ev] || [];
      captureListeners[ev].push(fn);
    }
  };
  setupDom(dom);

  const sandbox = {
    window: {
      location: { hostname: ["www", "google", "com"].join("."), href: "https://www.google.com", pathname: "/search", host: "https://www.google.com" },
      innerWidth: 1280,
      innerHeight: 800,
      getComputedStyle: () => ({ display: "flex", visibility: "visible" }),
      addEventListener() {},
      removeEventListener() {},
    },
    document: dom.document,
    navigator: { clipboard: { async writeText() {} } },
    chrome: {
      runtime: { id: "ext-id", getURL: (p) => p },
      storage: {
        local: {
          get: (_k, cb) => cb?.({ ...storage }),
          set: (obj) => Object.assign(storage, obj),
        },
        onChanged: { addListener() {} },
      },
    },
    URL: {
      createObjectURL: () => "blob:mock-svg",
      revokeObjectURL() {},
    },
    Blob: class MockBlob {
      constructor(parts) {
        this.text = parts.join("");
        downloads.push(this.text);
      }
    },
    MutationObserver: class { observe() {} disconnect() {} },
    InputEvent: class InputEvent extends Event {},
    Event,
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { dom, downloads, captureListeners };
}

test("assainissement SVG, téléchargement et file d'attente anti-écrasement", () => {
  let inputEl;
  const { dom, downloads, captureListeners } = runAssistantBundle(({ createElement, body }) => {
    const turn = createElement("DIV");
    turn.setAttribute("data-scope-id", "turn");
    const pre = createElement(
      "PRE",
      '=== FILE: tools/icon.svg ===\n<svg onload="evil()"><script>alert(1)</script><circle r="5"/></svg>\n=== END_FILE ==='
    );
    turn.appendChild(pre);
    const form = createElement("DIV");
    form.setAttribute("class", "composer-box");
    const plus = createElement("BUTTON", "+");
    plus.setAttribute("aria-label", "Ajouter");
    inputEl = createElement("TEXTAREA");
    inputEl.value = "Mon brouillon en cours";
    const send = createElement("BUTTON", "Envoyer");
    send.setAttribute("aria-label", "Envoyer");
    form.append(plus, inputEl, send);
    body.append(turn, form);
  });

  const dlBtn = dom.body.querySelector(".gmc-svg-download-btn");
  assert.ok(dlBtn, "Le bouton de téléchargement SVG doit être affiché");
  dlBtn.click();
  assert.equal(downloads.length, 1);
  assert.ok(!downloads[0].includes("<script>") && !downloads[0].includes("onload"));

  for (const fn of captureListeners.input || []) {
    fn({ type: "input", target: inputEl, isTrusted: true });
  }
  const budgetPill = dom.body.querySelector(".gmc-budget-pill");
  assert.ok(budgetPill && budgetPill.textContent.includes("tok"));
  budgetPill.click();
  assert.equal(inputEl.value, "Mon brouillon en cours");
  assert.ok(dom.body.querySelector(".gmc-prompt-queue-pill"), "La pastille de file d'attente doit protéger le brouillon");
});

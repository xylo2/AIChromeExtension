// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("../../ChromeAI/tests/helpers/vm_loader");
const { createDomEnvironment } = require("../../ChromeAI/tests/helpers/dom_stub");

const EXT_DIR = path.resolve(__dirname, "..");

test("ChromeAI-Assistant : consignes dynamiques, insertion prompt, fermeture menu et bascule OFF", async () => {
  const { document, body, createElement } = createDomEnvironment();
  let submitted = 0;
  let storageChangeCb = null;
  const docClicks = [];
  document.addEventListener = (ev, fn) => { if (ev === "click") docClicks.push(fn); };

  const composer = createElement("DIV");
  const plusBtn = createElement("BUTTON", "+");
  plusBtn.setAttribute("aria-label", "Ajouter");
  const input = createElement("TEXTAREA");
  input.id = "chat-input";
  const sendBtn = createElement("BUTTON", "Envoyer");
  sendBtn.setAttribute("aria-label", "Envoyer");
  sendBtn.addEventListener("click", () => { submitted += 1; });
  composer.append(plusBtn, input, sendBtn);
  body.appendChild(composer);
  const sandbox = {
    window: { innerHeight: 800, getComputedStyle: () => ({ display: "block", visibility: "visible" }) },
    document,
    MutationObserver: class { observe() {} disconnect() {} },
    Event: class { constructor(t) { this.type = t; } },
    InputEvent: class { constructor(t) { this.type = t; } },
    KeyboardEvent: class { constructor(t) { this.type = t; } },
    fetch: async (url) => {
      const rel = String(url).replace("chrome-extension://ext-id/", "");
      const fp = path.join(EXT_DIR, rel);
      const txt = fs.existsSync(fp) ? fs.readFileSync(fp, "utf8") : "";
      return { ok: fs.existsSync(fp), text: async () => txt, json: async () => JSON.parse(txt) };
    },
    chrome: {
      runtime: { getURL: (p) => `chrome-extension://ext-id/${p}` },
      storage: {
        local: { get: (_k, cb) => cb({ gmcAssistantEnabled: true }) },
        onChanged: { addListener(fn) { storageChangeCb = fn; } },
      },
    },
    setTimeout(fn) { fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
  };
  vm.createContext(sandbox);
  runModuleInContext(path.join(EXT_DIR, "src/content/index.ts"), sandbox);

  const expectedPrompts = JSON.parse(
    fs.readFileSync(path.join(EXT_DIR, "prompts", "index.json"), "utf8")
  );
  const consBtn = body.querySelector(".gmc-composer-consignes");
  consBtn.click();
  await new Promise((r) => setImmediate(r));
  assert.equal(body.querySelectorAll(".gmc-consignes-item").length, expectedPrompts.length);

  docClicks.forEach((fn) => fn({ target: body }));
  assert.equal(body.querySelector(".gmc-consignes-menu"), null, "Clic extérieur referme le menu");

  consBtn.click();
  await new Promise((r) => setImmediate(r));
  body.querySelectorAll(".gmc-consignes-item")[0].click();
  assert.equal(submitted, 0, "Consigne insérée sans envoi");
  assert.ok(input.value.includes("FILE_PART"));

  body.querySelector(".gmc-quick-yes-btn").click();
  assert.equal(submitted, 1, "Bouton Oui soumet le message");
  assert.ok(input.value.endsWith("Oui"));

  storageChangeCb?.({ gmcAssistantEnabled: { newValue: false } });
  assert.equal(body.querySelector(".gmc-composer-quick-group"), null, "Barre rapide retirée sur OFF");
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXT_DIR = path.resolve(__dirname, "..");
const { createDomEnvironment } = require("../../ChromeAI/tests/helpers/dom_stub");

/** Charge le bundle de l'extension dans un environnement DOM isolé. */
function runAssistantBundle(href = "https://www.google.com") {
  const bundlePath = path.join(EXT_DIR, "dist", "content.js");
  const code = fs.readFileSync(bundlePath, "utf8");
  const dom = createDomEnvironment();
  let observerCb = null;
  const downloads = [];
  const captureListeners = {};
  const storage = { gmcAssistantEnabled: true };
  const origAdd = dom.document.addEventListener.bind(dom.document);
  dom.document.addEventListener = (ev, fn, cap) => {
    if (cap) {
      captureListeners[ev] = captureListeners[ev] || [];
      captureListeners[ev].push(fn);
    }
    return origAdd(ev, fn, cap);
  };
  dom.triggerMutation = (records = []) => {
    observerCb?.(records);
  };
  const googleHost = ["www", "google", "com"].join(".");
  const sandbox = {
    window: {
      location: {
        hostname: googleHost,
        href,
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
    MutationObserver: class {
      constructor(cb) {
        observerCb = cb;
      }
      observe() {}
      disconnect() {}
    },
    navigator: { clipboard: { async writeText() {} } },
    URL: {
      createObjectURL(blob) {
        downloads.push(blob);
        return "blob:svg-1";
      },
      revokeObjectURL() {},
    },
    Blob: class {
      constructor(parts) {
        this.text = parts.join("");
      }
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
        onChanged: { addListener() {} },
      },
    },
    setTimeout(fn) {
      fn();
      return 1;
    },
    clearTimeout() {},
    clearInterval() {},
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { dom, downloads, captureListeners, storage };
}
/** Retourne les tokens purgés enregistrés dans le stockage de test. */
function readStoredPurgedTokens(storage) {
  const map = storage.gmcTokenBudgetsByConv || {};
  const firstEntry = Object.values(map)[0];
  return firstEntry?.purgedTokens || 0;
}

test("ChromeAI-Assistant : téléchargement SVG et file anti-écrasement", () => {
  const { dom, downloads, captureListeners } = runAssistantBundle();
  const { createElement } = dom;
  const turn = createElement("DIV");
  turn.setAttribute("data-scope-id", "turn");
  const svgCode = [
    "=== FILE: demo.svg ===",
    '<svg viewBox="0 0 10 10"><circle r="4"/></svg>',
    "=== END_FILE ===",
  ].join("\n");
  const codeNode = createElement("CODE", svgCode);
  const pre = createElement("PRE");
  pre.appendChild(codeNode);
  turn.appendChild(pre);

  const form = createElement("DIV");
  const plus = createElement("BUTTON", "+");
  const input = createElement("TEXTAREA");
  const send = createElement("BUTTON", "Envoyer");
  form.append(plus, input, send);
  dom.body.append(turn, form);
  dom.triggerMutation();

  const dlBtn = dom.body.querySelector(".gmc-svg-download-btn");
  assert.ok(dlBtn, "Bouton téléchargement SVG présent");
  dlBtn.click();
  assert.equal(downloads.length, 1);

  for (const fn of captureListeners.input || []) {
    fn({ isTrusted: true, target: input });
  }
  const quickBtns = dom.body.querySelectorAll(".gmc-composer-btn");
  quickBtns[0].click();
  const queuePill = dom.body.querySelector(".gmc-prompt-queue-pill");
  assert.ok(queuePill, "File d'attente active pendant la saisie");
});
test("ChromeAI-Assistant : jauge sans double comptage et pied Google ignoré", () => {
  const { dom, storage } = runAssistantBundle();
  const { createElement } = dom;
  const turn = createElement("DIV");
  turn.setAttribute("data-scope-id", "turn");
  const streamCode = createElement("CODE", "=== FILE: app.py ===\nx = 1");
  const streamPre = createElement("PRE");
  streamPre.appendChild(streamCode);
  const footerCaution = createElement("DIV", "Utilisez le code avec précaution.");
  const hiddenNoise = createElement("DIV", "token_interne_secret");
  hiddenNoise.style.display = "none";
  turn.append(streamPre, footerCaution, hiddenNoise);

  const form = createElement("DIV");
  const plus = createElement("BUTTON", "+");
  const input = createElement("TEXTAREA");
  const send = createElement("BUTTON", "Envoyer");
  form.append(plus, input, send);
  dom.body.append(turn, form);
  dom.triggerMutation();

  const midTokens = readStoredPurgedTokens(storage);
  streamCode.textContent = "=== FILE: app.py ===\nx = 1\ny = 2\n=== END_FILE ===";
  dom.triggerMutation();
  const finalTokens = readStoredPurgedTokens(storage);
  assert.ok(finalTokens >= midTokens, "Le compteur progresse sans reset");
  assert.ok(finalTokens - midTokens <= 10, "Pas de cumul des états intermédiaires");

  const copyRow = turn.querySelector(".gmc-assistant-row");
  assert.ok(
    !copyRow.textContent.includes("débordement"),
    "Le pied Google n'est pas avalé comme débordement"
  );
});

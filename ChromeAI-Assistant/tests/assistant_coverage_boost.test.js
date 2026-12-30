// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");

const EXT_DIR = path.resolve(__dirname, "..");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

/** Construit l'objet sandbox VM (window, chrome, minuteurs) pour les tests. */
function createBoostSandbox(dom, options, onMutation) {
  const localStore = new Map();
  const googleHost = ["www", "google", "com"].join(".");
  const chromeMock = options.noChromeStorage
    ? { runtime: { id: "ext-boost" } }
    : {
        runtime: { id: "ext-boost", getURL: (p) => p },
        storage: {
          local: {
            get: (k, cb) => {
              if (options.storageData) return cb?.(options.storageData);
              return cb?.({ gmcAssistantEnabled: true });
            },
            set: (obj) => {
              if (options.storageData) Object.assign(options.storageData, obj);
            },
            remove: (k) => {
              if (options.storageData) delete options.storageData[k];
            },
          },
          onChanged: { addListener() {} },
        },
      };
  return {
    window: {
      innerWidth: 1024,
      innerHeight: 768,
      location: {
        hostname: googleHost,
        host: googleHost,
        pathname: "/search",
        href: `https://${googleHost}/search?udm=50`,
      },
      localStorage: {
        getItem: (k) => (localStore.has(k) ? localStore.get(k) : null),
        setItem: (k, v) => { localStore.set(k, String(v)); },
      },
      addEventListener() {},
      removeEventListener() {},
      getComputedStyle: () => ({ display: "block", visibility: "visible" }),
    },
    document: dom.document,
    Event,
    InputEvent: class InputEvent extends Event {},
    DOMParser: class {
      parseFromString() {
        const svg = dom.createElement("svg");
        svg.nodeName = "svg";
        svg.attributes = Array.of({ name: "onload", value: "alert(1)" });
        return { documentElement: svg, querySelector: () => null };
      }
    },
    MutationObserver: class {
      constructor(cb) { onMutation(cb); }
      observe() {}
      disconnect() {}
    },
    navigator: { clipboard: { async writeText() {} } },
    URL: { createObjectURL: () => "blob:ok", revokeObjectURL() {} },
    Blob: class { constructor(p) { this.text = p.join(""); } },
    chrome: chromeMock,
    setTimeout(fn) { fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    console,
  };
}

/** Charge src/content/index.ts et quick_bar.ts dans une VM instrumentée. */
function buildBoostEnv(options = {}) {
  const dom = createDomEnvironment();
  let observerCb = null;
  const listeners = new Map();
  const origAdd = dom.document.addEventListener.bind(dom.document);
  dom.document.addEventListener = (ev, fn, cap) => {
    const list = listeners.get(ev) || Array.of();
    list.push(fn);
    listeners.set(ev, list);
    return origAdd(ev, fn, cap);
  };
  const sandbox = createBoostSandbox(dom, options, (cb) => { observerCb = cb; });
  vm.createContext(sandbox);
  const qb = runModuleInContext(
    path.join(EXT_DIR, "src/content/quick_bar.ts"),
    sandbox
  );
  if (options.loadIndex) {
    runModuleInContext(path.join(EXT_DIR, "src/content/index.ts"), sandbox);
  }
  dom.triggerMutation = () => observerCb?.(Array.of());
  return { ...dom, ...qb, listeners, win: sandbox.window, sandbox };
}
test("ChromeAI-Assistant : file prompts, Shadow DOM et jauge tokens", () => {
  const env = buildBoostEnv({ noChromeStorage: true });
  const { createElement, body, AssistantQuickBar, listeners } = env;
  const bar = new AssistantQuickBar();
  let sentCount = 0;

  const shadowHost = createElement("DIV");
  const shadowInput = createElement("DIV");
  shadowInput.setAttribute("contenteditable", "true");
  shadowInput.parentElement = shadowHost;
  shadowHost.shadowRoot = {
    querySelectorAll: (sel) =>
      sel.includes("contenteditable") ? Array.of(shadowInput) : Array.of(),
  };
  const sendBtn = createElement("BUTTON", "Envoyer");
  sendBtn.setAttribute("aria-label", "Envoyer");
  sendBtn.addEventListener("click", () => { sentCount += 1; });
  body.append(shadowHost, sendBtn);
  bar.mount();

  assert.equal(bar.chat.findChatInputElement(), shadowInput);
  bar.chat.setRawInputText(shadowInput, "Texte initial");
  assert.equal(bar.chat.getInputText(shadowInput), "Texte initial");
  for (const fn of listeners.get("keydown") || Array.of()) {
    fn({ isTrusted: true, target: shadowInput, key: "a", ctrlKey: false, metaKey: false });
  }
  assert.equal(bar.chat.insertPrompt("Prompt 1", true), true);
  assert.equal(bar.chat.insertPrompt("Prompt 2", true), true);

  const pill = body.querySelector(".gmc-prompt-queue-pill");
  assert.ok(pill);
  pill.querySelector(".gmc-queue-send").click();
  assert.equal(sentCount, 1);
  assert.equal(bar.chat.promptQueue.queue.length, 1);

  const mergeBtn = pill.querySelector(".gmc-queue-merge");
  if (mergeBtn) {
    mergeBtn.click();
    assert.ok(shadowInput.textContent.includes("Prompt 2"));
  } else {
    pill.querySelector(".gmc-queue-cancel").click();
  }
  assert.equal(bar.chat.promptQueue.queue.length, 0);

  bar.budget.recordPayload("Prompt utilisateur de test pour le calcul.");
  bar.budget.recordPurgedBlock("turn_1:src/demo.ts", 1400);
  assert.ok(bar.budget.getTotalTokens() > bar.budget.BASE_SYSTEM_OVERHEAD);

  const verifPrompt = bar.budget.buildVerificationPrompt();
  assert.ok(verifPrompt.includes("jauge"));
  bar.chat.insertPromptImmediate(verifPrompt, false);
  assert.ok(shadowInput.textContent.includes("jauge"));

  bar.budget.reset();
  assert.equal(bar.budget.state.promptTokens, 0);
  assert.equal(bar.budget.state.purgedTokens, 0);
});
test("ChromeAI-Assistant : survol SVG DOM, bouton Copier natif et promotion SPA", () => {
  const storageData = {
    gmcAssistantEnabled: true,
    gmcPendingExportTokens: { tokens: 1200, ts: Date.now() },
  };
  const env = buildBoostEnv({ loadIndex: true, storageData });
  const { createElement, body, win } = env;
  const turn = createElement("DIV");
  turn.setAttribute("data-scope-id", "turn");

  const badSvg = "<svg onload='alert(1)' href='https://evil.test' viewBox='0 0 20 20'>"
    + "<script>x()</script><rect width='10' height='10'/></svg>";
  const preSvgRow = createElement(
    "PRE",
    `=== FILE: assets/logo.svg ===\n${badSvg}\n=== END_FILE ===`
  );
  const preDelete = createElement("PRE", "=== DELETE_FILE: old/obsolete.py ===");
  const codeWrap = createElement("DIV");
  const nativeCopy = createElement("BUTTON", "Copier");
  nativeCopy.setAttribute("aria-label", "Copier");
  const preStandalone = createElement(
    "PRE",
    "<svg viewBox='0 0 16 16'><circle cx='8' cy='8' r='4'/></svg>"
  );
  codeWrap.append(nativeCopy, preStandalone);
  turn.append(preSvgRow, preDelete, codeWrap);
  body.appendChild(turn);
  env.triggerMutation();

  const dlBtn = codeWrap.querySelector(".gmc-svg-standalone-dl");
  assert.ok(dlBtn);
  dlBtn.click();

  const rows = Array.from(body.querySelectorAll(".gmc-assistant-row"));
  assert.ok(rows.length >= 2);
  const firstRow = rows.at(0);
  firstRow.dispatchEvent({ type: "mouseenter", clientX: 950, clientY: 700 });
  firstRow.dispatchEvent({ type: "mousemove", clientX: 960, clientY: 710 });
  const tip = body.querySelector(".gmc-svg-preview-tooltip");
  assert.ok(tip && tip.style.display === "flex");
  firstRow.dispatchEvent({ type: "mouseleave" });

  win.location.pathname = "/search";
  win.location.href = `https://${win.location.host}/search?q=suite-discussion`;
  env.triggerMutation();
  assert.equal(storageData.gmcPendingExportTokens, undefined);

  turn.remove();
  env.triggerMutation();
  assert.equal(body.querySelectorAll(".gmc-assistant-card").length, 0);
});

test("ChromeAI-Assistant : assainissement SVG complet et téléchargement", () => {
  const env = buildBoostEnv({ noChromeStorage: true });
  const { SvgSanitizerHelper } = runModuleInContext(
    path.join(EXT_DIR, "src/content/svg/svg_sanitizer.ts"),
    env.sandbox
  );
  for (const kind of Array.of("done", "download", "verify", "copy")) {
    assert.ok(SvgSanitizerHelper.buildIconSvg(kind));
  }
  const sanitizer = new SvgSanitizerHelper();
  const evilHost = ["evil", "example", "test"].join(".");
  const localAnchor = ["href=", '"#section"'].join("");
  const rawSvg = [
    `<svg xmlns="http://old.ns" onload="alert(1)" href="https://${evilHost}/x">`,
    "<style>@import 'x.css'; .a{fill:url(https://bad/a.png);}</style>",
    "<script>alert(2)</script><foreignObject><div/></foreignObject>",
    "<animate attributeName='href' to='https://bad'/>",
    `<a ${localAnchor}><rect width='10' height='10'/></a>`,
    "</svg>",
  ].join("");

  const clean = sanitizer.sanitizeSvgMarkup(rawSvg);
  assert.ok(clean.includes("xmlns="));
  assert.equal(clean.includes("old.ns"), false);
  assert.equal(clean.includes("onload"), false);
  assert.equal(clean.includes("<script"), false);
  assert.equal(clean.includes(evilHost), false);
  assert.ok(clean.includes(localAnchor));

  assert.equal(sanitizer.sanitizeCssBlock(""), "");
  assert.equal(sanitizer.extractSvgMarkup("texte sans svg"), "");
  assert.equal(sanitizer.extractSvgMarkup("<svg>non ferme"), "");
  assert.equal(sanitizer.normalizeDownloadFilename("docs/icon.png | 1/1"), "icon.svg");
  assert.equal(sanitizer.normalizeDownloadFilename(""), "image.svg");
  assert.equal(sanitizer.downloadSvg("pas un svg", "test.svg"), false);
  assert.equal(sanitizer.downloadSvg(rawSvg, "docs/schema.svg"), true);
});

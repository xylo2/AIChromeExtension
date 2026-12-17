// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("FileRequestDetectorManager détecte les listes à puces Google AI Mode et affiche les noms (3.36, 3.37)", () => {
  const { document, body, createElement } = createDomEnvironment();

  const outerTurn = createElement("DIV");
  outerTurn.className = "mZJni";

  const leafTurn = createElement(
    "DIV",
    "Peux-tu envoyer AnonVault/TODO.md et ../DesktopAppKit/widgets.py ?"
  );
  leafTurn.className = "pWvJNd";
  leafTurn.append(
    createElement("CODE", "INSTRUCTIONS_IA.md"),
    createElement("CODE", "AnonVault/TODO.md"),
    createElement("CODE", "../DesktopAppKit/widgets.py")
  );

  const trailingFooterLeaf = createElement("DIV", "Sources et références associées");
  trailingFooterLeaf.className = "pWvJNd";

  outerTurn.append(leafTurn, trailingFooterLeaf);
  body.appendChild(outerTurn);

  const sandbox = { window: {}, document };
  vm.createContext(sandbox);

  const { FileRequestDetectorManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/parser/file_request_detector.ts"),
    sandbox
  );

  const mgr = new FileRequestDetectorManager(
    {},
    (_msg, cb) => cb({
      ok: true,
      found_paths: ["AnonVault/TODO.md", "DesktopAppKit/widgets.py"],
      related_test_paths: [],
      missing_paths: []
    }),
    null,
    () => "AnonVault"
  );

  const pickedTurn = mgr.findLastAssistantTurn();
  assert.equal(pickedTurn, leafTurn);
  assert.deepEqual(
    Array.from(mgr.extractCandidatePaths(pickedTurn)),
    ["AnonVault/TODO.md", "../DesktopAppKit/widgets.py"]
  );

  mgr.scanLastTurn(true);
  assert.ok(mgr.barEl);
  assert.match(mgr.barEl.querySelector(".gmc-file-req-info").textContent, /TODO\.md, widgets\.py/);
});

test("Découpage multi-lots Google AI, bascule inter-projet et anti-brouillon fantôme (3.37, 3.45)", async () => {
  const { document, body, createElement } = createDomEnvironment();
  const timers = [], injectedScripts = [], dropped = [], insertedPrompts = [];
  let submitClicks = 0, activeProj = "tools", switchedTo = "";
  const googleHost = ["www", "google", "com"].join(".");

  const sandbox = {
    globalThis: {},
    Event: class E { constructor(t) { this.type = t; } },
    InputEvent: class I { constructor(t) { this.type = t; } },
    window: {
      location: { hostname: googleHost, href: "https://" + googleHost + "/search?udm=50" },
      getComputedStyle: () => ({ display: "block", visibility: "visible" }),
      innerHeight: 800
    },
    document,
    chrome: {
      tabs: { query: async () => [{ id: 7 }] },
      scripting: {
        executeScript: async (o) => { if (o.files) injectedScripts.push(...o.files); },
        insertCSS: async () => {}
      }
    },
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {}
  };
  vm.createContext(sandbox);

  const { NativeHostClient } = runModuleInContext(path.join(EXTENSION_DIR, "src/background/native_host.ts"), sandbox);
  const { FloatingBarUiHelper } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/ui/floating_bar_ui.ts"), sandbox);
  const { ExportMenuManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/export/export_menu.ts"), sandbox);
  const { ExportChunkSenderManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/export/export_chunk_sender.ts"), sandbox);
  const { ChatInjector } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/composer/chat_injector.ts"), sandbox);
  const { FileRequestDetectorManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/parser/file_request_detector.ts"), sandbox);

  const detachedBar = createElement("DIV");
  detachedBar.isConnected = false;
  detachedBar.parentElement = null;
  FloatingBarUiHelper.ensureBarAttached(detachedBar);
  assert.equal(detachedBar.isConnected && body.contains(detachedBar), true);

  await new NativeHostClient("com.watch_clipboard.host", "C:\\git").reinjectContentScripts();
  assert.deepEqual(injectedScripts, ["dist/content.js"]);

  const expMenu = new ExportMenuManager();
  assert.equal(expMenu.isDeepSeekHost(), false);
  assert.equal(expMenu.getSafeChunkTokenLimit(), 180000);

  const bigGoogleExport = Array.from(
    { length: 3 },
    (_, i) => `=== FILE: mod_${i}.py ===\n${"x".repeat(400000)}\n`
  ).join("");
  const sender = new ExportChunkSenderManager({
    chatInjector: {
      dropFile(name, content) { dropped.push({ name, content }); },
      insertPrompt(txt, opts) { insertedPrompts.push({ txt, opts }); return true; },
      findChatInputElement: () => null
    },
    exportMenu: expMenu,
    tokenBudget: null,
    sendBgMessage() {},
    setBtnState() {},
    exportBtn: createElement("BUTTON"),
    getWatcherState: () => ({ running: true }),
    isRuntimeAlive: () => true,
    onUpdate() {}
  });
  sender.handleExportResponse(
    { ok: true, filename: "tools_export.txt", content: bigGoogleExport, file_count: 3, estimated_tokens: 300000 },
    "full",
    []
  );
  assert.equal(dropped.length === 1 && sender.pendingChunks.length === 2, true);
  assert.match(insertedPrompts.at(0).txt, /Lot 1\/3 reçu/);

  const ackTurn = createElement("DIV", "Lot 1/3 reçu");
  ackTurn.className = "ds-markdown";
  body.appendChild(ackTurn);
  sender.checkAutoNextChunk();
  assert.equal(sender.lastAckedPart, 1);
  if (timers.length > 0) timers.at(-1).fn();
  assert.equal(dropped.length, 2);
  ackTurn.remove();

  const turnCross = createElement("DIV", "Peux-tu envoyer src/vault_core.py ?");
  turnCross.setAttribute("data-aim-turn", "1");
  turnCross.appendChild(createElement("CODE", "src/vault_core.py"));
  body.appendChild(turnCross);

  const det = new FileRequestDetectorManager(
    { dropFile: () => true },
    (_m, cb) => cb({
      ok: true,
      found_paths: ["AnonVault/src/vault_core.py"],
      related_test_paths: [],
      missing_paths: [],
      suggested_project: "AnonVault"
    }),
    null,
    () => activeProj,
    (p) => { switchedTo = p; activeProj = p; }
  );
  det.scanLastTurn(true);
  const switchBtn = det.barEl.querySelector(".gmc-file-req-switch-btn");
  assert.ok(switchBtn);
  switchBtn.click();
  assert.equal(switchedTo, "AnonVault");
  assert.equal(det.lastSignature, "");
  turnCross.remove();

  const injector = new ChatInjector();
  const inputEl = createElement("DIV");
  injector.findChatInputElement = () => inputEl;
  injector.findSubmitButton = () => ({ click() { submitClicks += 1; } });
  injector.isAttachmentReady = () => false;

  const sentTurn = createElement("DIV", "Fichier joint (`tools_export_part1_of_3.txt` — Lot 1/3)");
  sentTurn.setAttribute("data-aim-turn", "2");
  body.appendChild(sentTurn);
  assert.equal(
    injector.restoreClearedPromptIfNeeded(inputEl, "Fichier joint (`tools_export_part1_of_3.txt` — Lot 1/3)"),
    true
  );
  assert.equal(inputEl.textContent, "");
  sentTurn.remove();

  inputEl.textContent = "Fichier joint";
  timers.length = 0;
  injector.waitAndSubmit(inputEl, 100, 300, "missing_export.txt", "Fichier joint");
  for (let s = 0; s < 3 && timers.length > 0; s += 1) timers.pop().fn();
  assert.equal(submitClicks, 0);
});

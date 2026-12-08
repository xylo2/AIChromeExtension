// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("FileRequestDetectorManager détecte les listes à puces Google AI Mode et affiche les noms (3.36, 3.37)", () => {
  const makeNode = (tag, text = "") => ({
    tagName: tag.toUpperCase(),
    textContent: text,
    children: [],
    parentNode: null,
    nextSibling: null,
    isConnected: true,
    className: "",
    title: "",
    closest() { return null; },
    contains(other) { return this.children.includes(other); },
    querySelectorAll(sel) {
      if (sel === "code") return this.children.filter((c) => c.tagName === "CODE");
      return [];
    },
    insertBefore(node, ref) {
      node.parentNode = this;
      const idx = this.children.indexOf(ref);
      if (idx >= 0) this.children.splice(idx, 0, node);
      else this.children.push(node);
      return node;
    },
    appendChild(node) { node.parentNode = this; this.children.push(node); return node; },
    addEventListener() {},
    remove() { this.isConnected = false; }
  });

  const outerTurn = makeNode("DIV");
  const leafTurn = makeNode("DIV", "Peux-tu envoyer AnonVault/TODO.md et ../DesktopAppKit/widgets.py ?");
  leafTurn.children.push(
    makeNode("CODE", "INSTRUCTIONS_IA.md"),
    makeNode("CODE", "AnonVault/TODO.md"),
    makeNode("CODE", "../DesktopAppKit/widgets.py")
  );
  const trailingFooterLeaf = makeNode("DIV", "Sources et références associées");
  outerTurn.appendChild(leafTurn);
  outerTurn.appendChild(trailingFooterLeaf);

  const sandbox = {
    window: {},
    document: {
      createElement: makeNode,
      createTextNode: (t) => ({ textContent: t }),
      querySelectorAll(sel) {
        if (sel.includes(".pWvJNd")) return [leafTurn, trailingFooterLeaf];
        if (sel.includes(".mZJni")) return [outerTurn];
        return [];
      }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "file_request_detector.js"), "utf8"), sandbox);

  const mgr = new sandbox.window.GmcFileRequestDetectorManager({}, (_msg, cb) => {
    cb({
      ok: true,
      found_paths: ["AnonVault/TODO.md", "DesktopAppKit/widgets.py"],
      related_test_paths: [],
      missing_paths: []
    });
  }, null, () => "AnonVault");

  const pickedTurn = mgr.findLastAssistantTurn();
  assert.equal(pickedTurn, leafTurn);
  const cands = Array.from(mgr.extractCandidatePaths(pickedTurn));
  assert.deepEqual(cands, ["AnonVault/TODO.md", "../DesktopAppKit/widgets.py"]);
  mgr.scanLastTurn(true);
  assert.ok(mgr.barEl);
  assert.match(mgr.barEl.children.at(0).textContent, /TODO\.md, widgets\.py/);
});
test("Découpage multi-lots Google AI, rattachement barre SPA et anti-brouillon fantôme (3.37)", async () => {
  const timers = [];
  const injectedScripts = [];
  const dropped = [];
  const insertedPrompts = [];
  let submitClicks = 0;
  let historyTurns = [];
  const bodyChildren = [];

  const googleHost = ["www", "google", "com"].join(".");
  const sandbox = {
    globalThis: {},
    window: {
      location: { hostname: googleHost, href: "https://" + googleHost + "/search?udm=50" },
      getComputedStyle: () => ({ display: "block", visibility: "visible" }),
      innerHeight: 800
    },
    document: {
      addEventListener() {},
      querySelector: () => null,
      querySelectorAll(sel) {
        if (sel.includes("[data-aim-turn]") || sel.includes(".ds-markdown")) return historyTurns;
        return [];
      },
      body: {
        appendChild(el) {
          el.parentElement = this;
          el.isConnected = true;
          if (!bodyChildren.includes(el)) bodyChildren.push(el);
        }
      }
    },
    chrome: {
      tabs: { query: async () => [{ id: 7 }] },
      scripting: {
        executeScript: async (opts) => { if (opts.files) injectedScripts.push(...opts.files); },
        insertCSS: async () => {}
      }
    },
    Event: class FakeEvent { constructor(t) { this.type = t; } },
    InputEvent: class FakeInputEvent { constructor(t) { this.type = t; } },
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["bg_native_helper.js", "floating_bar_ui.js", "export_prompt_helper.js", "export_menu.js", "export_chunk_sender.js", "prompt_queue_ui.js", "file_attacher.js", "chat_injector.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf8"), sandbox);
  }

  const detachedBar = { isConnected: false, parentElement: null };
  sandbox.window.GmcFloatingBarUiHelper.ensureBarAttached(detachedBar);
  assert.equal(detachedBar.isConnected, true);
  assert.equal(bodyChildren.includes(detachedBar), true);

  const bgHelper = new sandbox.globalThis.GmcBgNativeHelper("com.watch_clipboard.host", "C:\\git");
  await bgHelper.reinjectContentScripts();
  assert.ok(injectedScripts.includes("file_request_detector.js"));

  const expMenu = new sandbox.window.GmcExportMenuManager();
  assert.equal(expMenu.isDeepSeekHost(), false);
  assert.equal(expMenu.getSafeChunkTokenLimit(), 180000);
  const skeleton90k = `=== FILE: mod_a.py ===\n${"x".repeat(360000)}\n=== FILE: mod_b.py ===\n${"y".repeat(4000)}\n`;
  assert.equal(expMenu.splitExportIntoChunks(skeleton90k, "tools_skeleton_export.txt").length, 1);

  const bigGoogleExport = Array.from({ length: 3 }, (_, idx) => `=== FILE: mod_${idx}.py ===\n${"x".repeat(400000)}\n`).join("");
  const sender = new sandbox.window.GmcExportChunkSenderManager({
    chatInjector: {
      dropFile(name, content) { dropped.push({ name, content }); },
      insertPrompt(txt, opts) { insertedPrompts.push({ txt, opts }); return true; },
      findChatInputElement: () => null
    },
    exportMenu: expMenu,
    tokenBudget: null,
    sendBgMessage() {},
    setBtnState() {},
    exportBtn: { disabled: false, title: "" },
    getWatcherState: () => ({ running: true }),
    isRuntimeAlive: () => true,
    onUpdate() {}
  });
  sender.handleExportResponse({ ok: true, filename: "tools_export.txt", content: bigGoogleExport, file_count: 3, estimated_tokens: 300000 }, "full", []);
  assert.equal(dropped.length, 1);
  assert.equal(sender.pendingChunks.length, 2);
  assert.match(insertedPrompts.at(0).txt, /Lot 1\/3 reçu/);

  historyTurns = [{ textContent: "Lot 1/3 reçu" }];
  sender.checkAutoNextChunk();
  assert.equal(sender.lastAckedPart, 1);
  if (timers.length > 0) timers.at(-1).fn();
  assert.equal(dropped.length, 2);

  const injector = new sandbox.window.GmcChatInjector();
  const inputEl = { tagName: "DIV", isConnected: true, textContent: "", getBoundingClientRect: () => ({ width: 400, height: 40, top: 600 }), focus() {}, dispatchEvent() {} };
  injector.findChatInputElement = () => inputEl;
  injector.findSubmitButton = () => ({ click() { submitClicks += 1; } });
  injector.isAttachmentReady = () => false;
  historyTurns = [{ textContent: "Fichier joint (`tools_export_part1_of_3.txt` — Lot 1/3)" }];
  assert.equal(injector.restoreClearedPromptIfNeeded(inputEl, "Fichier joint (`tools_export_part1_of_3.txt` — Lot 1/3)"), true);
  assert.equal(inputEl.textContent, "");

  historyTurns = [];
  inputEl.textContent = "Fichier joint";
  timers.length = 0;
  injector.waitAndSubmit(inputEl, 100, 300, "missing_export.txt", "Fichier joint");
  for (let step = 0; step < 3 && timers.length > 0; step += 1) {
    const lastTimer = timers.pop();
    lastTimer.fn();
  }
  assert.equal(submitClicks, 0);
});

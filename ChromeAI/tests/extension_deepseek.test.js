// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("ChromeAI supporte deepseek.com et les lots <= 22k", () => {
  const dsRoot = ["deepseek", "com"].join(".");
  const dsHost = "chat." + dsRoot;
  const dsOrigin = "https://" + dsHost;
  const storageData = {};
  const queriedTabUrls = [];

  const makeEl = (tag, attrs = {}) => ({
    tagName: tag, attrs, dataset: {}, textContent: "", value: "",
    selectionStart: 0, selectionEnd: 0, isConnected: true,
    disabled: false, readOnly: false, className: attrs.cls || "",
    parentElement: null, children: [], style: {}, listeners: {},
    classList: {
      add() {}, remove() {}, toggle() {},
      contains() { return false; }
    },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k] || null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    getBoundingClientRect: () => ({ width: 400, height: 60, top: 650 }),
    focus() {}, dispatchEvent() {},
    click() { this.clicked = true; },
    append(...items) {
      for (const n of items) {
        n.parentElement = this;
        this.children.push(n);
      }
    },
    appendChild(n) {
      n.parentElement = this;
      this.children.push(n);
      return n;
    },
    insertBefore(n) {
      n.parentElement = this;
      this.children.push(n);
      return n;
    },
    matches(sel) {
      const isMd = sel.includes(".ds-markdown")
        && this.className.includes("ds-markdown");
      const isMsg = sel.includes(".ds-message")
        && this.className.includes("ds-message");
      return isMd || isMsg;
    },
    closest(sel) {
      if (
        sel.includes(".md-code-block")
        && this.className.includes("md-code-block")
      ) return this;
      if (
        sel.includes(".ds-markdown")
        && this.className.includes("ds-markdown")
      ) return this;
      return this.parentElement ? this.parentElement.closest(sel) : null;
    },
    querySelector: () => null,
    querySelectorAll(sel) {
      if (sel === "pre") {
        return this.children.filter((c) => c.tagName === "PRE");
      }
      if (sel.includes(".ds-markdown")) {
        return this.children.filter(
          (c) => c.className.includes("ds-markdown")
        );
      }
      if (sel.includes(".ds-file-card")) {
        return this.children.filter(
          (c) => c.className.includes("ds-file-card")
        );
      }
      if (sel.includes("role='button'")) {
        return this.children.filter((c) => c.attrs?.role === "button");
      }
      return [];
    }
  });
  const dsTurn = makeEl("DIV", { cls: "ds-markdown" });
  dsTurn.textContent = "x".repeat(400);
  const dsCodeBlock = makeEl("DIV", { cls: "md-code-block" });
  dsCodeBlock.appendChild(makeEl("PRE"));
  dsTurn.appendChild(dsCodeBlock);
  const chatInput = makeEl("TEXTAREA", { id: "chat-input" });
  const fileCard = makeEl("DIV", { cls: "ds-file-card" });
  const sendBtn = makeEl("DIV", {
    cls: "ds-icon-button", role: "button"
  });
  sendBtn.querySelector = (s) => (s === "svg" ? {} : null);
  const composerBox = makeEl("DIV");
  composerBox.append(chatInput, fileCard, sendBtn);
  const sandbox = {
    URL, globalThis: {},
    window: {
      innerHeight: 800,
      location: {
        hostname: dsHost, href: dsOrigin + "/a/chat/s/thread-99"
      },
      addEventListener() {},
      getComputedStyle: () => ({
        display: "block", visibility: "visible"
      })
    },
    document: {
      hidden: false, body: makeEl("BODY"), createElement: makeEl,
      addEventListener() {}, querySelector: () => null,
      querySelectorAll(sel) {
        if (sel === "textarea#chat-input") return [chatInput];
        if (sel.includes(".ds-markdown")) return [dsTurn];
        if (sel.includes("role='button'")) return [sendBtn];
        return [];
      }
    },
    Event: class FakeEvent { constructor(t) { this.type = t; } },
    KeyboardEvent: class FakeKey { constructor(t) { this.type = t; } },
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout: () => 1, clearTimeout() {},
    setInterval: () => 1, clearInterval() {},
    chrome: {
      runtime: {
        id: "ext-ds", lastError: null,
        onMessage: { addListener() {} }, sendMessage() {}
      },
      tabs: {
        query: async (q) => {
          queriedTabUrls.push(...(q.url || []));
          return [];
        }
      },
      scripting: {},
      storage: {
        onChanged: { addListener() {} },
        local: {
          get: (_k, cb) => cb?.({ ...storageData }),
          set: (o) => Object.assign(storageData, o),
          remove() {}
        }
      }
    }
  };
  vm.createContext(sandbox);
  const mods = [
    "spill_heuristics.js", "spill_detector.js", "file_attacher.js",
    "chat_injector.js", "token_budget_storage.js", "token_budget.js",
    "composer_ui.js", "export_prompt_helper.js", "export_menu.js",
    "git_push_ui_helper.js", "git_commit_ui.js", "git_scan_ui_helper.js",
    "git_panel.js", "svg_sanitizer.js", "svg_preview.js",
    "suite_banner.js", "suite_prompt_detector.js", "block_verifier.js",
    "block_controls_ui.js", "turn_compactor.js", "turn_group_renderer.js",
    "block_purge_helper.js", "block_manager.js", "test_panel.js",
    "test_actions_helper.js", "test_runner_launcher.js",
    "test_actions.js", "content_events.js", "content_runtime_handlers.js",
    "content_bootstrap.js", "content.js", "bg_tab_reinjector.js",
    "bg_native_helper.js"
  ];
  for (const mod of mods) {
    const src = fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8");
    vm.runInContext(src, sandbox);
  }
  assert.equal(sandbox.window.__gmcInitialized, true);
  const injector = new sandbox.window.GmcChatInjector();
  assert.equal(injector.findChatInputElement(), chatInput);
  assert.equal(injector.countAttachmentChips(composerBox), 1);
  assert.equal(injector.insertPrompt("Bonjour DeepSeek", false), true);
  assert.equal(chatInput.value, "Bonjour DeepSeek");
  assert.equal(injector.submitChatBox(chatInput), true);
  assert.equal(sendBtn.clicked, true);
  const menu = new sandbox.window.GmcExportMenuManager();
  assert.equal(menu.isDeepSeekHost(), true);
  const bigExport = Array.from(
    { length: 3 },
    (_, i) => `=== FILE: mod${i}.py ===\n${"a".repeat(48000)}\n`
  ).join("");
  const chunks = menu.splitExportIntoChunks(
    bigExport, "tools_export.txt", 22000
  );
  assert.equal(chunks.length, 3);
  const firstChunk = chunks.at(0);
  const lastChunk = chunks.at(2);
  assert.equal(firstChunk.filename, "tools_export_part1_of_3.txt");
  const p1 = menu.buildExportPrompt(
    "full", firstChunk.filename, 1, firstChunk.tokens, [], firstChunk
  );
  const p3 = menu.buildExportPrompt(
    "full", lastChunk.filename, 1, lastChunk.tokens, [], lastChunk
  );
  assert.ok(p1.includes("Lot 1/3 reçu"));
  assert.ok(p3.includes("100 % du projet"));
  const helper = new sandbox.globalThis.GmcBgNativeHelper(
    "com.watch_clipboard.host", "C:\\git"
  );
  helper.reinjectContentScripts();
  assert.ok(queriedTabUrls.some((u) => u.includes(dsRoot)));
});

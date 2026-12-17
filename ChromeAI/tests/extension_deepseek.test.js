// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("ChromeAI supporte deepseek.com et les lots <= 22k", async () => {
  const { document, body, createElement } = createDomEnvironment();
  const dsRoot = ["deepseek", "com"].join(".");
  const dsHost = "chat." + dsRoot;
  const dsOrigin = "https://" + dsHost;
  const storageData = {};
  const queriedTabUrls = [];

  const dsTurn = createElement("DIV", "x".repeat(400));
  dsTurn.className = "ds-markdown";

  const dsCodeBlock = createElement("DIV");
  dsCodeBlock.className = "md-code-block";
  dsCodeBlock.appendChild(createElement("PRE"));
  dsTurn.appendChild(dsCodeBlock);

  const chatInput = createElement("TEXTAREA");
  chatInput.id = "chat-input";

  const fileCard = createElement("DIV");
  fileCard.className = "ds-file-card";

  const sendBtn = createElement("DIV");
  sendBtn.className = "ds-icon-button";
  sendBtn.setAttribute("role", "button");
  sendBtn.appendChild(createElement("SVG"));

  const composerBox = createElement("DIV");
  composerBox.append(chatInput, fileCard, sendBtn);
  body.append(dsTurn, composerBox);

  const sandbox = {
    URL,
    globalThis: {},
    window: {
      innerHeight: 800,
      location: { hostname: dsHost, href: dsOrigin + "/a/chat/s/thread-99" },
      addEventListener() {},
      getComputedStyle: () => ({ display: "block", visibility: "visible" })
    },
    document,
    Event: class FakeEvent { constructor(t) { this.type = t; } },
    InputEvent: class FakeInputEvent { constructor(t) { this.type = t; } },
    KeyboardEvent: class FakeKey { constructor(t) { this.type = t; } },
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    chrome: {
      runtime: {
        id: "ext-ds", lastError: null,
        onMessage: { addListener() {} }, sendMessage() {}
      },
      tabs: { query: async (q) => { queriedTabUrls.push(...(q.url || [])); return []; } },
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
  runModuleInContext(path.join(EXTENSION_DIR, "src/content/index.ts"), sandbox);
  const { ChatInjector } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/composer/chat_injector.ts"),
    sandbox
  );
  const { ExportMenuManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/export/export_menu.ts"),
    sandbox
  );
  const { NativeHostClient } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/background/native_host.ts"),
    sandbox
  );

  assert.equal(sandbox.window.__gmcInitialized, true);

  const injector = new ChatInjector();
  assert.equal(injector.findChatInputElement(), chatInput);
  assert.equal(injector.countAttachmentChips(composerBox), 1);
  assert.equal(injector.insertPrompt("Bonjour DeepSeek", false), true);
  assert.equal(chatInput.value, "Bonjour DeepSeek");

  let clicked = false;
  sendBtn.addEventListener("click", () => { clicked = true; });
  assert.equal(injector.submitChatBox(chatInput), true);
  assert.equal(clicked, true);

  const menu = new ExportMenuManager();
  assert.equal(menu.isDeepSeekHost(), true);

  const bigExport = Array.from(
    { length: 3 },
    (_, i) => `=== FILE: mod${i}.py ===\n${"a".repeat(48000)}\n`
  ).join("");
  const chunks = menu.splitExportIntoChunks(bigExport, "tools_export.txt", 22000);
  assert.equal(chunks.length, 3);
  assert.equal(chunks.at(0).filename, "tools_export_part1_of_3.txt");

  const p1 = menu.buildExportPrompt(
    "full", chunks.at(0).filename, 1, chunks.at(0).tokens, [], chunks.at(0)
  );
  const p3 = menu.buildExportPrompt(
    "full", chunks.at(2).filename, 1, chunks.at(2).tokens, [], chunks.at(2)
  );
  assert.ok(p1.includes("Lot 1/3 reçu"));
  assert.ok(p3.includes("100 % du projet"));

  const helper = new NativeHostClient("com.watch_clipboard.host", "C:\\git");
  await helper.reinjectContentScripts();
  assert.ok(queriedTabUrls.some((u) => u.includes(dsRoot)));
});

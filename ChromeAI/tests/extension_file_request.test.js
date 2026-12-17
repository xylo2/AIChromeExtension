// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("FileRequestDetectorManager détecte les chemins cités et dépose le bundle", () => {
  const { document, body, createElement } = createDomEnvironment();
  const dropped = [];
  const sentMsgs = [];

  const preIgnored = createElement("PRE");
  preIgnored.appendChild(createElement("CODE", "ignored_inside_pre.py"));

  const turnEl = createElement(
    "DIV",
    "Peux-tu fournir ChromeAI/bg_routes.js et file_reader_api.py ?"
  );
  turnEl.setAttribute("data-scope-id", "turn");
  turnEl.append(
    createElement("CODE", "ChromeAI/bg_routes.js"),
    createElement("CODE", "file_reader_api.py"),
    preIgnored
  );
  body.appendChild(turnEl);

  const sandbox = {
    window: {},
    document,
    setTimeout(fn) { fn(); return 1; },
    clearTimeout() {}
  };
  vm.createContext(sandbox);

  const { FileRequestDetectorManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/parser/file_request_detector.ts"),
    sandbox
  );

  const fakeChat = {
    dropFile(name, content, autoSubmit) {
      dropped.push({ name, content, autoSubmit });
      return true;
    }
  };
  const sendBg = (msg, cb) => {
    sentMsgs.push(msg);
    cb({
      ok: true,
      filename: "requested_files.txt",
      found_paths: [
        "tools/ChromeAI/bg_routes.js",
        "tools/watch_clipboard/clipboard_watcher/file_reader_api.py"
      ],
      related_test_paths: ["tools/watch_clipboard/tests/test_file_reader_api.py"],
      file_count: msg.includeTests ? 3 : 2,
      content: "--- tools/ChromeAI/bg_routes.js ---\nclass BgMessageRouter {}\n"
    });
  };

  const mgr = new FileRequestDetectorManager(fakeChat, sendBg, null, () => "tools");
  const extracted = Array.from(mgr.extractCandidatePaths(turnEl));
  assert.deepEqual(extracted, ["ChromeAI/bg_routes.js", "file_reader_api.py"]);

  mgr.scanLastTurn(true);
  assert.equal(sentMsgs.length, 1);
  assert.equal(sentMsgs.at(0).type, "RESOLVE_REQUESTED_FILES");
  assert.ok(mgr.barEl);

  const checkbox = mgr.barEl.querySelector("input");
  const attachBtn = mgr.barEl.querySelector(".gmc-file-req-btn");
  assert.equal(attachBtn.textContent, "📎 Joindre 2 fichier(s)");

  checkbox.checked = true;
  checkbox.dispatchEvent({ type: "change" });
  assert.equal(attachBtn.textContent, "📎 Joindre 3 fichier(s)");

  attachBtn.click();
  assert.equal(dropped.length, 1);
  assert.equal(dropped.at(0).name, "requested_files.txt");
  assert.equal(dropped.at(0).autoSubmit, false);
  assert.equal(sentMsgs.at(-1).includeTests, true);
});

test("ChatFileAttacher vérifie la vignette, exempte .gmc-file-req-bar du bouclier et bascule sur le presse-papiers si rejeté", async () => {
  const { document, body, createElement } = createDomEnvironment();
  const copiedTexts = [];
  const statusLabels = [];
  let lazyInput = null;
  let plusClicked = 0;

  const plusBtn = createElement("BUTTON", "+");
  plusBtn.setAttribute("aria-label", "Ajouter un fichier");
  plusBtn.addEventListener("click", () => {
    plusClicked += 1;
    lazyInput = createElement("INPUT");
    lazyInput.type = "file";
  });

  const composerEl = createElement("DIV");
  const inputEl = createElement("DIV");
  composerEl.append(inputEl, plusBtn);
  body.appendChild(composerEl);

  const sandbox = {
    window: {},
    document,
    navigator: { clipboard: { writeText: async (t) => { copiedTexts.push(t); } } },
    File: class FakeFile { constructor(parts, name) { this.parts = parts; this.name = name; } },
    DataTransfer: class FakeDT {
      constructor() {
        this.files = [];
        this.items = { add: (f) => this.files.push(f) };
      }
    },
    DragEvent: class FakeDrag { constructor(t) { this.type = t; } },
    Event: class FakeEv { constructor(t) { this.type = t; } },
    setTimeout(fn, ms) { if (ms < 1000) fn(); return 1; },
    clearTimeout() {}
  };
  vm.createContext(sandbox);

  const { ChatFileAttacher } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/composer/file_attacher.ts"),
    sandbox
  );
  const { FileRequestDetectorManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/parser/file_request_detector.ts"),
    sandbox
  );

  const fakeInjector = {
    findChatInputElement: () => inputEl,
    isInsideHistoryTurn: () => false,
    queryDeepAll(sel) {
      if (sel === 'input[type="file"]') return lazyInput ? [lazyInput] : [];
      if (sel.includes("button")) return [plusBtn];
      return [];
    }
  };

  const attacher = new ChatFileAttacher(fakeInjector);
  const reqBar = createElement("DIV");
  reqBar.className = "gmc-file-req-bar";
  const reqBarBtn = createElement("BUTTON", "📎 Joindre 2 fichier(s)");
  reqBar.appendChild(reqBarBtn);
  assert.equal(attacher.isAttachOrPlusButton(reqBarBtn), false);

  const ok = await attacher.dropFileVerified("requested_files.txt", "contenu test");
  assert.equal(plusClicked, 1);
  assert.equal(ok, false);

  const btn = {
    _txt: "📎 Joindre 1 fichier(s)",
    disabled: false,
    get textContent() { return this._txt; },
    set textContent(v) { this._txt = v; statusLabels.push(v); }
  };

  const det = new FileRequestDetectorManager(
    { attacher },
    (_msg, cb) => cb({ ok: true, filename: "requested_files.txt", file_count: 1, content: "contenu test" }),
    null,
    () => "tools"
  );
  det.attachResolvedBundle(["a.py"], false, btn);
  await new Promise((r) => setImmediate(r));

  assert.equal(copiedTexts.at(0), "contenu test");
  assert.ok(statusLabels.includes("⚠️ Copié (Ctrl+V pour coller)"));
});
test("FileRequestDetectorManager exclut les blocs déjà fournis, ré-injecte après re-rendu DOM et supprime après envoi", () => {
  const { document, body, createElement } = createDomEnvironment();

  const preProvided = createElement(
    "PRE",
    "=== FILE_PART: tools/ChromeAI/already_sent.js | 1/2 ===\nconst x = 1;\n"
  );
  const turnEl = createElement(
    "DIV",
    "J'ai livré already_sent.js, merci de fournir a.py b.py c.py d.py e.py\n"
      + "=== FILE_PART: tools/ChromeAI/already_sent.js | 1/2 ==="
  );
  turnEl.tagName = "MODEL-RESPONSE";
  turnEl.appendChild(preProvided);
  for (const name of [
    "already_sent.js", "tools/ChromeAI/already_sent.js",
    "a.py", "b.py", "c.py", "d.py", "e.py"
  ]) {
    turnEl.appendChild(createElement("CODE", name));
  }
  body.appendChild(turnEl);

  const sandbox = {
    window: {},
    document,
    setTimeout(fn) { fn(); return 1; },
    clearTimeout() {}
  };
  vm.createContext(sandbox);

  const { FileRequestDetectorManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/parser/file_request_detector.ts"),
    sandbox
  );

  let resolveCalls = 0;
  const mgr = new FileRequestDetectorManager(
    { dropFile: () => true },
    (_msg, cb) => {
      resolveCalls += 1;
      cb({
        ok: true,
        found_paths: ["a.py", "b.py", "c.py", "d.py", "e.py"],
        related_test_paths: [],
        missing_paths: []
      });
    },
    null,
    () => "tools"
  );

  const cands = mgr.extractCandidatePaths(turnEl);
  assert.deepEqual(Array.from(cands), ["a.py", "b.py", "c.py", "d.py", "e.py"]);

  mgr.scanLastTurn(true);
  assert.equal(mgr.barEl.parentElement, turnEl);
  assert.equal(
    mgr.barEl.querySelector(".gmc-file-req-info").textContent,
    "📄 a.py, b.py, c.py, d.py, e.py"
  );

  mgr.barEl.isConnected = false;
  mgr.scanLastTurn(true);
  assert.equal(resolveCalls, 2);
  assert.equal(mgr.barEl.isConnected, true);

  mgr.clearBar(true);
  assert.equal(mgr.barEl, null);
  mgr.scanLastTurn(true);
  assert.equal(resolveCalls, 2);
  assert.equal(mgr.barEl, null);
  turnEl.remove();
});

test("FileRequestDetectorManager détecte les puces variées, exclut les blocs purgés (3.46) et attend la fin de rédaction (2,5 s)", () => {
  const { document, body, createElement } = createDomEnvironment();
  const scheduled = [];
  let clearedCount = 0;
  let resolveCalls = 0;

  const purgedPre = createElement(
    "PRE",
    "tools/ChromeAI/already_purged.js — Contenu copié et purgé"
  );
  purgedPre.setAttribute("data-gmc-purged", "true");

  const mainRow = createElement("DIV");
  mainRow.className = "gmc-placeholder-main";
  mainRow.appendChild(
    createElement("SPAN", "✅ tools/ChromeAI/part_purged.js | 1/2 — Contenu copié et purgé")
  );

  const turnEl = createElement("DIV", [
    "Voici already_purged.js et part_purged.js.",
    "• file_attacher.js et popup.js",
    "▪ utils.py#L42"
  ].join("\n"));
  turnEl.tagName = "MODEL-RESPONSE";
  turnEl.append(purgedPre, mainRow);

  const stopBtn = createElement("BUTTON", "Arrêter");
  stopBtn.setAttribute("aria-label", "Arrêter");
  body.append(turnEl, stopBtn);

  const sandbox = {
    window: {},
    document,
    setTimeout(fn, ms) { scheduled.push({ fn, ms }); return scheduled.length; },
    clearTimeout() { clearedCount += 1; }
  };
  vm.createContext(sandbox);

  const { FileRequestDetectorManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/parser/file_request_detector.ts"),
    sandbox
  );

  const mgr = new FileRequestDetectorManager(
    { dropFile: () => true },
    (msg, cb) => {
      resolveCalls += 1;
      cb({ ok: true, found_paths: msg.paths, related_test_paths: [], missing_paths: [] });
    },
    null,
    () => "tools"
  );

  assert.deepEqual(
    Array.from(mgr.extractCandidatePaths(turnEl)),
    ["file_attacher.js", "popup.js", "utils.py"]
  );

  mgr.scanLastTurn(true);
  assert.equal(resolveCalls, 0);
  assert.equal(scheduled.at(-1).ms, 2500);

  turnEl.appendChild(createElement("DIV", "\n- watcher.py"));
  mgr.scanLastTurn(true);
  assert.equal(resolveCalls, 0);
  assert.ok(clearedCount >= 1);

  scheduled.at(-1).fn();
  assert.equal(resolveCalls, 1);
  assert.ok(mgr.barEl);
});

test("ChatFileAttacher empêche la double pièce jointe lors du premier dépôt asynchrone (3.54)", () => {
  const { document, body, createElement } = createDomEnvironment();
  let lazyInput = null;
  let applyCount = 0;
  let dropCount = 0;
  const timers = [];

  const plusBtn = createElement("BUTTON", "+");
  plusBtn.setAttribute("aria-label", "Ajouter un fichier");

  const composerEl = createElement("DIV");
  const inputEl = createElement("DIV");
  inputEl.addEventListener("drop", () => { dropCount += 1; });
  composerEl.append(inputEl, plusBtn);
  body.appendChild(composerEl);

  const sandbox = {
    window: {},
    document,
    File: class FakeFile { constructor(parts, name) { this.parts = parts; this.name = name; } },
    DataTransfer: class FakeDT {
      constructor() {
        this.files = [];
        this.items = { add: (f) => this.files.push(f) };
      }
    },
    DragEvent: class FakeDrag { constructor(t) { this.type = t; } },
    Event: class FakeEv { constructor(t) { this.type = t; } },
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {}
  };
  vm.createContext(sandbox);

  const { ChatFileAttacher } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/composer/file_attacher.ts"),
    sandbox
  );

  const fakeInjector = {
    findChatInputElement: () => inputEl,
    isInsideHistoryTurn: () => false,
    queryDeepAll(sel) {
      if (sel === 'input[type="file"]') return lazyInput ? [lazyInput] : [];
      if (sel.includes("button")) return [plusBtn];
      return [];
    }
  };

  const attacher = new ChatFileAttacher(fakeInjector);
  attacher.attachFileDirect("requested_files.txt", "contenu");
  assert.equal(dropCount, 0);
  assert.equal(applyCount, 0);

  lazyInput = createElement("INPUT");
  lazyInput.type = "file";
  lazyInput.addEventListener("change", () => { applyCount += 1; });

  timers.forEach((t) => t.fn());
  assert.equal(applyCount, 1);
  assert.equal(dropCount, 0);
});

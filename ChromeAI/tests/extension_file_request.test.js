// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("FileRequestDetectorManager détecte les chemins cités et dépose le bundle", () => {
  const dropped = [];
  const sentMsgs = [];
  const makeNode = (tag, text = "") => ({
    tagName: tag, textContent: text, className: "", type: "", checked: false,
    disabled: false, title: "", isConnected: true, children: [], listeners: {},
    closest() { return null; },
    querySelectorAll(sel) {
      if (sel === "code") return this.codeNodes || [];
      if (sel.includes('[data-scope-id="turn"]')) return this.turnNodes || [];
      return [];
    },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() { this.isConnected = false; }
  });

  const code1 = makeNode("CODE", "ChromeAI/bg_routes.js");
  const code2 = makeNode("CODE", "file_reader_api.py");
  const fakeCodeInPre = makeNode("CODE", "ignored_inside_pre.py");
  fakeCodeInPre.closest = () => ({ tagName: "PRE" });
  const turnEl = makeNode("DIV", "Peux-tu fournir ChromeAI/bg_routes.js et file_reader_api.py ?");
  turnEl.codeNodes = [code1, code2, fakeCodeInPre];

  const doc = makeNode("DOCUMENT");
  doc.turnNodes = [turnEl];
  doc.createElement = (tag) => makeNode(tag.toUpperCase());
  doc.createTextNode = (txt) => ({ nodeType: 3, textContent: txt });

  const sandbox = { window: {}, document: doc, setTimeout(fn) { fn(); return 1; }, clearTimeout() {} };
  vm.createContext(sandbox);
  for (const mod of ["file_request_parser.js", "file_request_detector.js", "bg_routes.js"]) {
    const src = fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf8");
    vm.runInContext(src, sandbox, { filename: mod });
  }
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
      found_paths: ["tools/ChromeAI/bg_routes.js", "tools/watch_clipboard/clipboard_watcher/file_reader_api.py"],
      related_test_paths: ["tools/watch_clipboard/tests/test_file_reader_api.py"],
      file_count: msg.includeTests ? 3 : 2,
      content: "--- tools/ChromeAI/bg_routes.js ---\nclass BgMessageRouter {}\n"
    });
  };
  const mgr = new sandbox.window.GmcFileRequestDetectorManager(fakeChat, sendBg, null, () => "tools");
  const extracted = Array.from(mgr.extractCandidatePaths(turnEl));
  assert.deepEqual(extracted, ["ChromeAI/bg_routes.js", "file_reader_api.py"]);

  mgr.scanLastTurn(true);
  assert.equal(sentMsgs.length, 1);
  assert.equal(sentMsgs.at(0).type, "RESOLVE_REQUESTED_FILES");
  assert.ok(mgr.barEl);

  const labelEl = mgr.barEl.children.at(1);
  const checkbox = labelEl.children.at(0);
  const attachBtn = mgr.barEl.children.at(2);
  assert.equal(attachBtn.textContent, "📎 Joindre 2 fichier(s)");

  checkbox.checked = true;
  checkbox.listeners.change();
  assert.equal(attachBtn.textContent, "📎 Joindre 3 fichier(s)");

  attachBtn.listeners.click({ preventDefault() {}, stopPropagation() {} });
  assert.equal(dropped.length, 1);
  assert.equal(dropped.at(0).name, "requested_files.txt");
  assert.equal(dropped.at(0).autoSubmit, false);
  assert.equal(sentMsgs.at(-1).includeTests, true);
});

test("ChatFileAttacher vérifie la vignette, exempte .gmc-file-req-bar du bouclier et bascule sur le presse-papiers si rejeté", async () => {
  const copiedTexts = [];
  const statusLabels = [];
  let lazyInput = null;
  let plusClicked = 0;

  const plusBtn = {
    tagName: "BUTTON", textContent: "+", closest() { return null; },
    getAttribute(k) { return k === "aria-label" ? "Ajouter un fichier" : null; },
    click() {
      plusClicked += 1;
      lazyInput = {
        files: null, events: [], getAttribute() { return ""; },
        dispatchEvent(ev) { this.events.push(ev.type); }
      };
    }
  };
  const composerEl = { querySelector() { return null; }, querySelectorAll() { return []; } };
  const inputEl = { tagName: "DIV", parentElement: composerEl, isConnected: true };
  const sandbox = {
    window: {},
    navigator: { clipboard: { writeText: async (t) => { copiedTexts.push(t); } } },
    File: class FakeFile { constructor(parts, name) { this.parts = parts; this.name = name; } },
    DataTransfer: class FakeDT { constructor() { this.files = []; this.items = { add: (f) => this.files.push(f) }; } },
    DragEvent: class FakeDrag { constructor(t) { this.type = t; } },
    Event: class FakeEv { constructor(t) { this.type = t; } },
    setTimeout(fn, ms) { if (ms < 1000) fn(); return 1; }, clearTimeout() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["file_attacher.js", "file_request_parser.js", "file_request_detector.js"]) {
    const src = fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf8");
    vm.runInContext(src, sandbox, { filename: mod });
  }
  const fakeInjector = {
    findChatInputElement: () => inputEl, isInsideHistoryTurn: () => false,
    queryDeepAll(sel) {
      if (sel === 'input[type="file"]') return lazyInput ? [lazyInput] : [];
      if (sel.includes("button")) return [plusBtn];
      return [];
    }
  };
  const attacher = new sandbox.window.GmcChatFileAttacher(fakeInjector);
  const reqBarBtn = { tagName: "BUTTON", textContent: "📎 Joindre 2 fichier(s)", closest: (s) => (String(s).includes(".gmc-file-req-bar") ? { className: "gmc-file-req-bar" } : null) };
  assert.equal(attacher.isAttachOrPlusButton(reqBarBtn), false);
  const ok = await attacher.dropFileVerified("requested_files.txt", "contenu test");
  assert.equal(plusClicked, 1);
  assert.equal(ok, false);
  const btn = {
    _txt: "📎 Joindre 1 fichier(s)", disabled: false,
    get textContent() { return this._txt; },
    set textContent(v) { this._txt = v; statusLabels.push(v); }
  };
  const det = new sandbox.window.GmcFileRequestDetectorManager(
    { attacher },
    (_msg, cb) => cb({ ok: true, filename: "requested_files.txt", file_count: 1, content: "contenu test" }),
    null, () => "tools"
  );
  det.attachResolvedBundle(["a.py"], false, btn);
  await new Promise((r) => setImmediate(r));
  assert.equal(copiedTexts.at(0), "contenu test");
  assert.ok(statusLabels.includes("⚠️ Copié (Ctrl+V pour coller)"));
});
test("FileRequestDetectorManager exclut les blocs déjà fournis, ré-injecte après re-rendu DOM et supprime après envoi", () => {
  const makeNode = (tag, text = "") => ({
    tagName: tag, textContent: text, className: "", title: "", isConnected: true, children: [],
    closest() { return null; },
    querySelectorAll(sel) { return sel === "code" ? (this.codeNodes || []) : []; },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener() {},
    remove() { this.isConnected = false; }
  });
  const preProvided = makeNode("PRE", "=== FILE_PART: tools/ChromeAI/already_sent.js | 1/2 ===\nconst x = 1;\n");
  const turnEl = makeNode("DIV", "J'ai livré already_sent.js, merci de fournir a.py b.py c.py d.py e.py\n=== FILE_PART: tools/ChromeAI/already_sent.js | 1/2 ===");
  turnEl.codeNodes = ["already_sent.js", "tools/ChromeAI/already_sent.js", "a.py", "b.py", "c.py", "d.py", "e.py"].map((n) => makeNode("CODE", n));
  turnEl.querySelectorAll = (sel) => {
    if (sel === "code") return turnEl.codeNodes;
    if (sel === "pre") return [preProvided];
    return [];
  };
  const doc = makeNode("DOCUMENT");
  doc.querySelectorAll = (sel) => (sel.includes("model-response") ? [turnEl] : []);
  doc.createElement = (t) => makeNode(t.toUpperCase());
  doc.createTextNode = (t) => ({ nodeType: 3, textContent: t });
  const sandbox = { window: {}, document: doc, setTimeout(fn) { fn(); return 1; }, clearTimeout() {} };
  vm.createContext(sandbox);
  for (const mod of ["file_request_parser.js", "file_request_detector.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf8"), sandbox);
  }
  let resolveCalls = 0;
  const mgr = new sandbox.window.GmcFileRequestDetectorManager(
    { dropFile: () => true },
    (_msg, cb) => {
      resolveCalls += 1;
      cb({ ok: true, found_paths: ["a.py", "b.py", "c.py", "d.py", "e.py"], related_test_paths: [], missing_paths: [] });
    },
    null,
    () => "tools"
  );
  const cands = mgr.extractCandidatePaths(turnEl);
  assert.deepEqual(Array.from(cands), ["a.py", "b.py", "c.py", "d.py", "e.py"]);
  mgr.scanLastTurn(true);
  assert.equal(turnEl.children.at(0), mgr.barEl);
  assert.equal(mgr.barEl.children.at(0).textContent, "📄 a.py, b.py, c.py, d.py, e.py");

  mgr.barEl.isConnected = false;
  mgr.scanLastTurn(true);
  assert.equal(resolveCalls, 2);
  assert.equal(mgr.barEl.isConnected, true);

  mgr.clearBar(true);
  assert.equal(mgr.barEl, null);
  mgr.scanLastTurn(true);
  assert.equal(resolveCalls, 2);
  assert.equal(mgr.barEl, null);
});

test("FileRequestDetectorManager détecte les fichiers cités en puces sans balise code ni slash", () => {
  const makeNode = (tag, text = "") => ({
    tagName: tag, textContent: text, className: "", title: "", isConnected: true, children: [],
    closest() { return null; },
    querySelectorAll() { return []; },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener() {},
    remove() { this.isConnected = false; }
  });
  const bulletTurn = makeNode("DIV", "Peux-tu me fournir :\n* bg_native_helper.js\n- watcher.py\n• tools/ChromeAI/popup.js");
  const doc = makeNode("DOCUMENT");
  doc.querySelectorAll = (sel) => (sel.includes("model-response") ? [bulletTurn] : []);
  doc.createElement = (t) => makeNode(t.toUpperCase());
  doc.createTextNode = (t) => ({ nodeType: 3, textContent: t });
  const sandbox = { window: {}, document: doc, setTimeout(fn) { fn(); return 1; }, clearTimeout() {} };
  vm.createContext(sandbox);
  for (const mod of ["file_request_parser.js", "file_request_detector.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf8"), sandbox);
  }
  const mgr = new sandbox.window.GmcFileRequestDetectorManager({ dropFile: () => true }, (_m, cb) => cb({ ok: true, found_paths: ["bg_native_helper.js", "watcher.py", "tools/ChromeAI/popup.js"], related_test_paths: [], missing_paths: [] }), null, () => "tools");
  assert.deepEqual(Array.from(mgr.extractCandidatePaths(bulletTurn)), ["bg_native_helper.js", "watcher.py", "tools/ChromeAI/popup.js"]);
  mgr.scanLastTurn(true);
  assert.ok(mgr.barEl);
});

test("FileRequestDetectorManager gère puces variées, paires, répétitions, purge DOM (3.46) et nouveau tour (3.42/3.43/3.48)", () => {
  const makeNode = (tag, text = "", attrs = {}) => ({
    tagName: tag, textContent: text, className: attrs.className || "", title: "", isConnected: true, children: [],
    getAttribute: (k) => attrs[k] || "",
    closest(sel) { return attrs.closest && String(sel).includes(attrs.closest) ? { className: attrs.closest } : null; },
    querySelectorAll() { return []; },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener() {},
    remove() { this.isConnected = false; }
  });
  const purgedPre = makeNode("PRE", "tools/ChromeAI/already_purged.js — Contenu copié et purgé", { "data-gmc-purged": "true" });
  const purgedSpan = makeNode("SPAN", "✅ tools/ChromeAI/part_purged.js | 1/2 — Contenu copié et purgé");
  const turn1 = makeNode("DIV", [
    "Voici already_purged.js et part_purged.js.",
    "Peux-tu joindre **ChromeAI/file_attacher.js** et «watcher.py» ?",
    "• file_attacher.js et popup.js",
    "◦ FILE_ATTACHER.JS",
    "▪ utils.py#L42"
  ].join("\n"));
  turn1.querySelectorAll = (sel) => {
    if (sel === "pre") return [purgedPre];
    if (sel.includes(".gmc-placeholder-main")) return [purgedSpan];
    return [];
  };
  let activeTurn = turn1;
  const doc = makeNode("DOCUMENT");
  doc.querySelectorAll = (sel) => (sel.includes("model-response") ? [activeTurn] : []);
  doc.createElement = (t) => makeNode(t.toUpperCase());
  doc.createTextNode = (t) => ({ nodeType: 3, textContent: t });
  const sandbox = { window: {}, document: doc, setTimeout(fn) { fn(); return 1; }, clearTimeout() {} };
  vm.createContext(sandbox);
  for (const mod of ["file_request_parser.js", "file_request_detector.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf8"), sandbox);
  }
  const mgr = new sandbox.window.GmcFileRequestDetectorManager(
    { dropFile: () => true },
    (msg, cb) => cb({ ok: true, found_paths: msg.paths, related_test_paths: [], missing_paths: [] }),
    null,
    () => "tools"
  );
  assert.deepEqual(Array.from(mgr.extractCandidatePaths(turn1)), ["ChromeAI/file_attacher.js", "watcher.py", "file_attacher.js", "popup.js", "utils.py"]);
  mgr.scanLastTurn(true);
  assert.ok(mgr.barEl);
  mgr.clearBar(true);
  assert.equal(mgr.barEl, null);
  activeTurn = makeNode("DIV", "Nouvelle réponse : merci de joindre ChromeAI/file_attacher.js, watcher.py, popup.js et utils.py.");
  mgr.scanLastTurn(true);
  assert.ok(mgr.barEl);
});

test("ChatFileAttacher empêche la double pièce jointe lors du premier dépôt asynchrone (3.54)", () => {
  let lazyInput = null;
  let applyCount = 0;
  let dropCount = 0;
  const timers = [];
  const plusBtn = {
    tagName: "BUTTON", textContent: "+", closest() { return null; },
    getAttribute: (k) => (k === "aria-label" ? "Ajouter un fichier" : ""),
    click() {}
  };
  const composerEl = { querySelector() { return null; }, querySelectorAll() { return []; } };
  const inputEl = {
    tagName: "DIV", parentElement: composerEl, isConnected: true,
    dispatchEvent(ev) { if (ev.type === "drop") dropCount += 1; return true; }
  };
  const sandbox = {
    window: {},
    document: { body: { dispatchEvent() { return true; } } },
    File: class FakeFile { constructor(parts, name) { this.parts = parts; this.name = name; } },
    DataTransfer: class FakeDT { constructor() { this.files = []; this.items = { add: (f) => this.files.push(f) }; } },
    DragEvent: class FakeDrag { constructor(t) { this.type = t; } },
    Event: class FakeEv { constructor(t) { this.type = t; } },
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {}
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, "file_attacher.js"), "utf8"), sandbox);
  const fakeInjector = {
    findChatInputElement: () => inputEl, isInsideHistoryTurn: () => false,
    queryDeepAll(sel) {
      if (sel === 'input[type="file"]') return lazyInput ? [lazyInput] : [];
      if (sel.includes("button")) return [plusBtn];
      return [];
    }
  };
  const attacher = new sandbox.window.GmcChatFileAttacher(fakeInjector);
  attacher.attachFileDirect("requested_files.txt", "contenu");
  assert.equal(dropCount, 0);
  assert.equal(applyCount, 0);
  lazyInput = {
    files: null, getAttribute() { return ""; },
    dispatchEvent(ev) { if (ev.type === "change") applyCount += 1; }
  };
  timers.forEach((t) => t.fn());
  assert.equal(applyCount, 1);
  assert.equal(dropCount, 0);
});

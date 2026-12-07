// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("FileRequestDetectorManager détecte les chemins cités et dépose le bundle avec tests optionnels", () => {
  const dropped = [];
  const sentMsgs = [];
  const makeNode = (tag, text = "") => ({
    tagName: tag,
    textContent: text,
    className: "",
    type: "",
    checked: false,
    disabled: false,
    title: "",
    isConnected: true,
    children: [],
    listeners: {},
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
  const turnEl = makeNode("DIV", "Peux-tu me fournir ChromeAI/bg_routes.js et file_reader_api.py ?");
  turnEl.codeNodes = [code1, code2, fakeCodeInPre];

  const doc = makeNode("DOCUMENT");
  doc.turnNodes = [turnEl];
  doc.createElement = (tag) => makeNode(tag.toUpperCase());
  doc.createTextNode = (txt) => ({ nodeType: 3, textContent: txt });

  const sandbox = {
    window: {},
    document: doc,
    setTimeout(fn) { fn(); return 1; },
    clearTimeout() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["file_request_detector.js", "bg_routes.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf8"), sandbox, { filename: mod });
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

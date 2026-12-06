// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("EventHistoryPanelManager et FloatingBarUiHelper gèrent le cadenas 🔒/🔓 et le badge .staged", () => {
  const bgSent = [];
  const bodyChildren = [];
  const makeNode = (tag = "DIV") => ({
    tagName: tag, className: "", textContent: "", title: "", type: "", disabled: false,
    style: {}, children: [], listeners: {},
    get firstChild() { return this.children.at(0) || null; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); },
    classList: {
      set: new Set(),
      add(c) { this.set.add(c); },
      remove(c) { this.set.delete(c); },
      toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); },
      contains(c) { return this.set.has(c); }
    },
    append(...items) { this.children.push(...items); },
    appendChild(n) { this.children.push(n); return n; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() { const i = bodyChildren.indexOf(this); if (i >= 0) bodyChildren.splice(i, 1); }
  });
  const sandbox = {
    window: {},
    document: { addEventListener() {}, createElement: makeNode, body: { appendChild(n) { bodyChildren.push(n); } } }
  };
  vm.createContext(sandbox);
  for (const mod of ["floating_bar_ui.js", "event_history_panel.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }

  assert.equal(sandbox.window.GmcFloatingBarUiHelper.formatCleanEventPill({ lastEvent: "[VERROUILLÉ] a.py" }).text, "🔒 [VERROUILLÉ]");
  assert.equal(sandbox.window.GmcFloatingBarUiHelper.formatCleanEventPill({ lastEvent: "[DÉVERROUILLÉ] a.py" }).text, "🔓 [DÉVERROUILLÉ]");
  let state = {
    running: true,
    lastEvent: "[OK] app.py",
    recentEvents: ["[OK] app.py"],
    prevFiles: [],
    lockedFiles: [],
    stagedFiles: []
  };
  const sendBg = (msg, cb) => {
    bgSent.push(msg);
    if (msg.type === "TOGGLE_FILE_LOCK") {
      const nextLocked = !state.lockedFiles.includes(msg.file);
      cb({
        ok: true,
        locked: nextLocked,
        last_event: nextLocked ? `[VERROUILLÉ] ${msg.file}` : `[OK] ${msg.file} (déverrouillé 🔓)`,
        recent_events: [nextLocked ? `[VERROUILLÉ] ${msg.file}` : `[OK] ${msg.file} (déverrouillé 🔓)`],
        prev_files: nextLocked ? [] : [msg.file],
        locked_files: nextLocked ? [msg.file] : [],
        staged_files: []
      });
    }
  };
  const panel = new sandbox.window.GmcEventHistoryPanelManager(null, sendBg);
  panel.toggle(() => state);
  const row0 = panel.listEl.children.at(0);
  const lockBtn = row0.children.at(1).children.at(-1);
  assert.equal(lockBtn.textContent, "🔒");

  lockBtn.listeners.click({ stopPropagation() {} });
  assert.equal(bgSent.at(0).type, "TOGGLE_FILE_LOCK");
  assert.equal(bgSent.at(0).file, "app.py");
  const lockedRow = panel.listEl.children.at(0);
  assert.ok(lockedRow.children.at(0).textContent.includes("[🔒]"));
  assert.equal(lockedRow.children.at(1).children.at(-1).textContent, "🔓");

  state.stagedFiles = ["app.py"];
  panel.refresh(state);
  assert.ok(panel.listEl.children.at(0).children.at(0).textContent.includes("[⏸️ .staged]"));
});

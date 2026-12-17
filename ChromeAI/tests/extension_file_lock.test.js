// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("EventHistoryPanelManager et FloatingBarUiHelper gèrent le cadenas 🔒/🔓 et le badge .staged", () => {
  const { document } = createDomEnvironment();
  const bgSent = [];

  const sandbox = { window: {}, document };
  vm.createContext(sandbox);

  const { FloatingBarUiHelper } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/ui/floating_bar_ui.ts"),
    sandbox
  );
  const { EventHistoryPanelManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/panels/event_history_panel.ts"),
    sandbox
  );

  const lockPill = FloatingBarUiHelper.formatCleanEventPill({
    lastEvent: "[VERROUILLÉ] a.py"
  });
  assert.equal(lockPill.text, "🔒 [VERROUILLÉ]");

  const unlockPill = FloatingBarUiHelper.formatCleanEventPill({
    lastEvent: "[DÉVERROUILLÉ] a.py"
  });
  assert.equal(unlockPill.text, "🔓 [DÉVERROUILLÉ]");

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
      const ev = nextLocked
        ? `[VERROUILLÉ] ${msg.file}`
        : `[OK] ${msg.file} (déverrouillé 🔓)`;
      cb({
        ok: true,
        locked: nextLocked,
        last_event: ev,
        recent_events: [ev],
        prev_files: nextLocked ? [] : [msg.file],
        locked_files: nextLocked ? [msg.file] : [],
        staged_files: []
      });
    }
  };

  const panel = new EventHistoryPanelManager(null, sendBg);
  panel.toggle(() => state);

  const row0 = panel.listEl.children.at(0);
  const lockBtn = row0.children.at(1).children.at(-1);
  assert.equal(lockBtn.textContent, "🔒");

  lockBtn.click();
  assert.equal(bgSent.at(0).type, "TOGGLE_FILE_LOCK");
  assert.equal(bgSent.at(0).file, "app.py");

  const lockedRow = panel.listEl.children.at(0);
  assert.ok(lockedRow.children.at(0).textContent.includes("[🔒]"));
  assert.equal(lockedRow.children.at(1).children.at(-1).textContent, "🔓");

  state.stagedFiles = ["app.py"];
  panel.refresh(state);
  assert.ok(
    panel.listEl.children.at(0).children.at(0).textContent.includes("[⏸️ .staged]")
  );
});

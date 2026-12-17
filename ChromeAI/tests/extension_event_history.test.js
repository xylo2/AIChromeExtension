// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/extension_event_history.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

/** Recherche un bouton enfant dont le libellé contient textPart. */
function findButtonByText(root, textPart) {
  return root.querySelectorAll("button").find(
    (b) => String(b.textContent || "").includes(textPart)
  ) || null;
}

test("EventHistoryPanelManager gère .prev, actions et pastille", () => {
  const { document, body, createElement } = createDomEnvironment();
  const prompts = [];
  const bgSent = [];

  const sandbox = {
    window: {},
    document,
    chrome: { storage: { local: { get: (_k, cb) => cb({}), set() {} } } },
    setTimeout: () => 1,
    clearTimeout() {}
  };
  vm.createContext(sandbox);

  const barPath = path.join(EXTENSION_DIR, "src/content/ui/floating_bar_ui.ts");
  const histPath = path.join(EXTENSION_DIR, "src/content/panels/event_history_panel.ts");
  const evPath = path.join(EXTENSION_DIR, "src/content/runtime/content_events.ts");
  const { FloatingBarUiHelper } = runModuleInContext(barPath, sandbox);
  const { EventHistoryPanelManager } = runModuleInContext(histPath, sandbox);
  const { ContentEventsController } = runModuleInContext(evPath, sandbox);

  const pillSynth = FloatingBarUiHelper.formatCleanEventPill({
    hasSyntaxError: true, lastEvent: "[SYNTAXE] secret_file.py (ligne 1)"
  });
  assert.equal(pillSynth.text, "⚠️ [SYNTAXE]");
  assert.equal(pillSynth.text.includes("secret_file.py"), false);
  assert.equal(
    FloatingBarUiHelper.formatCleanEventPill({ lastEvent: "[ATTENTE] a.py (1/2)" }).text,
    "⏳ [EN ATTENTE]"
  );
  assert.equal(
    FloatingBarUiHelper.formatCleanEventPill({ lastEvent: "[COMPLET] a.py (2/2)" }).text,
    "✅ [COMPLET]"
  );
  const fakeChat = {
    insertPrompt: (txt, auto) => { prompts.push({ txt, auto }); return true; }
  };
  let state = {
    running: true, hasRunTestsClip: true, hasSyntaxError: true,
    lastEvent: "[SYNTAXE] bad.py (ligne 1)", prevFiles: ["a.py"],
    recentEvents: [
      "[ATTENTE] a.py (1/2, manque [2])",
      "[COMPLET] a.py (2/2)",
      "[ATTENTE] part.py (1/2, manque [2])",
      "[SYNTAXE] bad.py (ligne 1)"
    ]
  };
  const sendBg = (msg, cb) => {
    bgSent.push(msg);
    if (msg.type === "GET_SYNTAX_ERROR") {
      cb({ ok: true, syntax_error: { file: "bad.py", message: "SyntaxError", snippet: "> 1: def x(" } });
    } else if (msg.type === "GET_FILE_PREV_DIFF") {
      cb({
        ok: true, file: msg.file,
        diff: "--- a/a.py (.prev)\n+++ b/a.py (actuel)\n@@ -1,1 +1,1 @@\n-old = 1\n+new = 2"
      });
    } else if (msg.type === "RESTORE_FILE_PREV") {
      const nextEvs = state.recentEvents.map(
        (e) => (historyPanel.extractEventSubject(e) === msg.file ? `[RESTAURÉ] ${msg.file}` : e)
      );
      cb({ ok: true, last_event: `[RESTAURÉ] ${msg.file}`, recent_events: nextEvs, prev_files: ["a.py"] });
    } else if (msg.type === "RESET_FILE_EVENT" || msg.type === "IGNORE_FILE_EVENT") {
      const rem = state.recentEvents.filter((e) => historyPanel.extractEventSubject(e) !== msg.subject);
      cb({ ok: true, last_event: rem.at(-1) || null, recent_events: rem });
    }
  };
  const testedFiles = [];
  const historyPanel = new EventHistoryPanelManager(
    fakeChat, sendBg, null, null, (fp) => testedFiles.push(fp)
  );
  const els = {
    statusPill: createElement("BUTTON"), autoSyntaxBtn: createElement("BUTTON"),
    autoTestBtn: createElement("BUTTON"), eventPill: createElement("BUTTON"),
    testsBtn: createElement("BUTTON"), rerunFailedBtn: createElement("BUTTON"),
    coverageBtn: createElement("BUTTON"), testLogBtn: createElement("BUTTON"),
    purgeBtn: createElement("BUTTON"), commitMsgBtn: createElement("BUTTON"),
    gitBtn: createElement("BUTTON"), exportBtn: createElement("BUTTON"),
    yesBtn: createElement("BUTTON"), nextBtn: createElement("BUTTON"),
    excuseBtn: createElement("BUTTON")
  };
  const ctrl = new ContentEventsController({
    els, blockManager: { resetAutoSuiteQuota() {}, copyAndPurgeAll() {}, purgeAll() {} },
    chatInjector: fakeChat, gitManager: { panelEl: null }, exportMenu: null,
    testActions: { panel: { toggle() {}, isRunning: false } },
    composerUi: { pickExcuse: () => "x" }, eventHistoryPanel: historyPanel,
    sendBgMessage: sendBg, setBtnState() {}, triggerProjectExport() {},
    updateIndicators() {}, getWatcherState: () => state,
    setWatcherState: (s) => { state = s; }, isStarting: () => false,
    setStarting() {}, clearCommitMsgFlag() {}
  });
  ctrl.bindAll();
  els.eventPill.click();
  assert.equal(prompts.length, 0);
  assert.equal(body.children.length, 1);
  assert.equal(historyPanel.listEl.children.length, 3);
  const lastRow = historyPanel.listEl.children.at(2);
  assert.equal(lastRow.children.at(0).textContent, "✅ [COMPLET] a.py (2/2) [🔍 .prev]");
  const restoreBtn = findButtonByText(lastRow, "Restaurer");
  const testFileBtn = findButtonByText(lastRow, "Tester ce fichier");
  assert.ok(restoreBtn && testFileBtn);
  testFileBtn.click();
  assert.deepEqual(testedFiles, ["a.py"]);
  assert.ok(historyPanel.sendBtnEl.textContent.includes("(2)"));

  lastRow.children.at(0).click();
  assert.equal(body.children.length, 2);
  const diffModal = body.children.at(1);
  assert.equal(diffModal.querySelectorAll(".gmc-diff-del").length, 1);
  assert.equal(diffModal.querySelectorAll(".gmc-diff-add").length, 1);
  diffModal.querySelector(".gmc-git-btn-validate").click();
  assert.equal(bgSent.some((m) => m.type === "RESTORE_FILE_PREV" && m.file === "a.py"), true);
  assert.equal(body.children.length, 1);

  findButtonByText(historyPanel.listEl.children.at(0), "Réinitialiser").click();
  assert.equal(bgSent.at(-2).type, "RESET_FILE_EVENT");
  assert.equal(bgSent.at(-2).subject, "bad.py");
  assert.equal(historyPanel.listEl.children.length, 2);

  findButtonByText(historyPanel.listEl.children.at(0), "Ignorer").click();
  assert.equal(bgSent.at(-2).type, "IGNORE_FILE_EVENT");
  assert.equal(bgSent.at(-2).subject, "part.py");
  assert.equal(historyPanel.listEl.children.length, 1);

  historyPanel.panelEl.querySelector(".gmc-git-btn-close").click();
  assert.equal(body.children.length, 0);

  historyPanel.sendNonFunctionalToAi({
    recentEvents: ["[TAILLE] app/big.py (275 lignes > 250)"],
    lastEvent: "[TAILLE] app/big.py (275 lignes > 250)"
  });
  assert.equal(prompts.length, 1);
  assert.ok(
    prompts[0].txt.includes(
      "Pourquoi as-tu envoyé le fichier `app/big.py` à 275 lignes alors que le maximum autorisé est 250 lignes ?"
    )
  );
});

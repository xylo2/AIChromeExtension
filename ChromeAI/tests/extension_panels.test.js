// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("TestOutputPanelManager streame, bascule synthèse/détail, affiche l'aperçu des artefacts, déplace et arrête", () => {
  const { document, body } = createDomEnvironment();
  let stopped = 0;
  const sandbox = {
    window: { innerWidth: 1200, innerHeight: 800 },
    document,
    navigator: { clipboard: { writeText: async () => {} } },
    setTimeout: () => 1,
    clearTimeout() {}
  };
  vm.createContext(sandbox);

  const { TestOutputPanelManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/tests/test_panel.ts"),
    sandbox
  );

  const panel = new TestOutputPanelManager(
    { insertTestResults: () => true },
    () => { stopped += 1; }
  );
  panel.open("⏳ Tests...", "", true, "Suite complète", "tools");
  assert.equal(body.children.length, 1);

  panel.appendChunk("Détail complet d'exécution\n");
  panel.finish(true, "Ran 3 tests in 0.02s\nOK", false, [{ filename: "report.txt", content: "OK" }]);
  assert.ok(panel.preEl.textContent.includes("Ran 3 tests"));
  panel.toggleViewMode();
  assert.equal(panel.viewMode, "detail");

  panel.open("⏳ Tests...", "", true);
  panel.stopBtnEl.click();
  assert.equal(stopped, 1);
});

test("ChatInjector.insertPrompt utilise focus({ preventScroll: true }) sans scrollTo", () => {
  const { document, body, createElement } = createDomEnvironment();
  let scrollCalls = 0;
  let focusPreventScroll = null;
  const sandbox = {
    window: {
      scrollTo() { scrollCalls += 1; },
      getComputedStyle: () => ({ display: "block", visibility: "visible" })
    },
    document,
    Event: class { constructor(t) { this.type = t; } },
    InputEvent: class { constructor(t) { this.type = t; } },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {}
  };
  vm.createContext(sandbox);

  const { ChatInjector } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/composer/chat_injector.ts"),
    sandbox
  );

  const area = createElement("TEXTAREA");
  area.focus = (opts) => { focusPreventScroll = Boolean(opts?.preventScroll); };
  body.appendChild(area);

  const inj = new ChatInjector();
  assert.equal(inj.insertPrompt("Bonjour", false), true);
  assert.equal(focusPreventScroll, true);
  assert.equal(scrollCalls, 0);
});
test("SvgPreviewManager préserve les animations SVG/CSS tout en bloquant scripts et onclick", () => {
  const { document, body, createElement } = createDomEnvironment();
  const parsedSvgMock = createElement("svg");
  const scriptNode = createElement("script");
  const rectNode = createElement("rect");
  rectNode.setAttribute("onclick", "alert(1)");
  const animNode = createElement("animate");
  parsedSvgMock.append(scriptNode, rectNode, animNode);

  const sandbox = {
    window: {},
    document,
    DOMParser: class {
      parseFromString() {
        return { documentElement: parsedSvgMock, querySelector: () => null };
      }
    },
    setTimeout: () => 1,
    clearTimeout() {}
  };
  vm.createContext(sandbox);

  const { SpillDetector } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/parser/spill_detector.ts"),
    sandbox
  );
  const { SvgPreviewManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/svg/svg_preview.ts"),
    sandbox
  );

  const preNode = createElement("PRE", '<svg viewBox="0 0 100 100"><animate/></svg>');
  const wrap = createElement("DIV");
  wrap.appendChild(preNode);
  body.appendChild(wrap);

  const preview = new SvgPreviewManager(new SpillDetector());
  preview.scanStandaloneBlocks();
  preNode.dispatchEvent({ type: "mouseenter", target: preNode });

  assert.equal(parsedSvgMock.getAttribute("width"), "240");
  assert.equal(scriptNode.isConnected, false);
  assert.equal(rectNode.getAttribute("onclick"), null);
  assert.equal(animNode.isConnected, true);
});

test("CodeBlockManager garde un bouton Copier le reste après copie partielle d'un tour", async () => {
  const { document, body, createElement } = createDomEnvironment();
  const copied = [];
  const sandbox = {
    window: { innerWidth: 1200, innerHeight: 800 },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async (t) => { copied.push(t); } } },
    document,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {}
  };
  vm.createContext(sandbox);

  const { SpillDetector } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/parser/spill_detector.ts"),
    sandbox
  );
  const { CodeBlockManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/blocks/block_manager.ts"),
    sandbox
  );

  const turn = createElement("DIV");
  turn.className = "mZJni";
  const b1 = createElement("DIV");
  b1.appendChild(createElement("PRE", "=== FILE: a.py ===\nx = 1\n=== END_FILE ==="));
  const b2 = createElement("DIV");
  b2.appendChild(createElement("PRE", "=== FILE: b.py ===\ny = 2\n=== END_FILE ==="));
  turn.append(b1, b2);
  body.appendChild(turn);

  const mgr = new CodeBlockManager(new SpillDetector(), null);
  mgr.scan(false);
  const [item1, item2] = mgr.trackedBlocks;
  await mgr.copyAndPurgeSingle(item1);

  assert.equal(mgr.isItemPurged(item1), true);
  assert.equal(mgr.isItemPurged(item2), false);
  await mgr.copyAndPurgeFrom(item2);
  assert.equal(copied.at(-1), "=== FILE: b.py ===\ny = 2\n=== END_FILE ===");
});

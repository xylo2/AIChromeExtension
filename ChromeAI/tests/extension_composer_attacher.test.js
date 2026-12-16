// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/extension_composer_attacher.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const EXTENSION_DIR = path.resolve(__dirname, "..");

/** Crée une doublure DOM légère pour les tests du compositeur. */
const makeComposerEl = (tag) => ({
  tagName: tag, className: "", textContent: "", title: "", style: {},
  dataset: {}, children: [],
  parentElement: null, nextElementSibling: null, nextSibling: null,
  isConnected: false, removed: false, rectTop: 650,
  classList: {
    set: new Set(),
    add(c) { this.set.add(c); },
    remove(c) { this.set.delete(c); },
    toggle(c, f) { f ? this.set.add(c) : this.set.delete(c); },
    contains(c) { return this.set.has(c); }
  },
  getBoundingClientRect() {
    return { top: this.rectTop, bottom: this.rectTop + 40, height: 40 };
  },
  getAttribute() { return ""; },
  closest() { return null; },
  remove() { this.removed = true; this.parentElement = null; },
  appendChild(node) {
    node.parentElement = this;
    node.isConnected = true;
    this.children.push(node);
    return node;
  },
  querySelectorAll(sel) {
    if (!sel.includes("button")) return [];
    const res = [];
    for (const c of this.children) {
      if (c.tagName === "BUTTON") res.push(c);
      if (c.querySelectorAll) res.push(...c.querySelectorAll(sel));
    }
    return res;
  },
  contains(target) {
    return target === this || this.children.some((c) => c.contains?.(target));
  },
  insertBefore(node, ref) {
    node.parentElement = this;
    node.isConnected = true;
    const idx = this.children.indexOf(ref);
    if (idx >= 0) this.children.splice(idx, 0, node);
    else this.children.push(node);
    this.children.forEach((c, i) => {
      c.nextSibling = this.children.at(i + 1) || null;
      c.nextElementSibling = c.nextSibling;
    });
  }
});

/** Relie un conteneur parent à ses enfants ordonnés. */
const wireParent = (parent, children) => {
  parent.children = children;
  children.forEach((c, idx) => {
    c.parentElement = parent;
    c.nextElementSibling = children.at(idx + 1) || null;
    c.nextSibling = children.at(idx + 1) || null;
  });
};
test("ComposerQuickButtonsManager affiche l'indicateur de tokens près du micro et place les boutons hors de la pilule +", () => {
  const baseSearch = ["https:", "", "https://www.google.com", "search"].join("/");
  const outerWrapper = makeComposerEl("DIV"), composerBox = makeComposerEl("DIV");
  const bottomToolbar = makeComposerEl("DIV"), plusPillShell = makeComposerEl("DIV");
  const plusBtn = makeComposerEl("BUTTON"), micBtn = makeComposerEl("BUTTON");
  const inputWrapper = makeComposerEl("DIV"), inputEl = makeComposerEl("DIV");
  plusBtn.textContent = "+";
  micBtn.getAttribute = (k) => (k === "aria-label" ? "Utiliser le microphone" : "");
  wireParent(inputWrapper, [inputEl]);
  wireParent(plusPillShell, [plusBtn]);
  wireParent(bottomToolbar, [plusPillShell, micBtn]);
  wireParent(composerBox, [inputWrapper, bottomToolbar]);
  wireParent(outerWrapper, [composerBox]);
  const staleGroup = makeComposerEl("DIV");
  const bottomRow = makeComposerEl("DIV"), gitBtn = makeComposerEl("BUTTON");
  wireParent(bottomRow, [gitBtn]);
  const sandbox = {
    URL,
    window: {
      innerHeight: 800,
      location: { href: baseSearch + "?udm=50", pathname: "/search", hostname: "https://www.google.com" }
    },
    document: {
      addEventListener() {},
      createElement: (tag) => makeComposerEl(tag),
      querySelector: () => null,
      querySelectorAll: () => [staleGroup, mgr?.groupEl].filter(Boolean)
    }
  };
  vm.createContext(sandbox);
  for (const mod of ["token_budget.js", "composer_ui_helper.js", "composer_ui.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const budget = new sandbox.window.GmcTokenBudgetManager();
  const mgr = new sandbox.window.GmcComposerQuickButtonsManager(
    { findChatInputElement: () => inputEl }, bottomRow, gitBtn, budget
  );
  inputEl.rectTop = 220;
  mgr.mount();
  assert.equal(staleGroup.removed, true);
  assert.equal(mgr.groupEl.parentElement, null);
  inputEl.rectTop = 650;
  mgr.mount();
  assert.equal(mgr.groupEl.parentElement, bottomToolbar);
  assert.equal(plusPillShell.children.includes(mgr.groupEl), false);
  assert.equal(mgr.tokenPillEl.parentElement, bottomToolbar);
  assert.equal(mgr.tokenPillEl.nextSibling, micBtn);
  assert.equal(composerBox.classList.contains("gmc-composer-budget-green"), true);

  wireParent(bottomToolbar, [plusPillShell]);
  mgr.mount();
  assert.equal(bottomToolbar.children.at(0), plusPillShell);
  assert.equal(mgr.tokenPillEl.parentElement, mgr.groupEl);
  assert.equal(mgr.tokenPillEl.classList.contains("gmc-budget-inline-right"), true);

  wireParent(bottomToolbar, [plusPillShell, micBtn]);
  budget.recordPayload("x".repeat(1600000));
  mgr.mount();
  assert.equal(composerBox.classList.contains("gmc-composer-budget-orange"), true);
  assert.ok(mgr.tokenPillEl.textContent.includes("/ 1M tok"));

  budget.recordPayload("y".repeat(1200000));
  mgr.mount();
  assert.equal(composerBox.classList.contains("gmc-composer-budget-red"), true);
});
test("ChatInjector protège la saisie utilisateur via file d'attente dédupliquée et bloque micro/+", () => {
  const captureListeners = {}, scheduledTimers = [], intervals = [], sentPayloads = [], bodyChildren = [];
  const makeUiEl = (tag) => ({
    tagName: tag, className: "", textContent: "", title: "", type: "",
    isConnected: true, style: {}, children: [], listeners: {},
    get firstChild() { return this.children.at(0) || null; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); },
    append(...items) { this.children.push(...items); },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() { const i = bodyChildren.indexOf(this); if (i >= 0) bodyChildren.splice(i, 1); }
  });
  const sandbox = {
    window: { getComputedStyle: () => ({ display: "block", visibility: "visible" }), innerHeight: 800 },
    document: {
      body: { appendChild(el) { bodyChildren.push(el); } },
      createElement: makeUiEl, querySelectorAll: () => [],
      addEventListener(ev, fn, cap) {
        if (cap) {
          if (!captureListeners[ev]) captureListeners[ev] = [];
          captureListeners[ev].push(fn);
        }
      }
    },
    setTimeout(fn, ms) { scheduledTimers.push({ fn, ms }); return scheduledTimers.length; },
    clearTimeout() {},
    setInterval(fn, ms) { intervals.push({ fn, ms }); return intervals.length; },
    clearInterval() {},
    File: class FakeFile {
      constructor(parts, name, opts) { this.parts = parts; this.name = name; this.type = opts?.type || ""; }
    },
    DataTransfer: class FakeDT {
      constructor() { this.items = { add: (f) => { this.files = [f]; } }; this.files = []; }
    },
    Event: class FakeEvent { constructor(type, opts) { this.type = type; this.bubbles = Boolean(opts?.bubbles); } },
    DragEvent: class FakeDragEvent { constructor(type, opts) { this.type = type; this.dataTransfer = opts?.dataTransfer; } }
  };
  vm.createContext(sandbox);
  for (const mod of ["prompt_queue_ui.js", "file_attacher_shield.js", "file_attacher.js", "chat_injector.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const injector = new sandbox.window.GmcChatInjector();
  const mkBtn = (cls, lbl, extra = {}) => {
    const btn = {
      tagName: "BUTTON", className: cls, isConnected: true, disabled: false, textContent: "",
      getAttribute: (k) => (k === "aria-label" ? lbl : (extra[k] || "")),
      getBoundingClientRect: () => ({ width: 32, height: 32 }),
      closest: (sel) => (sel.includes("button") ? btn : null),
      querySelector: () => ({}), blur() { btn.blurred = true; }
    };
    return btn;
  };
  const plusBtn = mkBtn("plus-btn", "Ajouter des fichiers", { "aria-haspopup": "menu" });
  plusBtn.textContent = "+";
  const micBtn = mkBtn("mic-btn", "Utiliser le microphone");
  const composerParent = { querySelector: () => null, querySelectorAll: () => [plusBtn, micBtn] };
  const composerBox = { parentElement: composerParent, querySelector: () => null, querySelectorAll: () => [plusBtn, micBtn] };
  const inputEl = { parentElement: composerBox, isConnected: true, tagName: "DIV", textContent: "" };
  injector.queryDeepAll = (sel) => (sel.includes("button") ? [plusBtn, micBtn] : []);
  assert.equal(injector.findSubmitButton(inputEl), null);
  for (const fn of captureListeners.click || []) fn({ target: { closest: (s) => (s.includes(".gmc-floating-bar") ? {} : null) } });
  let blocked = 0;
  for (const fn of captureListeners.click || []) fn({ target: micBtn, preventDefault() { blocked += 1; }, stopPropagation() {} });
  for (const fn of captureListeners.click || []) fn({ target: plusBtn, preventDefault() { blocked += 1; }, stopPropagation() {} });
  assert.equal(blocked, 2);
  let changeDispatched = 0;
  scheduledTimers.length = 0;
  injector.findChatInputElement = () => inputEl;
  injector.queryDeepAll = (sel) => (sel === 'input[type="file"]' ? [{ files: null, dispatchEvent: (ev) => { if (ev.type === "change") changeDispatched += 1; } }] : []);
  assert.equal(injector.dropFile("git_changes.diff.txt", "diff --git a/x b/x", false), true);
  assert.equal(changeDispatched, 1);
  assert.equal(scheduledTimers.length, 0);
  injector.pendingAttachmentName = "";
  const draftArea = { tagName: "TEXTAREA", parentElement: composerBox, value: "Mon brouillon en cours d'écriture", selectionStart: 32, selectionEnd: 32, isConnected: true, focus() {}, dispatchEvent() {} };
  const sendBtn = { tagName: "BUTTON", className: "send-btn", isConnected: true, disabled: false, textContent: "Envoyer", getAttribute: () => "Envoyer", getBoundingClientRect: () => ({ width: 32, height: 32 }), click() { sentPayloads.push(draftArea.value); draftArea.value = ""; } };
  injector.findChatInputElement = () => draftArea;
  injector.findSubmitButton = () => sendBtn;
  scheduledTimers.length = 0;
  assert.equal(injector.insertPrompt("Rapport automatique à l'IA", { minDelayMs: 0, maxWaitMs: 1000 }), true);
  assert.equal(injector.insertPrompt("Rapport automatique à l'IA", { minDelayMs: 0, maxWaitMs: 1000 }), true);
  assert.equal(injector.promptQueue.queue.length, 1);
  assert.equal(draftArea.value, "Mon brouillon en cours d'écriture");
  bodyChildren.at(0).children.at(2).listeners.click({ stopPropagation() {} });
  assert.equal(draftArea.value, "Mon brouillon en cours d'écriture\n\nRapport automatique à l'IA");
  draftArea.value = "Autre brouillon";
  for (let i = 1; i <= 3; i += 1) {
    injector.insertPrompt(`Erreur de syntaxe détectée dans mod_${i}.py`, { minDelayMs: 0, maxWaitMs: 1000 });
  }
  assert.equal(injector.promptQueue.queue.length, 1);
  assert.ok(bodyChildren.at(0).children.at(0).textContent.includes("1 message en attente"));
  injector.promptQueue.clearQueue();
  draftArea.value = "";
  for (const fn of captureListeners.keydown || []) fn({ type: "keydown", isTrusted: true, target: draftArea });
  assert.equal(injector.insertPrompt("Continue", { minDelayMs: 0, maxWaitMs: 1000 }), true);
  injector.promptQueue.lastUserTypingAt = 0;
  intervals.at(-1).fn();
  scheduledTimers.at(-1).fn();
  assert.deepEqual(sentPayloads, ["Continue"]);
});
test("ChatInjector et ChatFileAttacher excluent les champs de l'historique et bloquent les boutons d'édition d'ancien prompt", () => {
  const captureListeners = {};
  const timers = [];
  const sandbox = {
    window: { getComputedStyle: () => ({ display: "block", visibility: "visible" }), innerHeight: 800 },
    document: {
      body: { appendChild() {} }, querySelectorAll: () => [],
      addEventListener(ev, fn, cap) {
        if (cap) {
          if (!captureListeners[ev]) captureListeners[ev] = [];
          captureListeners[ev].push(fn);
        }
      }
    },
    Event: class FakeEvent { constructor(t) { this.type = t; } },
    InputEvent: class FakeInputEvent { constructor(t) { this.type = t; } },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout() {}, setInterval: () => 1, clearInterval() {}
  };
  vm.createContext(sandbox);
  for (const mod of ["file_attacher_shield.js", "file_attacher.js", "chat_injector.js"]) {
    vm.runInContext(fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox);
  }
  const injector = new sandbox.window.GmcChatInjector();

  const historyTextarea = {
    tagName: "TEXTAREA", isConnected: true, disabled: false, readOnly: false,
    getBoundingClientRect: () => ({ width: 500, height: 80, top: 320 }),
    closest: (sel) => (sel.includes("user-query") ? { tagName: "USER-QUERY" } : null)
  };
  const mainComposerInput = {
    tagName: "DIV", isConnected: true, disabled: false, readOnly: false, textContent: "",
    getBoundingClientRect: () => ({ width: 500, height: 48, top: 680 }),
    closest: () => null, focus() {}, dispatchEvent() {}
  };
  const aiModeBtn = {
    tagName: "BUTTON", className: "ai-mode-submit", isConnected: true, disabled: false, textContent: "Mode IA",
    getAttribute: () => "", getBoundingClientRect: () => ({ width: 90, height: 36 }),
    closest: (sel) => (sel.includes("button") ? aiModeBtn : null),
    click() { aiModeBtn.clickedText = mainComposerInput.textContent; }
  };
  injector.queryDeepAll = (sel) => {
    if (sel === "textarea") return [historyTextarea];
    if (sel.includes("contenteditable")) return [mainComposerInput];
    if (sel.includes("button")) return [aiModeBtn];
    return [];
  };
  assert.equal(injector.findChatInputElement(), mainComposerInput);
  assert.equal(injector.findSubmitButton(mainComposerInput), aiModeBtn);

  injector.insertPrompt("Export complet", { minDelayMs: 0, maxWaitMs: 1000, expectedPrompt: "Export complet" });
  mainComposerInput.textContent = "";
  timers.at(-1)();
  assert.equal(aiModeBtn.clickedText, "Export complet");

  const editPromptBtn = {
    tagName: "BUTTON", className: "edit-turn-btn", textContent: "",
    getAttribute: (k) => (k === "aria-label" ? "Modifier la requête" : ""),
    closest: (sel) => (
      sel.includes("button")
        ? editPromptBtn
        : (sel.includes("user-query") ? { tagName: "USER-QUERY" } : null)
    ),
    blur() { editPromptBtn.blurred = true; }
  };
  const outsideEditBtn = {
    tagName: "BUTTON", className: "toolbar-edit-btn", textContent: "Modifier",
    getAttribute: () => "Modifier", closest: (sel) => (sel.includes("button") ? outsideEditBtn : null)
  };
  assert.equal(injector.isEditPromptButton(editPromptBtn), true);
  assert.equal(injector.isEditPromptButton(outsideEditBtn), false);
});

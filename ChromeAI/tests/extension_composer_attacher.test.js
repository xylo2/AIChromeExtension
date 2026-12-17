// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/extension_composer_attacher.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("ComposerQuickButtonsManager affiche l'indicateur de tokens près du micro et place les boutons hors de la pilule +", () => {
  const { document, body, createElement } = createDomEnvironment();
  const baseSearch = ["https:", "", "https://www.google.com", "search"].join("/");
  const outerWrapper = createElement("DIV"), composerBox = createElement("DIV");
  const bottomToolbar = createElement("DIV"), plusPillShell = createElement("DIV");
  const plusBtn = createElement("BUTTON", "+"), micBtn = createElement("BUTTON");
  const inputWrapper = createElement("DIV"), inputEl = createElement("DIV");
  let inputRectTop = 650;
  inputEl.getBoundingClientRect = () => ({ top: inputRectTop, bottom: inputRectTop + 40, height: 40 });
  micBtn.setAttribute("aria-label", "Utiliser le microphone");
  inputWrapper.appendChild(inputEl);
  plusPillShell.appendChild(plusBtn);
  bottomToolbar.append(plusPillShell, micBtn);
  composerBox.append(inputWrapper, bottomToolbar);
  outerWrapper.appendChild(composerBox);

  const staleGroup = createElement("DIV");
  staleGroup.className = "gmc-composer-quick-group";
  body.append(outerWrapper, staleGroup);

  const bottomRow = createElement("DIV"), gitBtn = createElement("BUTTON");
  bottomRow.appendChild(gitBtn);

  const sandbox = {
    URL,
    window: {
      innerHeight: 800,
      location: { href: baseSearch + "?udm=50", pathname: "/search", hostname: "https://www.google.com" }
    },
    document
  };
  vm.createContext(sandbox);

  const { TokenBudgetManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/budget/token_budget.ts"), sandbox);
  const { ComposerQuickButtonsManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/composer/composer_ui.ts"), sandbox);

  const budget = new TokenBudgetManager();
  const mgr = new ComposerQuickButtonsManager(
    { findChatInputElement: () => inputEl }, bottomRow, gitBtn, budget
  );
  inputRectTop = 220;
  mgr.mount();
  assert.equal(staleGroup.isConnected, false);
  assert.equal(mgr.groupEl.parentElement, null);

  inputRectTop = 650;
  mgr.mount();
  assert.equal(mgr.groupEl.parentElement, bottomToolbar);
  assert.equal(plusPillShell.children.includes(mgr.groupEl), false);
  assert.equal(mgr.tokenPillEl.parentElement, bottomToolbar);
  assert.equal(mgr.tokenPillEl.nextSibling, micBtn);
  assert.equal(composerBox.classList.contains("gmc-composer-budget-green"), true);

  micBtn.remove();
  mgr.mount();
  assert.equal(bottomToolbar.children.at(0), plusPillShell);
  assert.equal(mgr.tokenPillEl.parentElement, mgr.groupEl);
  assert.equal(mgr.tokenPillEl.classList.contains("gmc-budget-inline-right"), true);

  bottomToolbar.appendChild(micBtn);
  budget.recordPayload("x".repeat(1600000));
  mgr.mount();
  assert.equal(composerBox.classList.contains("gmc-composer-budget-orange"), true);
  assert.ok(mgr.tokenPillEl.textContent.includes("/ 1M tok"));

  budget.recordPayload("y".repeat(1200000));
  mgr.mount();
  assert.equal(composerBox.classList.contains("gmc-composer-budget-red"), true);
});
test("ChatInjector protège la saisie utilisateur via file d'attente dédupliquée et bloque micro/+", () => {
  const { document, body, createElement } = createDomEnvironment();
  const captureListeners = {}, scheduledTimers = [], intervals = [], sentPayloads = [];
  document.addEventListener = (ev, fn, cap) => {
    if (cap) {
      captureListeners[ev] = captureListeners[ev] || [];
      captureListeners[ev].push(fn);
    }
  };

  const sandbox = {
    window: { getComputedStyle: () => ({ display: "block", visibility: "visible" }), innerHeight: 800 },
    document,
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
    InputEvent: class FakeInputEvent { constructor(type) { this.type = type; } },
    KeyboardEvent: class FakeKeyEvent { constructor(type) { this.type = type; } },
    DragEvent: class FakeDragEvent { constructor(type, opts) { this.type = type; this.dataTransfer = opts?.dataTransfer; } }
  };
  vm.createContext(sandbox);

  const { ChatInjector } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/composer/chat_injector.ts"), sandbox);
  const injector = new ChatInjector();

  const plusBtn = createElement("BUTTON", "+");
  plusBtn.setAttribute("aria-label", "Ajouter des fichiers");
  plusBtn.setAttribute("aria-haspopup", "menu");
  const micBtn = createElement("BUTTON");
  micBtn.setAttribute("aria-label", "Utiliser le microphone");
  const composerBox = createElement("DIV");
  const inputEl = createElement("DIV");
  composerBox.append(inputEl, plusBtn, micBtn);
  body.appendChild(composerBox);

  assert.equal(injector.findSubmitButton(inputEl), null);
  const barBtn = createElement("BUTTON");
  const bar = createElement("DIV");
  bar.className = "gmc-floating-bar";
  bar.appendChild(barBtn);
  for (const fn of captureListeners.click || []) fn({ target: barBtn });
  let blocked = 0;
  for (const fn of captureListeners.click || []) fn({ target: micBtn, preventDefault() { blocked += 1; }, stopPropagation() {} });
  for (const fn of captureListeners.click || []) fn({ target: plusBtn, preventDefault() { blocked += 1; }, stopPropagation() {} });
  assert.equal(blocked, 2);

  let changeDispatched = 0;
  scheduledTimers.length = 0;
  const fileInp = createElement("INPUT");
  fileInp.type = "file";
  fileInp.addEventListener("change", () => { changeDispatched += 1; });
  composerBox.appendChild(fileInp);
  assert.equal(injector.dropFile("git_changes.diff.txt", "diff --git a/x b/x", false), true);
  assert.equal(changeDispatched, 1);
  assert.equal(scheduledTimers.length, 0);
  injector.pendingAttachmentName = "";

  const draftArea = createElement("TEXTAREA");
  draftArea.value = "Mon brouillon en cours d'écriture";
  draftArea.selectionStart = 32;
  draftArea.selectionEnd = 32;
  const sendBtn = createElement("BUTTON", "Envoyer");
  sendBtn.setAttribute("aria-label", "Envoyer");
  sendBtn.addEventListener("click", () => { sentPayloads.push(draftArea.value); draftArea.value = ""; });
  composerBox.append(draftArea, sendBtn);
  inputEl.remove();
  injector._cachedInputEl = null;

  scheduledTimers.length = 0;
  assert.equal(injector.insertPrompt("Rapport automatique à l'IA", { minDelayMs: 0, maxWaitMs: 1000 }), true);
  assert.equal(injector.insertPrompt("Rapport automatique à l'IA", { minDelayMs: 0, maxWaitMs: 1000 }), true);
  assert.equal(injector.promptQueue.queue.length, 1);
  assert.equal(draftArea.value, "Mon brouillon en cours d'écriture");
  body.querySelector(".gmc-queue-merge").click();
  assert.equal(draftArea.value, "Mon brouillon en cours d'écriture\n\nRapport automatique à l'IA");

  draftArea.value = "Autre brouillon";
  for (let i = 1; i <= 3; i += 1) {
    injector.insertPrompt(`Erreur de syntaxe détectée dans mod_${i}.py`, { minDelayMs: 0, maxWaitMs: 1000 });
  }
  assert.equal(injector.promptQueue.queue.length, 1);
  assert.ok(body.querySelector(".gmc-prompt-queue-pill").textContent.includes("1 message en attente"));
  injector.promptQueue.clearQueue();

  draftArea.value = "";
  for (const fn of captureListeners.keydown || []) fn({ type: "keydown", isTrusted: true, target: draftArea });
  assert.equal(injector.insertPrompt("Continue", { minDelayMs: 0, maxWaitMs: 1000 }), true);
  injector.promptQueue.lastUserTypingAt = 0;
  intervals.at(-1).fn();
  scheduledTimers.at(-1).fn();
  injector.promptQueue.clearQueue();
  assert.deepEqual(sentPayloads, ["Continue"]);
});

test("ChatInjector et ChatFileAttacher excluent les champs de l'historique et bloquent les boutons d'édition d'ancien prompt", () => {
  const { document, body, createElement } = createDomEnvironment();
  const timers = [];
  const sandbox = {
    window: { getComputedStyle: () => ({ display: "block", visibility: "visible" }), innerHeight: 800 },
    document,
    Event: class FakeEvent { constructor(t) { this.type = t; } },
    InputEvent: class FakeInputEvent { constructor(t) { this.type = t; } },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {}
  };
  vm.createContext(sandbox);

  const { ChatInjector } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/composer/chat_injector.ts"), sandbox);
  const injector = new ChatInjector();

  const userQuery = createElement("USER-QUERY");
  const historyTextarea = createElement("TEXTAREA");
  const editPromptBtn = createElement("BUTTON");
  editPromptBtn.setAttribute("aria-label", "Modifier la requête");
  userQuery.append(historyTextarea, editPromptBtn);

  const mainBox = createElement("DIV");
  const mainComposerInput = createElement("DIV");
  mainComposerInput.setAttribute("contenteditable", "true");
  const aiModeBtn = createElement("BUTTON", "Mode IA");
  let clickedText = "";
  aiModeBtn.addEventListener("click", () => { clickedText = mainComposerInput.textContent; });
  mainBox.append(mainComposerInput, aiModeBtn);
  body.append(userQuery, mainBox);

  assert.equal(injector.findChatInputElement(), mainComposerInput);
  assert.equal(injector.findSubmitButton(mainComposerInput), aiModeBtn);

  injector.insertPrompt("Export complet", { minDelayMs: 0, maxWaitMs: 1000, expectedPrompt: "Export complet" });
  mainComposerInput.textContent = "";
  timers.at(-1)();
  injector.promptQueue.clearQueue();
  assert.equal(clickedText, "Export complet");

  const outsideEditBtn = createElement("BUTTON", "Modifier");
  assert.equal(injector.isEditPromptButton(editPromptBtn), true);
  assert.equal(injector.isEditPromptButton(outsideEditBtn), false);
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXT_DIR = path.resolve(__dirname, "..");

/** Charge directement les modules TS du compositeur et du budget dans une VM. */
function buildQueueAndBudgetEnv(host = "https://www.google.com", href = "") {
  const dom = createDomEnvironment();
  const storage = {};
  const intervals = [];
  const captureListeners = {};
  const origAdd = dom.document.addEventListener.bind(dom.document);
  dom.document.addEventListener = (ev, fn, cap) => {
    if (cap) {
      captureListeners[ev] = captureListeners[ev] || [];
      captureListeners[ev].push(fn);
    }
    return origAdd(ev, fn, cap);
  };
  const sandbox = {
    window: {
      innerHeight: 800,
      location: {
        hostname: host,
        host,
        pathname: "/search",
        href: href || `https://${host}/search?udm=50`,
      },
      getComputedStyle: () => ({ display: "block", visibility: "visible" }),
    },
    document: dom.document,
    Event: class { constructor(t) { this.type = t; } },
    InputEvent: class { constructor(t) { this.type = t; } },
    chrome: {
      runtime: { id: "ext-qb" },
      storage: {
        local: {
          get: (_k, cb) => cb?.(storage),
          set: (obj, cb) => { Object.assign(storage, obj); cb?.(); },
          remove: (k) => { delete storage[k]; },
        },
      },
    },
    setTimeout(fn) { fn(); return 1; },
    clearTimeout() {},
    setInterval(fn) { intervals.push(fn); return intervals.length; },
    clearInterval() {},
  };
  vm.createContext(sandbox);
  const exportsMap = runModuleInContext(
    path.join(EXT_DIR, "src/content/quick_bar.ts"),
    sandbox
  );
  return { ...dom, ...exportsMap, storage, intervals, captureListeners };
}
test("ChromeAI-Assistant : file d'attente interactive, fusion brouillon et déduplication", () => {
  const env = buildQueueAndBudgetEnv();
  const { createElement, body, AssistantQuickBar, intervals } = env;
  const bar = new AssistantQuickBar();
  let sentCount = 0;

  const box = createElement("DIV");
  const plus = createElement("BUTTON", "+");
  plus.setAttribute("aria-label", "Ajouter");
  const input = createElement("TEXTAREA");
  input.id = "chat-input";
  const sendBtn = createElement("BUTTON", "Envoyer");
  sendBtn.setAttribute("aria-label", "Envoyer");
  sendBtn.addEventListener("click", () => { sentCount += 1; });
  box.append(plus, input, sendBtn);
  body.appendChild(box);
  bar.mount();

  input.value = "Mon brouillon en cours";
  bar.chat.promptQueue.lastUserTypingAt = Date.now();
  assert.equal(bar.chat.insertPrompt("Erreur de syntaxe détectée (1)", true), true);
  assert.equal(bar.chat.insertPrompt("Erreur de syntaxe détectée (2)", true), true);
  assert.equal(bar.chat.promptQueue.queue.length, 1, "Déduplication auto_fix_syntax");

  assert.equal(bar.chat.insertPrompt("Continue", true), true);
  assert.equal(bar.chat.promptQueue.queue.length, 2);
  const pill = body.querySelector(".gmc-prompt-queue-pill");
  assert.ok(pill && pill.textContent.includes("2 messages en attente"));

  pill.querySelector(".gmc-queue-merge").click();
  assert.ok(input.value.startsWith("Mon brouillon en cours\n\nErreur de syntaxe"));
  assert.equal(sentCount, 0, "La fusion ne soumet pas automatiquement le brouillon");
  assert.equal(bar.chat.promptQueue.queue.length, 1);

  input.value = "";
  bar.chat.promptQueue.lastUserTypingAt = 0;
  intervals.forEach((fn) => fn());
  assert.equal(sentCount, 1, "Libération automatique dès que le brouillon est effacé");
  assert.equal(body.querySelector(".gmc-prompt-queue-pill"), null);
});
test("ChromeAI-Assistant : budget DeepSeek 128k, teintes 40%/70%, pièces jointes et persistance", () => {
  const dsHost = ["chat", "deepseek", "com"].join(".");
  const env = buildQueueAndBudgetEnv(dsHost, `https://${dsHost}/a/chat/s/conv-42`);
  const { createElement, body, AssistantQuickBar, storage, captureListeners } = env;
  const bar = new AssistantQuickBar();

  const box = createElement("DIV");
  const plus = createElement("BUTTON", "+");
  plus.setAttribute("aria-label", "Ajouter");
  const input = createElement("TEXTAREA");
  const sendBtn = createElement("BUTTON", "Envoyer");
  sendBtn.setAttribute("aria-label", "Envoyer");
  box.append(plus, input, sendBtn);
  body.appendChild(box);
  bar.mount();

  assert.equal(bar.budget.getMaxContextTokens(), 128000, "Plafond 128k sur DeepSeek");
  assert.equal(bar.budget.getConversationKey(), "deepseek:conv-42");
  assert.equal(bar.budget.getRecommendedExportMode(), "full");
  assert.ok(box.classList.contains("gmc-composer-budget-green"));

  const fileInput = createElement("INPUT");
  fileInput.type = "file";
  fileInput.files = [{ name: "export_part1.txt", size: 190000 }];
  for (const fn of captureListeners.change || []) {
    fn({ target: fileInput });
  }
  assert.equal(bar.budget.getRecommendedExportMode(), "skeleton", "Basculé en skeleton >= 40%");
  assert.ok(box.classList.contains("gmc-composer-budget-orange"));
  assert.ok(bar.composer.tokenPillEl.classList.contains("state-warn"));

  bar.budget.recordPayload("x".repeat(160000));
  bar.composer.syncTokenPillDisplay();
  assert.ok(bar.composer.tokenPillEl.classList.contains("state-fail"));

  const reloaded = new AssistantQuickBar();
  reloaded.budget.syncFromStorage();
  assert.ok(
    reloaded.budget.state.promptTokens >= bar.budget.state.promptTokens,
    "Restauration monotone depuis chrome.storage.local"
  );
  assert.ok(Object.keys(storage.gmcTokenBudgetsByConv || {}).includes("deepseek:conv-42"));
});

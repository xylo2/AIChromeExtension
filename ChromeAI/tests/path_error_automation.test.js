// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");

const EXTENSION_DIR = path.resolve(__dirname, "..");

function loadAutomationHelper(sandboxOverrides = {}) {
  const sandbox = {
    window: {},
    require,
    __dirname: EXTENSION_DIR,
    chrome: { storage: { local: { set: () => {}, get: (_k, cb) => cb({}) } } },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    ...sandboxOverrides,
  };
  vm.createContext(sandbox);

  const { PromptTemplatesManager } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/prompts/prompt_templates.ts"),
    sandbox
  );
  sandbox.window.GmcPromptTemplatesManager = PromptTemplatesManager;

  const { ContentAutomationHelper } = runModuleInContext(
    path.join(EXTENSION_DIR, "src/content/automation/content_automation.ts"),
    sandbox
  );
  return ContentAutomationHelper;
}

test("ContentAutomationHelper signale automatiquement à l'IA les emplacements hors workspace", () => {
  const Helper = loadAutomationHelper();
  const sentPrompts = [];
  const bgRequests = [];
  let resetQuotaCalls = 0;

  const helper = new Helper({
    els: {},
    blockManager: { resetAutoSuiteQuota: () => { resetQuotaCalls += 1; } },
    chatInjector: {
      insertPrompt: (prompt, opts) => {
        sentPrompts.push({ prompt, opts });
        return true;
      },
    },
    sendBgMessage: (msg, cb) => {
      bgRequests.push(msg);
      if (msg.type === "GET_PATH_ERROR") {
        cb({
          ok: true,
          path_error: {
            headers: ["MauvaisProjet/src/main.py"],
            allowed_projects: ["AudioTranscriber", "tools"],
          },
        });
      }
    },
    tokenBudget: { recordPayload: () => {} },
    updateIndicators: () => {},
    getWatcherState: () => ({ running: true, hasPathError: true }),
  });

  const state = {
    running: true,
    hasPathError: true,
    hasSyntaxError: false,
    lastEvent: "[BLOQUÉ] Répertoire racine 'MauvaisProjet' absent du workspace",
  };

  helper.evaluateState(state);
  helper.evaluateState(state);

  assert.equal(bgRequests.length, 1);
  assert.equal(bgRequests.at(0).type, "GET_PATH_ERROR");
  assert.equal(resetQuotaCalls, 1);
  assert.equal(sentPrompts.length, 1);
  assert.match(sentPrompts.at(0).prompt, /MauvaisProjet\/src\/main\.py/);
  assert.match(sentPrompts.at(0).prompt, /AudioTranscriber/);
  assert.match(sentPrompts.at(0).prompt, /tools/);
});

test("ContentAutomationHelper demande un meilleur découpage et le fichier intégral sur erreur de syntaxe", () => {
  const Helper = loadAutomationHelper();
  const sentPrompts = [];

  const helper = new Helper({
    els: {},
    blockManager: { resetAutoSuiteQuota: () => {} },
    chatInjector: { insertPrompt: (prompt) => { sentPrompts.push(prompt); return true; } },
    sendBgMessage: (msg, cb) => {
      if (msg.type === "GET_SYNTAX_ERROR") {
        cb({
          ok: true,
          syntax_error: {
            file: "ProjetA/broken.py",
            line: 2,
            message: "invalid syntax (ligne 2)",
            snippet: "> 2: def broken_fn(:",
          },
        });
      }
    },
    tokenBudget: { recordPayload: () => {} },
    updateIndicators: () => {},
    getWatcherState: () => ({ running: true, hasSyntaxError: true }),
  });

  helper.evaluateState({
    running: true,
    hasPathError: false,
    hasSyntaxError: true,
    lastEvent: "[SYNTAXE] ProjetA/broken.py (ligne 2)",
  });

  assert.equal(sentPrompts.length, 1);
  assert.match(sentPrompts.at(0), /ProjetA\/broken\.py/);
  assert.match(sentPrompts.at(0), /mieux découper les blocs/);
});

test("ContentAutomationHelper signale automatiquement à l'IA les en-têtes FILE/FILE_PART cassés", () => {
  const Helper = loadAutomationHelper();
  const sentPrompts = [];
  const bgRequests = [];

  const helper = new Helper({
    els: {},
    blockManager: { resetAutoSuiteQuota: () => {} },
    chatInjector: { insertPrompt: (prompt) => { sentPrompts.push(prompt); return true; } },
    sendBgMessage: (msg, cb) => {
      bgRequests.push(msg);
      if (msg.type === "GET_HEADER_ERROR") {
        cb({ ok: true, header_error: { headers: ["=== FILE_PART: ProjetA/app.py"] } });
      }
    },
    tokenBudget: { recordPayload: () => {} },
    updateIndicators: () => {},
    getWatcherState: () => ({ running: true, hasHeaderError: true }),
  });

  helper.evaluateState({
    running: true,
    hasHeaderError: true,
    hasPathError: false,
    hasSyntaxError: false,
    lastEvent: "[ENTÊTE CASSÉ] === FILE_PART: ProjetA/app.py",
  });

  assert.equal(bgRequests.at(0).type, "GET_HEADER_ERROR");
  assert.equal(sentPrompts.length, 1);
  assert.match(sentPrompts.at(0), /En-tête\(s\) FILE \/ FILE_PART malformé\(s\)/);
  assert.match(sentPrompts.at(0), /ProjetA\/app\.py/);
});

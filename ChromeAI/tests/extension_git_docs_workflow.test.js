// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXTENSION_DIR = path.resolve(__dirname, "..");

test("Workflow Git Diff -> Docs & Commit + pièce jointe contexte sur Générer commit", () => {
  const { document, body, createElement } = createDomEnvironment();
  const dropped = [], prompts = [];
  const sandbox = {
    window: {},
    require,
    __dirname: EXTENSION_DIR,
    document,
    chrome: {
      storage: { local: { set() {}, remove() {} } },
      runtime: {
        id: "ext-test",
        sendMessage(msg, cb) {
          if (msg.type === "GIT_COMMIT_CONTEXT") {
            cb?.({
              ok: true, filename: "git_commit_context.txt",
              content: "=== GIT STATUS ===\nM TODO.md\n\n--- tools/TODO.md ---"
            });
            return;
          }
          cb?.({ ok: true, content: "diff --git a/x b/x" });
        }
      }
    },
    setTimeout() { return 1; },
    clearTimeout() {}
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const { SpillDetector } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/parser/spill_detector.ts"), sandbox);
  const { PromptTemplatesManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/prompts/prompt_templates.ts"), sandbox);
  const { GitPanelManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/git/git_panel.ts"), sandbox);
  const { ComposerQuickButtonsManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/composer/composer_ui.ts"), sandbox);

  const fakeChat = {
    findChatInputElement: () => null,
    dropFile(name, content, auto) { dropped.push({ name, content, auto }); return true; },
    insertPrompt(txt, opts) { prompts.push({ txt, opts }); return true; }
  };
  const templates = new PromptTemplatesManager();
  assert.equal(templates.renderOrAlert("inexistant_prompt_id"), "");
  assert.ok(body.querySelector(".gmc-missing-prompt-panel"));

  const gitMgr = new GitPanelManager(new SpillDetector(), fakeChat, null, templates);
  gitMgr.open([{ status: "M", path: "ChromeAI/git_panel.js" }], "tools");
  const docsBtn = gitMgr.panelEl.children.at(2).children.at(2);
  assert.equal(docsBtn.textContent, "📝 Diff -> Docs & Commit");
  docsBtn.click();
  assert.match(prompts.at(0).txt, /Analyse le diff complet/);

  gitMgr.requestCommitMessageWithContext();
  assert.equal(dropped.at(-1).name, "git_commit_context.txt");
  assert.match(dropped.at(-1).content, /--- tools\/TODO\.md ---/);
  assert.match(prompts.at(-1).txt, /git_commit_context\.txt/);

  const composer = new ComposerQuickButtonsManager(
    fakeChat, createElement("DIV"), createElement("BUTTON")
  );
  assert.equal(
    composer.resolveGuidedAction({
      watcherState: { running: true, lastEvent: "[OK] TODO.md" },
      canCommitMsg: true
    }),
    null
  );
  assert.equal(
    composer.resolveGuidedAction({ watcherState: { running: true, hasSyntaxError: true } }).id,
    "fix_syntax"
  );
});
test("Lot D : scanJournalBlocks, bouton CI GitHub, bloc code commit et préfixe TODO", async () => {
  const { document, body, createElement } = createDomEnvironment();
  const runtimeCalls = [], openedUrls = [], prompts = [];

  const preJournal = createElement(
    "PRE",
    "=== JOURNAL_ENTRY ===\nsession_start: 2026-12-10 15:59\n=== END_JOURNAL ==="
  );
  const parentWrap = createElement("DIV");
  parentWrap.appendChild(preJournal);
  body.appendChild(parentWrap);

  const sandbox = {
    window: { open: (u) => openedUrls.push(u) },
    document,
    setTimeout() { return 1; },
    clearTimeout() {},
    chrome: {
      runtime: {
        id: "ext-1",
        sendMessage(msg, cb) {
          runtimeCalls.push(msg);
          if (msg.type === "JOURNAL_ENTRY") cb({ ok: true, duration: "~12 min" });
          else if (msg.type === "GIT_PUSH") {
            cb({ ok: true, output: "pushed", ci_url: "https://example.org" });
          } else cb({ ok: true, content: "diff" });
        }
      }
    }
  };
  vm.createContext(sandbox);

  const { SpillDetector } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/parser/spill_detector.ts"), sandbox);
  const { PromptTemplatesManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/prompts/prompt_templates.ts"), sandbox);
  const { GitPanelManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/git/git_panel.ts"), sandbox);
  const { TodoPanelManager } = runModuleInContext(path.join(EXTENSION_DIR, "src/content/panels/todo_panel.ts"), sandbox);

  const tplMgr = new PromptTemplatesManager();
  const gvBody = fs.readFileSync(path.join(EXTENSION_DIR, "prompts", "git_verify.md"), "utf8");
  const gcBody = fs.readFileSync(path.join(EXTENSION_DIR, "prompts", "git_commit_only.md"), "utf8");
  tplMgr.templates = [
    { id: "git_verify", content: gvBody },
    { id: "git_commit_only", content: gcBody }
  ];
  assert.match(gvBody, /=== JOURNAL_ENTRY ===/);
  assert.match(gcBody, /bloc de code Markdown/);

  const fakeChat = { dropFile() { return true; }, insertPrompt(txt) { prompts.push(txt); return true; } };
  const gitMgr = new GitPanelManager(new SpillDetector(), fakeChat, null, tplMgr);
  gitMgr.scanCommitBlocks();

  const actionBar = parentWrap.querySelector(".gmc-commit-action-bar");
  assert.equal(actionBar.children.length, 2);
  actionBar.children.at(0).click();
  assert.equal(runtimeCalls.at(0).type, "JOURNAL_ENTRY");
  assert.match(actionBar.children.at(0).textContent, /~12 min/);
  actionBar.children.at(1).click();
  assert.match(prompts.at(0), /Message de commit final/);
  assert.match(prompts.at(0), /`git_commit_context\.txt`/);

  const pushBar = createElement("DIV");
  const pushBtn = gitMgr.uiHelper.createPushButton(pushBar, gitMgr);
  pushBar.appendChild(pushBtn);
  pushBtn.click();
  const ciBtn = pushBar.querySelector(".gmc-git-ci-btn");
  assert.ok(ciBtn);
  ciBtn.click();
  assert.equal(openedUrls.at(0), "https://example.org");

  const todoMgr = new TodoPanelManager(fakeChat, null, null, () => {});
  todoMgr.projectName = "tools";
  todoMgr.filename = "TODO.md";
  todoMgr.getCurrentContent = () => "- [ ] Tâche";
  await todoMgr.sendToAi();
  assert.match(prompts.at(-1), /`tools\/TODO\.md`/);
});

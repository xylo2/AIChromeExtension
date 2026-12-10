// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A
// Lancer avec : node --test tools/ChromeAI/tests/business_workflows_e2e.test.js

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createIntegratedExtensionEnv } = require("./helpers/real_server_harness");

test("Parcours métier 1 : HTTP direct, acquittement monotone, repli presse-papiers et verrou purge DOM", async () => {
  const env = await createIntegratedExtensionEnv();
  try {
    const { sandbox, wsDir, sendBg } = env;
    const spill = new sandbox.window.GmcSpillDetector();
    const mgr = new sandbox.window.GmcCodeBlockManager(spill, null);

    const payloadOk = [
      "=== FILE_PART: tools/demo_e2e.py | 1/2 ===",
      "def compute(x):",
      "=== END_FILE ===",
      "=== FILE_PART: tools/demo_e2e.py | 2/2 ===",
      "    return x * 2",
      "=== END_FILE ==="
    ].join("\n");

    const res = await sendBg({ type: "PROCESS_CLIPBOARD_DIRECT", text: payloadOk });
    assert.equal(res.ok, true);
    assert.equal(res.updated, 2);
    assert.equal(res.processed_seq, 2);
    const diskPath = path.join(wsDir, "tools", "demo_e2e.py");
    assert.equal(fs.readFileSync(diskPath, "utf8"), "def compute(x):\n    return x * 2\n");

    // Simulation jeton invalide sans hôte natif -> bascule automatique presse-papiers
    env.storage.watcherApiToken = "wrong-token";
    const item = { headerName: "tools/fallback_e2e.py", purged: false, purgeButtons: [] };
    const confirmed = await sandbox.window.GmcBlockAckHelper.copyAndConfirmBeforePurge(
      [item],
      "=== FILE: tools/fallback_e2e.py ===\nVAL = 1\n=== END_FILE ===",
      mgr
    );
    assert.equal(confirmed, true);
    assert.match(env.getClipboard(), /fallback_e2e\.py/);
    assert.equal(fs.existsSync(path.join(wsDir, "tools", "fallback_e2e.py")), false);
  } finally {
    await env.cleanup();
  }
});
test("Parcours métier 2 : Verrou 🔒 .staged, blocage DELETE_FILE, déverrouillage 🔓, .prev et [TRUNC]/[TAILLE]", async () => {
  const env = await createIntegratedExtensionEnv();
  try {
    const { wsDir, sendBg } = env;
    const targetFile = path.join(wsDir, "tools", "locked_mod.py");

    await sendBg({
      type: "PROCESS_CLIPBOARD_DIRECT",
      text: "=== FILE: tools/locked_mod.py ===\nVERSION = 1\n=== END_FILE ==="
    });
    assert.equal(fs.readFileSync(targetFile, "utf8"), "VERSION = 1\n");

    // 1. Verrouillage manuel 🔒 puis mise à jour en 2 parties -> mise en attente .staged
    const lockRes = await sendBg({ type: "TOGGLE_FILE_LOCK", file: "tools/locked_mod.py" });
    assert.equal(lockRes.locked, true);
    await sendBg({
      type: "PROCESS_CLIPBOARD_DIRECT",
      text: "=== FILE_PART: tools/locked_mod.py | 1/2 ===\nVERSION = 2\n=== END_FILE ==="
    });
    await sendBg({
      type: "PROCESS_CLIPBOARD_DIRECT",
      text: "=== FILE_PART: tools/locked_mod.py | 2/2 ===\nMODE = 'staged'\n=== END_FILE ==="
    });
    assert.equal(fs.readFileSync(targetFile, "utf8"), "VERSION = 1\n");

    // 2. Tentative de suppression bloquée tant que verrouillé
    await sendBg({
      type: "PROCESS_CLIPBOARD_DIRECT",
      text: "=== DELETE_FILE: tools/locked_mod.py ===\n=== END_FILE ==="
    });
    assert.equal(fs.existsSync(targetFile), true);

    // 3. Déverrouillage 🔓 -> application .staged + sauvegarde .prev + diff + restauration
    const unlockRes = await sendBg({ type: "TOGGLE_FILE_LOCK", file: "tools/locked_mod.py" });
    assert.equal(unlockRes.locked, false);
    assert.equal(fs.readFileSync(targetFile, "utf8"), "VERSION = 2\nMODE = 'staged'\n");

    const diffRes = await sendBg({ type: "GET_FILE_PREV_DIFF", file: "tools/locked_mod.py" });
    assert.equal(diffRes.ok, true);
    assert.match(diffRes.diff, /-VERSION = 1/);
    assert.match(diffRes.diff, /\+VERSION = 2/);

    const restRes = await sendBg({ type: "RESTORE_FILE_PREV", file: "tools/locked_mod.py" });
    assert.equal(restRes.ok, true);
    assert.equal(fs.readFileSync(targetFile, "utf8"), "VERSION = 1\n");

    // 4. Garde-fou troncature [TRUNC] et dépassement 250 lignes [TAILLE]
    const truncRes = await sendBg({
      type: "PROCESS_CLIPBOARD_DIRECT",
      text: "=== FILE: tools/locked_mod.py ===\n# ... rest of code\n=== END_FILE ==="
    });
    assert.match(truncRes.last_event, /^\[TRUNC\]/);
    assert.equal(fs.readFileSync(targetFile, "utf8"), "VERSION = 1\n");

    const bigBody = Array.from({ length: 255 }, (_, i) => `x_${i} = ${i}`).join("\n");
    const sizeRes = await sendBg({
      type: "PROCESS_CLIPBOARD_DIRECT",
      text: `=== FILE: tools/oversized.py ===\n${bigBody}\n=== END_FILE ===`
    });
    assert.match(sizeRes.last_event, /^\[TAILLE\]/);
  } finally {
    await env.cleanup();
  }
});
test("Parcours métier 3 : Résolution inter-projets des fichiers demandés et exclusion des blocs purgés", async () => {
  const env = await createIntegratedExtensionEnv({ activeProject: "tools" });
  try {
    const { sandbox, wsDir, sendBg } = env;
    fs.writeFileSync(path.join(wsDir, "tools", "service.py"), "def run():\n    return 1\n", "utf8");
    fs.writeFileSync(path.join(wsDir, "tools", "tests", "test_service.py"), "from service import run\n", "utf8");
    fs.writeFileSync(path.join(wsDir, "ProjB", "src", "other_mod.py"), "OTHER = True\n", "utf8");

    const detector = new sandbox.window.GmcFileRequestDetectorManager(
      { dropFile: () => true },
      (msg, cb) => sendBg(msg).then(cb),
      null,
      () => "tools"
    );

    const purgedPre = env.dom.makeNode("PRE", "tools/already_done.py — Contenu copié et purgé");
    purgedPre.setAttribute("data-gmc-purged", "true");
    const c1 = env.dom.makeNode("CODE", "tools/service.py");
    const c2 = env.dom.makeNode("CODE", "src/other_mod.py");
    const turn = env.dom.makeNode(
      "DIV",
      "J'ai livré already_done.py. Peux-tu joindre tools/service.py et src/other_mod.py ?"
    );
    turn.append(purgedPre, c1, c2);
    turn.querySelectorAll = (sel) => {
      if (sel === "pre") return [purgedPre];
      if (sel.includes("code")) return [c1, c2];
      return [];
    };

    const cands = detector.extractCandidatePaths(turn);
    assert.deepEqual(Array.from(cands), ["tools/service.py", "src/other_mod.py"]);

    const resolved = await sendBg({
      type: "RESOLVE_REQUESTED_FILES",
      paths: cands,
      includeTests: true,
      project: "tools"
    });
    assert.equal(resolved.ok, true);
    assert.deepEqual(resolved.found_paths, ["tools/service.py", "ProjB/src/other_mod.py"]);
    assert.deepEqual(resolved.related_test_paths, ["tools/tests/test_service.py"]);
    assert.equal(resolved.suggested_project, "ProjB");
    assert.equal(resolved.file_count, 3);
    assert.match(resolved.content, /--- ProjB\/src\/other_mod\.py ---/);
  } finally {
    await env.cleanup();
  }
});
test("Parcours métier 4 : Cycle ON complet (blocage [ATTENTE], exécution tests réels, KO puis vert)", async () => {
  const env = await createIntegratedExtensionEnv({
    activeProject: "tools",
    testRunner: "tools/run_tests_clip.py"
  });
  try {
    const { sandbox, wsDir, sendBg } = env;
    const runnerPath = path.join(wsDir, "tools", "run_tests_clip.py");
    fs.writeFileSync(
      runnerPath,
      [
        "import os, sys",
        "target = os.path.join(os.path.dirname(__file__), 'calc.py')",
        "ns = {}",
        "exec(open(target, encoding='utf-8').read(), ns)",
        "if ns['add'](2, 3) != 5:",
        "    print('FAIL: test_add (tests.TestCalc.test_add)')",
        "    sys.exit(1)",
        "print('Ran 1 test in 0.001s\\nOK')"
      ].join("\n"),
      "utf8"
    );

    // 1. Partie 1/2 reçue -> [ATTENTE] bloque le lancement des tests
    const waitRes = await sendBg({
      type: "PROCESS_CLIPBOARD_DIRECT",
      text: "=== FILE_PART: tools/calc.py | 1/2 ===\ndef add(a, b):\n=== END_FILE ==="
    });
    assert.match(waitRes.last_event, /^\[ATTENTE\] tools\/calc\.py/);
    const stWait = { running: true, hasRunTestsClip: true, lastEvent: waitRes.last_event, recentEvents: waitRes.recent_events };
    const prompts = [];
    const fakeChat = {
      insertPrompt: (txt) => { prompts.push(txt); return true; },
      insertTestResults: (txt) => { prompts.push(txt); return true; }
    };
    const testCtrl = new sandbox.window.GmcTestActionsController(
      fakeChat,
      (msg, cb) => sendBg(msg).then(cb),
      () => {},
      {
        testsBtn: env.dom.makeNode("BUTTON"),
        rerunFailedBtn: env.dom.makeNode("BUTTON"),
        coverageBtn: env.dom.makeNode("BUTTON")
      },
      () => stWait,
      () => {}
    );
    assert.match(testCtrl.getBlockingStatusReason(), /calc\.py/);

    // 2. Partie 2/2 buguée (return a - b) -> [COMPLET], exécution réelle des tests -> KO
    const doneRes = await sendBg({
      type: "PROCESS_CLIPBOARD_DIRECT",
      text: "=== FILE_PART: tools/calc.py | 2/2 ===\n    return a - b\n=== END_FILE ==="
    });
    assert.equal(doneRes.last_event, "[COMPLET] tools/calc.py (partie 2/2 reçue -> 2/2)");

    const failRun = await sendBg({ type: "RUN_PROJECT_TESTS", injectIntoActiveTab: false });
    assert.equal(failRun.ok, true);
    assert.equal(failRun.passed, false);
    assert.match(failRun.output, /FAIL: test_add/);

    // 3. Correction appliquée -> exécution réelle -> Tests OK + question pertinence Cycle ON
    await sendBg({
      type: "PROCESS_CLIPBOARD_DIRECT",
      text: "=== FILE: tools/calc.py ===\ndef add(a, b):\n    return a + b\n=== END_FILE ==="
    });
    const passRun = await sendBg({ type: "RUN_PROJECT_TESTS", injectIntoActiveTab: false });
    assert.equal(passRun.passed, true);

    const cycle = new sandbox.window.GmcCycleAutomationHelper({
      ctx: {
        chatInjector: fakeChat,
        updateIndicators() {},
        blockManager: { resetAutoSuiteQuota() {} }
      },
      syncToggleButtons() {}
    });
    cycle.enabled = true;
    cycle.onAutoTestRunResult(passRun.passed);
    assert.equal(prompts.at(-1), "Les tests sont OK. Les tests sont-ils pertinents ?");
    assert.equal(cycle.enabled, false);
  } finally {
    await env.cleanup();
  }
});
test("Parcours métier 5 : Résilience cycle de vie Service Worker (EOF pipe) et refus popin tests hors ligne", async () => {
  const env = await createIntegratedExtensionEnv({ activeProject: "tools" });
  try {
    const { sandbox, srv, bgService, resolvePythonBin } = env;
    const { spawnSync } = require("node:child_process");
    const watchClipDir = path.resolve(__dirname, "..", "..", "watch_clipboard");

    // 1. Simule un EOF sur le pipe Native Messaging watch_lifecycle (veille Service Worker Chrome)
    // avec WATCH_CLIPBOARD_AUTO_EXIT=0 -> le StatusServer réel ne doit JAMAIS recevoir SIGINT
    const pyCheck = [
      "import sys",
      "sys.path.insert(0, sys.argv.pop(1))",
      "from clipboard_watcher.win32_process_helper import stop_watcher_after_pipe_eof",
      "stopped = stop_watcher_after_pipe_eof(int(sys.argv.pop(1)), [sys.argv.pop(1)], '', lambda _e: False, grace_sec=0.0)",
      "assert stopped is False, 'Le watcher ne doit pas etre arrete sur veille SW'"
    ].join("; ");
    const pyRes = spawnSync(
      resolvePythonBin(),
      ["-c", pyCheck, watchClipDir, String(srv.port), srv.apiToken],
      { encoding: "utf8", env: { ...process.env, WATCH_CLIPBOARD_AUTO_EXIT: "0" } }
    );
    assert.equal(pyRes.status, 0, pyRes.stderr);

    // Le serveur HTTP réel est toujours en ligne et répond /status
    const httpRes = await fetch(`${env.baseUrl}/status`, { headers: { "X-Watcher-Token": srv.apiToken } });
    const httpJson = await httpRes.json();
    assert.equal(httpJson.status, "running");

    // 2. Si le serveur devient injoignable au clic sur 'Lancer les tests',
    // aucune popin vide 'Aucun paramètre CLI' ne doit s'ouvrir
    sandbox.fetch = async () => { throw new Error("ECONNREFUSED"); };
    const testsBtn = env.dom.makeNode("BUTTON");
    const testCtrl = new sandbox.window.GmcTestActionsController(
      { insertTestResults: () => true },
      (msg, cb) => bgService.handleMessage(msg, cb),
      (btn, _st, lbl) => { if (lbl) btn.textContent = lbl; },
      { testsBtn, rerunFailedBtn: env.dom.makeNode("BUTTON"), coverageBtn: env.dom.makeNode("BUTTON") },
      () => ({ running: true, hasRunTestsClip: true }),
      () => {}
    );
    testCtrl.openTestArgsOrStart(true, false, 1);
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(testCtrl.argsMenu.menuEl, null);
    assert.equal(testsBtn.textContent, "❌ Watcher hors ligne");
  } finally {
    await env.cleanup();
  }
});

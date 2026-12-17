// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Chargeur de modules JS/TS pour les tests Node.js via esbuild + vm. */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

let esbuildMod = null;
try {
  esbuildMod = require("esbuild");
  const nodeTest = require("node:test");
  let activeWatchdog = null;
  if (typeof nodeTest?.beforeEach === "function" && typeof nodeTest?.afterEach === "function") {
    nodeTest.beforeEach((ctx) => {
      if (activeWatchdog) clearTimeout(activeWatchdog);
      const testName = ctx?.name || "test inconnu";
      activeWatchdog = setTimeout(() => {
        process.stderr.write(`\n[TIMEOUT > 12s] Test bloqué : ${testName}\n`);
        try { esbuildMod?.stop?.(); } catch (_e) {}
        process.exit(1);
      }, 12000);
      activeWatchdog.unref?.();
    });
    nodeTest.afterEach(() => {
      if (activeWatchdog) {
        clearTimeout(activeWatchdog);
        activeWatchdog = null;
      }
    });
  }
  if (typeof nodeTest?.after === "function") {
    nodeTest.after(() => {
      try { esbuildMod?.stop?.(); } catch (_e) {}
      const t = setTimeout(() => process.exit(0), 150);
      t.unref?.();
    });
  }
} catch (_err) {
  esbuildMod = null;
}

const EXT_ROOT = path.resolve(__dirname, "..", "..");

/** Résout le chemin réel d'un import relatif (.ts, .js ou index.ts). */
function resolveImportFile(fromDir, spec) {
  const base = path.resolve(fromDir, spec);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.js`,
    path.join(base, "index.ts"),
    path.join(base, "index.js")
  ];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

/** Exécute un module et ses dépendances locales dans le contexte VM. */
function runModuleInContext(filePath, sandbox, cache = new Map()) {
  const absPath = path.resolve(filePath);
  if (cache.has(absPath)) return cache.get(absPath);
  const modObj = { exports: {} };
  cache.set(absPath, modObj.exports);
  const raw = fs.readFileSync(absPath, "utf-8");
  const hasEsSyntax = /^\s*(?:import|export)\b/m.test(raw) || absPath.endsWith(".ts");
  if (!hasEsSyntax || !esbuildMod) {
    vm.runInContext(raw, sandbox, { filename: absPath });
    return modObj.exports;
  }
  const res = esbuildMod.transformSync(raw, {
    loader: absPath.endsWith(".ts") ? "ts" : "js",
    format: "cjs",
    target: "es2022"
  });
  const baseReq = sandbox.require || require;
  /** Résout les imports relatifs JS/TS dans le même contexte VM. */
  const scopedRequire = (spec) => {
    if (typeof spec === "string" && spec.startsWith(".")) {
      const target = resolveImportFile(path.dirname(absPath), spec);
      if (target) return runModuleInContext(target, sandbox, cache);
    }
    return baseReq(spec);
  };
  const wrapper = `(function(exports, require, module){${res.code}\n})`;
  const fn = vm.runInContext(wrapper, sandbox, { filename: absPath });
  fn(modObj.exports, scopedRequire, modObj);
  cache.set(absPath, modObj.exports);
  Object.assign(sandbox, modObj.exports);
  return modObj.exports;
}

module.exports = { EXT_ROOT, runModuleInContext };

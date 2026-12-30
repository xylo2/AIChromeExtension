// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const vm = require("node:vm");
const esbuild = require("esbuild");

/** Charge un module TypeScript et ses imports dans la sandbox via Module._compile. */
function runModuleInContext(entryPath, sandbox) {
  const cache = new Map();
  const loadTs = (filePath) => {
    const absPath = path.resolve(filePath);
    if (cache.has(absPath)) return cache.get(absPath).exports;
    const mod = new Module(absPath);
    mod.filename = absPath;
    mod.paths = Module._nodeModulePaths(path.dirname(absPath));
    cache.set(absPath, mod);
    const src = fs.readFileSync(absPath, "utf8");
    const out = esbuild.transformSync(src, {
      loader: "ts",
      format: "cjs",
      sourcemap: "inline",
      sourcefile: absPath,
      target: ["chrome120"],
    });
    mod.require = (spec) => {
      if (!spec.startsWith(".")) return require(spec);
      const base = path.resolve(path.dirname(absPath), spec);
      const candidates = [base, `${base}.ts`, path.join(base, "index.ts")];
      const target = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
      return target ? loadTs(target) : require(base);
    };
    const wrapped = Module.wrap(out.code);
    const fn = vm.runInContext(wrapped, sandbox, { filename: absPath });
    fn.call(mod.exports, mod.exports, mod.require, mod, absPath, path.dirname(absPath));
    mod.loaded = true;
    return mod.exports;
  };
  return loadTs(entryPath);
}

module.exports = { runModuleInContext };

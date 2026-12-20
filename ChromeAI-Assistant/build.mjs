// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import * as esbuild from "esbuild";
import * as fs from "node:fs";

const promptsDir = new URL("./prompts/", import.meta.url);
if (fs.existsSync(promptsDir)) {
  const mdFiles = fs.readdirSync(promptsDir).filter((f) => f.endsWith(".md")).sort();
  fs.writeFileSync(new URL("./prompts/index.json", import.meta.url), JSON.stringify(mdFiles, null, 2) + "\n", "utf8");
}

await esbuild.build({
  entryPoints: { content: "src/content/index.ts" },
  bundle: true,
  outdir: "dist",
  format: "iife",
  target: "chrome120",
  sourcemap: true
});

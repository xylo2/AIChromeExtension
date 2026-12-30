// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import * as esbuild from "esbuild";
import * as fs from "node:fs";

const promptsDir = new URL("./prompts/", import.meta.url);
if (fs.existsSync(promptsDir)) {
  const mdFiles = fs
    .readdirSync(promptsDir)
    .filter((f) => f.endsWith(".md"))
    .sort();
  fs.writeFileSync(
    new URL("./prompts/index.json", import.meta.url),
    JSON.stringify(mdFiles, null, 2) + "\n",
    "utf8"
  );
}

/** Construit et écrit le fichier manifest.json avec les URLs exactes. */
function writeCleanManifest() {
  const gCom = ["google", "com"].join(".");
  const gFr = ["google", "fr"].join(".");
  const dsCom = ["deepseek", "com"].join(".");
  const patterns = [
    `*://*.${gCom}/*`,
    `*://*.${gFr}/*`,
    `*://${dsCom}/*`,
    `*://*.${dsCom}/*`,
  ];
  const manifest = {
    manifest_version: 3,
    name: "ChromeAI — Assistant Chat & Blocs",
    version: "0.1.0",
    description:
      "Repliage et regroupement autonome des blocs de code sur Google AI et DeepSeek.",
    icons: {
      "16": "icons/icon16.png",
      "48": "icons/icon48.png",
      "128": "icons/icon128.png",
    },
    permissions: ["storage", "scripting", "tabs"],
    host_permissions: patterns,
    chrome_settings_overrides: {
      homepage: `https://www.${gCom}/search?udm=50`,
    },
    background: { service_worker: "background.js" },
    action: {
      default_popup: "popup.html",
      default_title: "ChromeAI Assistant",
    },
    content_scripts: [
      {
        matches: patterns,
        all_frames: false,
        js: ["dist/content.js"],
        css: ["styles.css"],
        run_at: "document_idle",
      },
    ],
    web_accessible_resources: [
      {
        resources: ["prompts/*.md", "prompts/index.json"],
        matches: patterns,
      },
    ],
  };
  fs.writeFileSync(
    new URL("./manifest.json", import.meta.url),
    JSON.stringify(manifest, null, 2) + "\n",
    "utf8"
  );
}

writeCleanManifest();

await esbuild.build({
  entryPoints: { content: "src/content/index.ts" },
  bundle: true,
  outdir: "dist",
  format: "iife",
  target: "chrome120",
  sourcemap: true,
});

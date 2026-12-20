import * as esbuild from "esbuild";
await esbuild.build({
  entryPoints: { content: "src/content/index.ts" },
  bundle: true,
  outdir: "dist",
  format: "iife",
  target: "chrome120",
  sourcemap: true
});

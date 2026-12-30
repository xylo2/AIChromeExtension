// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");

const EXT_DIR = path.resolve(__dirname, "..");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

/** Charge src/content/index.ts avec suivi des infobulles et téléchargements. */
function buildSvgAndProseSandbox(copiedOut = []) {
  const entryPath = path.join(EXT_DIR, "src", "content", "index.ts");
  const dom = createDomEnvironment();
  let observerCb = null;
  const downloads = [];
  const googleHost = ["www", "google", "com"].join(".");
  const sandbox = {
    window: {
      location: {
        hostname: googleHost,
        href: "https://" + googleHost + "/search?udm=50",
        pathname: "/search",
        host: googleHost,
      },
      innerWidth: 1000,
      innerHeight: 800,
      addEventListener() {},
      removeEventListener() {},
      getComputedStyle: () => ({ display: "block", visibility: "visible" }),
    },
    document: dom.document,
    MutationObserver: class {
      constructor(cb) { observerCb = cb; }
      observe() {}
      disconnect() {}
    },
    navigator: {
      clipboard: { async writeText(txt) { copiedOut.push(txt); } },
    },
    URL: {
      createObjectURL(blob) { downloads.push(blob); return "blob:svg"; },
      revokeObjectURL() {},
    },
    Blob: class { constructor(parts) { this.text = parts.join(""); } },
    chrome: {
      runtime: { id: "ext-svg", getURL: (p) => p },
      storage: {
        local: { get: (_k, cb) => cb?.({ gmcAssistantEnabled: true }), set: () => {} },
        onChanged: { addListener() {} },
      },
    },
    setTimeout(fn) { fn(); return 1; },
    clearTimeout() {},
    clearInterval() {},
    console,
  };
  vm.createContext(sandbox);
  runModuleInContext(entryPath, sandbox);
  dom.triggerMutation = () => observerCb?.([]);
  return { ...dom, downloads };
}
test("ChromeAI-Assistant : assainissement XSS SVG, survol aux bords et bloc SVG autonome", () => {
  const env = buildSvgAndProseSandbox();
  const { createElement } = env;
  const turn = createElement("DIV");
  turn.setAttribute("data-scope-id", "turn");
  const unsafeSvg = [
    '<svg viewBox="0 0 100 100" onload="alert(1)">',
    "<style>@import url('https://evil.invalid'); .a { fill: url(#grad1); }</style>",
    "<script>window.pwned = true;</script>",
    "<foreignObject><body>XSS</body></foreignObject>",
    '<a href="https://evil.invalid"><rect width="10" height="10"/></a>',
    '<use href="#grad1"/>',
    '<circle fill="url(#grad1)" r="20"/>',
    "</svg>",
  ].join("");
  const preStandalone = createElement("PRE", unsafeSvg);
  const mouseListeners = {};
  const origAdd = preStandalone.addEventListener.bind(preStandalone);
  preStandalone.addEventListener = (ev, fn) => {
    mouseListeners[ev] = fn;
    return origAdd(ev, fn);
  };
  turn.appendChild(preStandalone);
  env.body.appendChild(turn);
  env.triggerMutation();

  const dlBtn = env.body.querySelector(".gmc-svg-standalone-dl");
  assert.ok(dlBtn, "Bouton de téléchargement ajouté sur un <pre> SVG autonome");
  dlBtn.click();
  assert.equal(env.downloads.length, 1);
  const exported = env.downloads[0].text;
  assert.ok(!exported.includes("<script"), "Balise script supprimée");
  assert.ok(!exported.includes("foreignObject"), "foreignObject supprimé");
  assert.ok(!exported.includes("onload="), "Attribut onload supprimé");
  assert.ok(!exported.includes("evil.invalid"), "Lien externe et @import supprimés");
  assert.ok(exported.includes("#grad1"), "Référence interne #grad1 conservée");

  mouseListeners.mouseenter({ clientX: 960, clientY: 760 });
  const tip = env.body.querySelector(".gmc-svg-preview-tooltip");
  assert.ok(tip && tip.style.display === "flex", "Infobulle SVG affichée au survol");
  assert.ok(parseInt(tip.style.left, 10) < 960, "Infobulle recalée à gauche près du bord");
  assert.ok(parseInt(tip.style.top, 10) < 760, "Infobulle recalée en haut près du bord");

  mouseListeners.mousemove({ clientX: 120, clientY: 100 });
  assert.equal(tip.style.left, "134px");
  mouseListeners.mouseleave();
  assert.equal(tip.style.display, "none", "Infobulle masquée à la sortie du curseur");
});
test("ChromeAI-Assistant : extraction prose après END_FILE et débordement Markdown", async () => {
  const copied = [];
  const env = buildSvgAndProseSandbox(copied);
  const { createElement } = env;
  const turn = createElement("DIV");
  turn.setAttribute("data-scope-id", "turn");

  const preTrailing = createElement(
    "PRE",
    [
      "=== FILE: src/clean.py ===",
      "VAL = 42",
      "=== END_FILE ===",
      "Explication finale avalée par erreur.",
      "</FollowUp>",
    ].join("\n")
  );

  const preMd = createElement("PRE", "=== FILE: docs/GUIDE.md ===\n# Titre principal");
  const h2 = createElement("H2", "Sous-titre");
  const ul = createElement("UL");
  ul.append(createElement("LI", "Point A"), createElement("LI", "Point B"));
  const ol = createElement("OL");
  ol.append(createElement("LI", "Étape 1"));
  const quote = createElement("BLOCKQUOTE", "Note importante");
  const endTag = createElement("P", "=== END_FILE ===");

  turn.append(preTrailing, preMd, h2, ul, ol, quote, endTag);
  env.body.appendChild(turn);
  env.triggerMutation();

  const trailingBox = env.body.querySelector(".gmc-assistant-trailing");
  assert.ok(trailingBox, "La prose finale est réaffichée sous la carte");
  assert.equal(trailingBox.textContent, "Explication finale avalée par erreur.");

  const copyBtns = env.body
    .querySelectorAll("button")
    .filter((b) => b.textContent.includes("Copier"));
  assert.equal(copyBtns.length, 2);

  copyBtns[0].click();
  await new Promise((r) => setImmediate(r));
  assert.ok(!copied[0].includes("Explication finale"), "La prose finale ne pollue pas le code copié");
  assert.ok(copied[0].endsWith("=== END_FILE ==="));

  copyBtns[1].click();
  await new Promise((r) => setImmediate(r));
  assert.ok(copied[1].includes("## Sous-titre"), "H2 converti en Markdown");
  assert.ok(copied[1].includes("- Point A\n- Point B"), "Liste UL convertie en Markdown");
  assert.ok(copied[1].includes("1. Étape 1"), "Liste OL convertie en Markdown");
  assert.ok(copied[1].includes("> Note importante"), "Citation convertie en Markdown");
});

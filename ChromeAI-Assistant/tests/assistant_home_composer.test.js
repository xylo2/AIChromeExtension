// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { runModuleInContext } = require("./helpers/vm_loader");
const { createDomEnvironment } = require("./helpers/dom_stub");

const EXT_DIR = path.resolve(__dirname, "..");

/** Charge AssistantQuickBar dans un environnement simulant l'accueil udm=50. */
function buildHomeWelcomeEnv() {
  const dom = createDomEnvironment();
  const googleHost = ["www", "google", "com"].join(".");
  const sandbox = {
    window: {
      innerHeight: 900,
      location: {
        hostname: googleHost,
        host: googleHost,
        pathname: "/search",
        href: `https://${googleHost}/search?udm=50`,
      },
      getComputedStyle: () => ({ display: "block", visibility: "visible" }),
    },
    document: dom.document,
    Event: class { constructor(t) { this.type = t; } },
    InputEvent: class { constructor(t) { this.type = t; } },
    chrome: {
      runtime: { id: "ext-home" },
      storage: { local: { get: (_k, cb) => cb?.({}), set: () => {} } },
    },
    setTimeout(fn) { fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
  };
  vm.createContext(sandbox);
  const exportsMap = runModuleInContext(
    path.join(EXT_DIR, "src/content/quick_bar.ts"),
    sandbox
  );
  return { ...dom, ...exportsMap };
}
test("ChromeAI-Assistant : boutons et jauge visibles dès l'accueil udm=50 en haut d'écran", () => {
  const { createElement, body, AssistantQuickBar } = buildHomeWelcomeEnv();

  const searchForm = createElement("FORM");
  searchForm.setAttribute("role", "search");
  searchForm.setAttribute("action", "/search");
  const topSearchInput = createElement("TEXTAREA");
  topSearchInput.getBoundingClientRect = () => ({
    top: 20, bottom: 56, left: 100, width: 400, height: 36,
  });
  searchForm.appendChild(topSearchInput);

  const welcomeBox = createElement("DIV");
  welcomeBox.className = "aim-welcome-composer";
  welcomeBox.getBoundingClientRect = () => ({
    top: 80, bottom: 195, left: 200, width: 660, height: 115,
  });
  const aiInput = createElement("TEXTAREA");
  aiInput.getBoundingClientRect = () => ({
    top: 90, bottom: 132, left: 210, width: 640, height: 42,
  });
  const plusBtn = createElement("BUTTON", "+");
  plusBtn.setAttribute("aria-label", "Ajouter des fichiers");
  plusBtn.getBoundingClientRect = () => ({
    top: 145, bottom: 185, left: 215, width: 40, height: 40,
  });
  const micBtn = createElement("BUTTON");
  micBtn.setAttribute("aria-label", "Utiliser le micro");
  micBtn.getBoundingClientRect = () => ({
    top: 145, bottom: 185, left: 800, width: 40, height: 40,
  });

  welcomeBox.append(aiInput, plusBtn, micBtn);
  body.append(searchForm, welcomeBox);

  const bar = new AssistantQuickBar();
  bar.mount();

  assert.equal(
    searchForm.querySelector(".gmc-composer-quick-group"),
    null,
    "La barre de recherche classique /search est ignorée"
  );
  const quickGroup = welcomeBox.querySelector(".gmc-composer-quick-group");
  assert.ok(
    quickGroup,
    "Les boutons rapides s'affichent sans pièce jointe même si rect.top < 45% de l'écran"
  );
  assert.equal(quickGroup.querySelectorAll("button").length, 4);
  assert.ok(welcomeBox.querySelector(".gmc-budget-pill"), "La jauge de tokens est affichée");
});

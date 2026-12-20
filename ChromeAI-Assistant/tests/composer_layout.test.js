// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import * as esbuild from "esbuild";

/** Attache les méthodes DOM de parcours et de sélection à un nœud simulé. */
function attachDomHelpers(el, children) {
  el.appendChild = (c) => {
    c.parentElement = el;
    c.parentNode = el;
    children.push(c);
    return c;
  };
  el.append = (...nodes) => nodes.forEach((n) => el.appendChild(n));
  el.insertBefore = (n, ref) => {
    n.parentElement = el;
    n.parentNode = el;
    const idx = ref ? children.indexOf(ref) : -1;
    if (idx >= 0) children.splice(idx, 0, n);
    else children.push(n);
    return n;
  };
  el.remove = () => {
    if (!el.parentElement) return;
    const idx = el.parentElement.children.indexOf(el);
    if (idx >= 0) el.parentElement.children.splice(idx, 1);
    el.parentElement = null;
  };
  el.contains = (target) => {
    let cur = target;
    while (cur) {
      if (cur === el) return true;
      cur = cur.parentElement;
    }
    return false;
  };
}

/** Attache les sélecteurs et événements à un nœud simulé. */
function attachQueryAndEvents(el, listeners) {
  el.closest = (sel) => {
    let cur = el;
    while (cur) {
      if (sel.includes("rich-textarea") && cur.tagName === "RICH-TEXTAREA") return cur;
      cur = cur.parentElement;
    }
    return null;
  };
  el.querySelectorAll = (sel) => {
    const out = [];
    const walk = (node) => {
      for (const c of node.children) {
        const isBtn = sel.includes("button") && c.tagName === "BUTTON";
        const isTa = sel.includes("textarea") && c.tagName === "TEXTAREA";
        const isGrp = sel.includes("gmc-composer-quick-group")
          && c.classList.contains("gmc-composer-quick-group");
        if (isBtn || isTa || isGrp) out.push(c);
        walk(c);
      }
    };
    walk(el);
    return out;
  };
  el.querySelector = (sel) => el.querySelectorAll(sel)[0] || null;
  el.addEventListener = (type, fn) => {
    if (!listeners.has(type)) listeners.set(type, []);
    listeners.get(type).push(fn);
  };
  el.click = () => {
    const noop = () => {};
    (listeners.get("click") || []).forEach((fn) => fn({ preventDefault: noop, stopPropagation: noop }));
  };
}
/** Crée un élément DOM léger pour simuler le compositeur Google AI Mode. */
function createMockElement(tag) {
  const attrs = new Map();
  const classes = new Set();
  const children = [];
  const listeners = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    style: {},
    value: "",
    _computedStyle: { display: "block", flexDirection: "row", visibility: "visible" },
    _rect: { top: 613, bottom: 649, left: 205, width: 48, height: 36 },
    textContent: "",
    isConnected: true,
    parentElement: null,
    parentNode: null,
    children,
    childNodes: children,
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      contains: (c) => classes.has(c),
      toggle: (c, f) => (f ? classes.add(c) : classes.delete(c)),
    },
    get className() {
      return Array.from(classes).join(" ");
    },
    set className(v) {
      classes.clear();
      String(v || "").split(/\s+/).filter(Boolean).forEach((x) => classes.add(x));
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) ?? null,
    get nextSibling() {
      if (!el.parentElement) return null;
      const idx = el.parentElement.children.indexOf(el);
      return idx >= 0 ? el.parentElement.children[idx + 1] || null : null;
    },
    getBoundingClientRect: () => el._rect,
    focus: () => {},
    dispatchEvent: () => true,
  };
  attachDomHelpers(el, children);
  attachQueryAndEvents(el, listeners);
  return el;
}

/** Construit la barre inférieure (footer) avec le bouton + du compositeur. */
function buildComposerFooter() {
  const footer = createMockElement("div");
  footer.className = "o8Wipc";
  footer._computedStyle = { display: "flex", flexDirection: "row", visibility: "visible" };
  footer._rect = { top: 613, bottom: 661, left: 205, width: 48, height: 48 };
  const plusOuter = createMockElement("div");
  plusOuter.className = "A918Hf hhGtFb";
  const plusBtn = createMockElement("button");
  plusBtn.setAttribute("aria-label", "Ajouter des fichiers, des outils et sélectionner un modèle");
  plusOuter.appendChild(plusBtn);
  footer.appendChild(plusOuter);
  return { footer, plusOuter };
}
/** Assemble le DOM complet et exécute le bundle dans une sandbox VM. */
function createGoogleAiModeEnv() {
  const built = esbuild.buildSync({
    entryPoints: ["src/content/index.ts"],
    bundle: true,
    write: false,
    format: "iife",
    target: "chrome120",
  });
  const body = createMockElement("body");
  const hiddenWrap = createMockElement("div");
  hiddenWrap._computedStyle = { display: "none", flexDirection: "row", visibility: "hidden" };
  hiddenWrap._rect = { top: 0, bottom: 0, left: 0, width: 0, height: 0 };
  const hiddenEditor = createMockElement("textarea");
  hiddenEditor._rect = { top: 0, bottom: 0, left: 0, width: 0, height: 0 };
  hiddenWrap.appendChild(hiddenEditor);

  const grid = createMockElement("div");
  grid.className = "esoFne";
  grid._computedStyle = { display: "grid", flexDirection: "row", visibility: "visible" };
  const inputArea = createMockElement("div");
  inputArea.className = "yaj8zd";
  inputArea._rect = { top: 553, bottom: 595, left: 213, width: 648, height: 42 };
  const visibleEditor = createMockElement("textarea");
  visibleEditor._rect = { top: 553, bottom: 595, left: 213, width: 648, height: 42 };
  inputArea.appendChild(visibleEditor);

  const initialFooter = buildComposerFooter();
  grid.append(inputArea, initialFooter.footer);
  body.append(hiddenWrap, grid);

  const observers = [];
  const ctx = vm.createContext({
    window: {
      innerHeight: 800,
      location: { hostname: "localhost" },
      getComputedStyle: (el) => el._computedStyle || { display: "block", flexDirection: "row" },
    },
    document: {
      body,
      createElement: createMockElement,
      querySelectorAll: (s) => body.querySelectorAll(s),
      addEventListener: () => {},
      execCommand: () => false,
    },
    chrome: { storage: { local: { get: (_, cb) => cb({}) } } },
    MutationObserver: class {
      constructor(cb) {
        this.cb = cb;
        observers.push(this);
      }
      observe() {}
    },
    Event: class {},
    InputEvent: class {},
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(built.outputFiles[0].text, ctx);
  return { body, grid, inputArea, hiddenEditor, visibleEditor, initialFooter, observers };
}

test("Position à droite du +, action au clic et survie après mutation", () => {
  const { body, grid, inputArea, hiddenEditor, visibleEditor, initialFooter, observers } =
    createGoogleAiModeEnv();
  const group = initialFooter.footer.querySelector(".gmc-composer-quick-group");
  assert.ok(group);
  assert.equal(initialFooter.plusOuter.nextSibling, group);
  assert.equal(inputArea.children.length, 1);

  const ouiBtn = group.querySelectorAll("button").find((b) => b.textContent.includes("Oui"));
  ouiBtn.click();
  assert.equal(visibleEditor.value, "Oui");
  assert.equal(hiddenEditor.value, "");

  initialFooter.footer.remove();
  const nextFooter = buildComposerFooter();
  grid.appendChild(nextFooter.footer);
  observers.forEach((obs) => obs.cb());

  const allGroups = body.querySelectorAll(".gmc-composer-quick-group");
  assert.equal(allGroups.length, 1);
  assert.equal(nextFooter.plusOuter.nextSibling, allGroups[0]);
  assert.match(fs.readFileSync("styles.css", "utf8"), /flex-direction:\s*row/);
});

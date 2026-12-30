// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Vérifie la correspondance simple d'un nœud face à un sélecteur CSS. */
function matchesSimple(el, sel) {
  if (!el || el.nodeType !== 1) return false;
  const s = String(sel || "").trim();
  if (!s || s === "*") return true;
  if (s.includes(",")) {
    return s.split(",").some((part) => matchesSimple(el, part));
  }
  if (s.startsWith("#")) return el.id === s.slice(1);
  if (s.startsWith(".")) return el.classList.contains(s.slice(1));
  const attrRe = /^([a-z0-9_-]*)\[([a-z0-9_-]+)(?:=["']?([^"'\]]+)["']?)?\]$/i;
  const attrMatch = attrRe.exec(s);
  if (attrMatch) {
    const [, tag, attr, val] = attrMatch;
    if (tag && el.tagName !== tag.toUpperCase()) return false;
    const actual = el.getAttribute(attr);
    if (actual === null) return false;
    return val === undefined ? true : actual === val;
  }
  return el.tagName === s.toUpperCase();
}

/** Crée une implémentation DOM légère en mémoire pour les tests unitaires. */
function createDomEnvironment() {
  const docListeners = {};

  /** Instancie un nœud DOM simulé avec enfants, attributs et événements. */
  function createElement(tagName, text = "") {
    const classes = new Set();
    const attrs = {};
    const listeners = {};
    let innerTextVal = String(text || "");
    const el = {
      nodeType: 1,
      tagName: String(tagName || "DIV").toUpperCase(),
      children: [],
      parentElement: null,
      style: {},
      dataset: {},
      value: "",
      type: "",
      files: null,
      disabled: false,
      readOnly: false,
      id: "",
      get parentNode() { return this.parentElement; },
      get childNodes() { return this.children; },
      get firstChild() { return this.children.at(0) || null; },
      matches(sel) { return matchesSimple(this, sel); },
      get nextSibling() {
        if (!this.parentElement) return null;
        const idx = this.parentElement.children.indexOf(this);
        return idx >= 0 ? this.parentElement.children.at(idx + 1) || null : null;
      },
      get nextElementSibling() { return this.nextSibling; },
      get previousElementSibling() {
        if (!this.parentElement) return null;
        const idx = this.parentElement.children.indexOf(this);
        return idx > 0 ? this.parentElement.children.at(idx - 1) || null : null;
      },
      get className() { return Array.from(classes).join(" "); },
      set className(v) {
        classes.clear();
        String(v || "").split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
      },
      classList: {
        add: (...c) => c.forEach((x) => x && classes.add(x)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
        contains: (c) => classes.has(c),
        toggle: (c, f) => (f === undefined
          ? (classes.has(c) ? classes.delete(c) : classes.add(c))
          : (f ? classes.add(c) : classes.delete(c))),
      },
      get isConnected() {
        let cur = this;
        while (cur) {
          if (cur === body || cur === doc.documentElement) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      get textContent() {
        if (this.children.length === 0) return innerTextVal;
        return this.children.map((c) => c.textContent).join("");
      },
      set textContent(v) {
        this.children = [];
        innerTextVal = String(v ?? "");
      },
      get innerText() { return this.textContent; },
      set innerText(v) { this.textContent = v; },
      get innerHTML() { return this.textContent; },
      set innerHTML(v) { this.textContent = v; },
      hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k); },
      setAttribute(k, v) {
        attrs[k] = String(v);
        if (k === "id") this.id = String(v);
        if (k === "class") this.className = String(v);
      },
      getAttribute(k) { return this.hasAttribute(k) ? attrs[k] : null; },
      removeAttribute(k) { delete attrs[k]; },
      appendChild(child) {
        if (!child) return child;
        if (child.parentElement) child.remove();
        child.parentElement = this;
        this.children.push(child);
        return child;
      },
      append(...nodes) { nodes.forEach((n) => this.appendChild(n)); },
      insertBefore(newNode, refNode) {
        if (!refNode) return this.appendChild(newNode);
        if (newNode.parentElement) newNode.remove();
        newNode.parentElement = this;
        const idx = this.children.indexOf(refNode);
        if (idx === -1) this.children.push(newNode);
        else this.children.splice(idx, 0, newNode);
        return newNode;
      },
      remove() {
        if (!this.parentElement) return;
        const arr = this.parentElement.children;
        const idx = arr.indexOf(this);
        if (idx !== -1) arr.splice(idx, 1);
        this.parentElement = null;
      },
      contains(node) {
        let cur = node;
        while (cur) {
          if (cur === this) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      closest(sel) {
        let cur = this;
        while (cur) {
          if (matchesSimple(cur, sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelectorAll(sel) {
        const res = [];
        const walk = (n) => {
          for (const ch of n.children || []) {
            if (matchesSimple(ch, sel)) res.push(ch);
            walk(ch);
          }
        };
        walk(this);
        return res;
      },
      querySelector(sel) { return this.querySelectorAll(sel).at(0) || null; },
      getBoundingClientRect() {
        const isInput = this.tagName === "TEXTAREA" || this.tagName === "INPUT";
        return isInput
          ? { top: 600, bottom: 640, left: 100, width: 500, height: 40 }
          : { top: 580, bottom: 660, left: 80, width: 540, height: 80 };
      },
      addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
      removeEventListener(ev, fn) {
        listeners[ev] = (listeners[ev] || []).filter((f) => f !== fn);
      },
      dispatchEvent(evObj) {
        const type = typeof evObj === "string" ? evObj : evObj?.type;
        const payload = typeof evObj === "object" ? evObj : { type };
        payload.target = payload.target || this;
        payload.stopPropagation = payload.stopPropagation || (() => {});
        payload.preventDefault = payload.preventDefault || (() => {});
        (listeners[type] || []).forEach((fn) => fn(payload));
        (docListeners[type] || []).forEach((fn) => fn(payload));
      },
      click() { this.dispatchEvent({ type: "click" }); },
      focus() {},
    };
    return el;
  }

  const body = createElement("BODY");
  const head = createElement("HEAD");
  const doc = {
    body,
    head,
    documentElement: createElement("HTML"),
    createElement,
    createElementNS: (_ns, tag) => createElement(tag),
    createTreeWalker(root) {
      const nodes = [];
      const walk = (n) => {
        if (!n) return;
        if (n.children && n.children.length === 0 && n.textContent) {
          nodes.push({ nodeType: 3, nodeValue: n.textContent, parentElement: n });
        }
        for (const ch of n.children || []) walk(ch);
      };
      walk(root);
      let idx = -1;
      return {
        nextNode() {
          idx += 1;
          return idx < nodes.length ? nodes.at(idx) : null;
        },
      };
    },
    querySelectorAll: (sel) => body.querySelectorAll(sel),
    querySelector: (sel) => body.querySelector(sel),
    addEventListener: (ev, fn) => { (docListeners[ev] = docListeners[ev] || []).push(fn); },
    removeEventListener: (ev, fn) => {
      docListeners[ev] = (docListeners[ev] || []).filter((f) => f !== fn);
    },
    execCommand: () => false,
  };
  doc.documentElement.append(head, body);
  return { document: doc, body, head, createElement };
}

module.exports = { createDomEnvironment };

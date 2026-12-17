// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

const { matchesSelectorList, syncChildrenSiblings } = require("./dom_selector_matcher");

/** Crée un environnement DOM en mémoire complet et réutilisable. */
function createDomEnvironment() {
  const allElements = [];

  const createElement = (tagName = "DIV", initialText = "") => {
    const classSet = new Set();
    const attrs = {};
    const listeners = {};
    let rawText = String(initialText || "");
    let inputType = "";
    const upperTag = String(tagName || "DIV").toUpperCase();

    const node = {
      nodeType: 1,
      tagName: upperTag,
      nodeName: upperTag,
      id: "",
      get type() { return inputType; },
      set type(v) { inputType = String(v || ""); attrs.type = inputType; },
      get attributes() {
        return Object.entries(attrs).map(([name, value]) => ({ name, value }));
      },
      value: "",
      title: "",
      placeholder: "",
      checked: false,
      disabled: false,
      readOnly: false,
      scrollTop: 0,
      scrollLeft: 0,
      scrollHeight: 120,
      clientHeight: 120,
      style: {},
      dataset: {},
      children: [],
      childNodes: [],
      parentNode: null,
      parentElement: null,
      previousSibling: null,
      nextSibling: null,
      nextElementSibling: null,
      firstChild: null,
      isConnected: true,

      get className() { return Array.from(classSet).join(" "); },
      set className(val) {
        classSet.clear();
        String(val || "").split(/\s+/).filter(Boolean).forEach((c) => classSet.add(c));
      },

      classList: {
        add(...cls) { cls.forEach((c) => classSet.add(c)); },
        remove(...cls) { cls.forEach((c) => classSet.delete(c)); },
        toggle(c, force) {
          if (force === undefined) {
            if (classSet.has(c)) classSet.delete(c);
            else classSet.add(c);
            return classSet.has(c);
          }
          if (force) classSet.add(c);
          else classSet.delete(c);
          return Boolean(force);
        },
        contains(c) { return classSet.has(c); }
      },
      get textContent() {
        if (node.childNodes.length > 0) {
          const kids = node.childNodes.map((c) => c.textContent || "").join(" ");
          return rawText ? `${rawText}\n${kids}` : kids;
        }
        return rawText;
      },
      set textContent(v) {
        rawText = String(v ?? "");
        node.childNodes = [];
        node.children = [];
        node.firstChild = null;
      },
      set innerHTML(v) { if (!v) node.textContent = ""; },

      setAttribute(k, v) {
        attrs[k] = String(v);
        if (k === "id") node.id = String(v);
        if (k === "class") node.className = String(v);
        if (k === "type") inputType = String(v);
      },
      getAttribute(k) {
        if (k === "id" && node.id) return node.id;
        if (k === "class") return node.className;
        if (k === "type" && inputType) return inputType;
        return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null;
      },
      removeAttribute(k) { delete attrs[k]; },

      appendChild(child) {
        if (!child) return child;
        if (child.nodeType === 3) { node.childNodes.push(child); return child; }
        if (child.parentNode && child.parentNode !== node) child.parentNode.removeChild(child);
        child.parentNode = node;
        child.parentElement = node;
        child.isConnected = true;
        node.children.push(child);
        node.childNodes.push(child);
        syncChildrenSiblings(node);
        return child;
      },
      append(...items) { items.forEach((it) => node.appendChild(it)); },

      insertBefore(newNode, refNode) {
        if (!newNode) return newNode;
        if (newNode.parentNode) newNode.parentNode.removeChild(newNode);
        newNode.parentNode = node;
        newNode.parentElement = node;
        newNode.isConnected = true;
        const idx = refNode ? node.children.indexOf(refNode) : -1;
        if (idx >= 0) {
          node.children.splice(idx, 0, newNode);
          node.childNodes.splice(idx, 0, newNode);
        } else {
          node.children.push(newNode);
          node.childNodes.push(newNode);
        }
        syncChildrenSiblings(node);
        return newNode;
      },

      removeChild(child) {
        node.children = node.children.filter((x) => x !== child);
        node.childNodes = node.childNodes.filter((x) => x !== child);
        syncChildrenSiblings(node);
        return child;
      },

      remove() {
        node.isConnected = false;
        if (node.parentNode) {
          node.parentNode.removeChild(node);
          node.parentNode = null;
          node.parentElement = null;
        }
      },

      contains(target) { return target === node || node.children.some((c) => c.contains?.(target)); },
      closest(selectorList) {
        let cur = node;
        while (cur) {
          if (matchesSelectorList(cur, selectorList)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelectorAll(selectorList) {
        const out = [];
        const walk = (cur) => {
          for (const c of cur.children || []) {
            if (matchesSelectorList(c, selectorList)) out.push(c);
            walk(c);
          }
        };
        walk(node);
        return out;
      },
      querySelector(selectorList) { return node.querySelectorAll(selectorList)[0] || null; },
      matches(selectorList) { return matchesSelectorList(node, selectorList); },
      getBoundingClientRect() {
        return { left: 200, top: 650, width: 420, height: 48, right: 620, bottom: 698 };
      },

      focus() {},
      blur() {},
      click() {
        (listeners.click || []).forEach((fn) => fn({
          target: node,
          preventDefault() {},
          stopPropagation() {},
          stopImmediatePropagation() {}
        }));
      },
      dispatchEvent(ev) {
        (listeners[ev?.type] || []).forEach((fn) => fn(ev));
        return true;
      },
      addEventListener(ev, fn) {
        listeners[ev] = listeners[ev] || [];
        listeners[ev].push(fn);
      },
      removeEventListener(ev, fn) {
        if (!listeners[ev]) return;
        listeners[ev] = listeners[ev].filter((f) => f !== fn);
      },
      listeners
    };

    allElements.push(node);
    return node;
  };

  const body = createElement("BODY");
  const document = {
    body,
    hidden: false,
    activeElement: null,
    createElement,
    createTextNode: (txt) => ({ nodeType: 3, textContent: String(txt ?? "") }),
    getElementById: (id) => allElements.find((e) => e.id === id) || null,
    querySelector: (sel) => body.querySelector(sel),
    querySelectorAll: (sel) => body.querySelectorAll(sel),
    importNode: (n) => n,
    addEventListener() {},
    removeEventListener() {}
  };

  return { document, body, createElement, allElements };
}

module.exports = { createDomEnvironment };

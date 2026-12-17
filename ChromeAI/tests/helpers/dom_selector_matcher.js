// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Évalue un sélecteur d'attribut [attr], [attr="v"] ou [attr*="v"] sur un nœud. */
function matchesAttrToken(node, attrExpr) {
  const m = attrExpr.match(/^\[([a-zA-Z0-9_-]+)(?:(\*?=)["']?([^"'\]]+)["']?)?(?:\s+[iI])?\]$/);
  if (!m) return false;
  const val = node.getAttribute?.(m[1]);
  if (val === null || val === undefined) return false;
  if (!m[2]) return val !== "";
  const target = String(m[3] || "").toLowerCase();
  const actual = String(val).toLowerCase();
  return m[2] === "*=" ? actual.includes(target) : actual === target;
}

/** Vérifie si un nœud correspond à un sélecteur simple sans espace (tag.cls#id[attr]). */
function matchesAtomicSelector(node, rawSel) {
  const sel = String(rawSel || "").trim();
  if (!sel || !node || node.nodeType !== 1) return false;
  if (sel === "*") return true;

  const attrBlocks = sel.match(/\[[^\]]+\]/g) || [];
  const baseSel = sel.replace(/\[[^\]]+\]/g, "");
  for (const attrExpr of attrBlocks) {
    if (!matchesAttrToken(node, attrExpr)) return false;
  }

  const parts = baseSel.split(/(?=[.#])/).filter(Boolean);
  for (const part of parts) {
    if (part.startsWith(".")) {
      const cls = part.slice(1);
      if (!node.classList?.contains(cls)) return false;
    } else if (part.startsWith("#")) {
      if (node.id !== part.slice(1)) return false;
    } else if (node.tagName !== part.toUpperCase()) {
      return false;
    }
  }
  return true;
}

/** Vérifie si un nœud correspond à un sélecteur éventuellement descendant (A B). */
function matchesSingleSelector(node, rawSel) {
  const chain = String(rawSel || "").trim().split(/\s+/).filter(Boolean);
  if (chain.length === 0) return false;
  if (!matchesAtomicSelector(node, chain[chain.length - 1])) return false;
  let cur = node.parentElement;
  for (let i = chain.length - 2; i >= 0; i -= 1) {
    while (cur && !matchesAtomicSelector(cur, chain[i])) {
      cur = cur.parentElement;
    }
    if (!cur) return false;
    cur = cur.parentElement;
  }
  return true;
}

/** Vérifie si un nœud correspond à une liste de sélecteurs séparés par des virgules. */
function matchesSelectorList(node, selectorList) {
  return String(selectorList || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .some((s) => matchesSingleSelector(node, s));
}

/** Synchronise les pointeurs previousSibling / nextSibling des enfants d'un parent. */
function syncChildrenSiblings(parent) {
  parent.children.forEach((child, idx) => {
    child.previousSibling = idx > 0 ? parent.children[idx - 1] : null;
    child.nextSibling = idx + 1 < parent.children.length ? parent.children[idx + 1] : null;
    child.nextElementSibling = child.nextSibling;
  });
  parent.firstChild = parent.children[0] || null;
}

module.exports = { matchesSelectorList, syncChildrenSiblings };

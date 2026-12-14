// Lancer avec : node --test tools/ChromeAI/tests/extension_grouping.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const EXTENSION_DIR = path.resolve(__dirname, "..");

function createDomSandbox(initialPres = []) {
  let copiedText = "";
  const droppedFiles = [], sentPrompts = [];
  const collectBy = (node, pred) => {
    const out = [];
    for (const c of node.children || []) {
      if (pred(c)) out.push(c);
      out.push(...collectBy(c, pred));
    }
    return out;
  };
  const syncSiblings = (parent) => {
    parent.children.forEach((c, idx) => {
      c.previousSibling = idx > 0 ? parent.children.at(idx - 1) : null;
      c.nextSibling = parent.children.at(idx + 1) || null;
    });
  };
  const makeEl = (tag, text = "") => ({
    nodeType: 1, tagName: tag, className: "", innerHTML: "",
    disabled: false, style: {}, attrs: {}, dataset: {},
    children: [], childNodes: [], listeners: {},
    parentNode: null, parentElement: null,
    previousSibling: null, nextSibling: null, isConnected: true, _text: text,
    get textContent() {
      return this.childNodes.length
        ? this.childNodes.map((c) => c.textContent).join("")
        : this._text;
    },
    set textContent(v) { this._text = String(v ?? ""); this.childNodes = []; },
    get firstChild() { return this.children.at(0) || null; },
    removeChild(c) {
      this.children = this.children.filter((x) => x !== c);
      syncSiblings(this);
      return c;
    },
    classList: {
      set: new Set(),
      add(...cs) { cs.forEach((c) => this.set.add(c)); },
      remove(...cs) { cs.forEach((c) => this.set.delete(c)); },
      toggle(c, f) {
        if (f === undefined) {
          this.set.has(c) ? this.set.delete(c) : this.set.add(c);
          return this.set.has(c);
        }
        f ? this.set.add(c) : this.set.delete(c);
        return f;
      },
      contains(c) { return this.set.has(c); }
    },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k] || null; },
    removeAttribute(k) { delete this.attrs[k]; },
    matches(sel) {
      return (sel.includes("model-response") && this.tagName === "MODEL-RESPONSE")
        || (sel.includes("data-turn-id") && Boolean(this.attrs["data-turn-id"]));
    },
    contains(target) {
      return target === this
        || this.children.some((c) => c === target || c.contains?.(target));
    },
    closest() { return null; },
    querySelector() { return null; },
    querySelectorAll(sel) {
      if (sel === "pre") return collectBy(this, (n) => n.tagName === "PRE");
      if (sel.includes("model-response")) {
        return collectBy(this, (n) => n.tagName === "MODEL-RESPONSE");
      }
      if (sel.includes("user-query")) {
        return collectBy(this, (n) => n.tagName === "USER-QUERY");
      }
      if (sel === "span, div" || sel === "div, p, span") {
        return collectBy(
          this,
          (n) => (!n.children || n.children.length === 0)
            && ["SPAN", "DIV", "P"].includes(n.tagName)
        );
      }
      return [];
    },
    append(...items) { items.forEach((it) => this.appendChild(it)); },
    appendChild(it) {
      if (it.nodeType === 3) { this.childNodes.push(it); return it; }
      if (it.parentNode && it.parentNode !== this) {
        it.parentNode.children = it.parentNode.children.filter((x) => x !== it);
        syncSiblings(it.parentNode);
      }
      it.parentNode = this; it.parentElement = this;
      this.children.push(it); this.childNodes.push(it);
      syncSiblings(this);
      return it;
    },
    insertBefore(it, ref) {
      if (it.parentNode) {
        it.parentNode.children = it.parentNode.children.filter((x) => x !== it);
        syncSiblings(it.parentNode);
      }
      it.parentNode = this; it.parentElement = this;
      const idx = this.children.indexOf(ref);
      if (idx >= 0) this.children.splice(idx, 0, it);
      else this.children.push(it);
      syncSiblings(this);
      return it;
    },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() {
      if (this.parentNode) {
        const p = this.parentNode;
        p.children = p.children.filter((x) => x !== this);
        syncSiblings(p);
      }
      this.parentNode = null; this.parentElement = null;
    }
  });
  let activePres = initialPres;
  const sandbox = {
    window: {},
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    navigator: { clipboard: { writeText: async (t) => { copiedText = t; } } },
    document: {
      body: makeEl("BODY"), addEventListener() {}, createElement: makeEl,
      querySelectorAll: (sel) => (sel === "pre" ? activePres : [])
    },
    setTimeout: () => {}, clearTimeout: () => {}
  };
  vm.createContext(sandbox);
  for (const mod of [
    "spill_heuristics.js", "spill_detector.js", "suite_banner.js",
    "suite_prompt_detector.js", "block_verifier.js", "block_header_helper.js",
	"block_controls_render.js",
    "block_controls_ui.js", "turn_compactor.js", "turn_group_renderer.js",
    "turn_grouper.js", "block_ack_helper.js", "block_purge_helper.js",
    "block_manager.js"
  ]) {
    vm.runInContext(
      fs.readFileSync(path.join(EXTENSION_DIR, mod), "utf-8"), sandbox
    );
  }
  return {
    sandbox, makeEl,
    fakeChat: {
      dropFile: (name, content) => droppedFiles.push({ name, content }),
      insertPrompt: (txt, auto) => { sentPrompts.push({ txt, auto }); return true; }
    },
    getCopied: () => copiedText, droppedFiles, sentPrompts,
    setActivePres: (p) => { activePres = p; }
  };
}
test("CodeBlockManager regroupe les blocs d'un tour malgré des data-turn-id individuels et masque la 2e carte", async () => {
  const { sandbox, makeEl, fakeChat, getCopied, droppedFiles, sentPrompts, setActivePres } = createDomSandbox();
  const turnEl = makeEl("MODEL-RESPONSE"), headerBar = makeEl("DIV");
  const wrap1 = makeEl("DIV"), langSpan = makeEl("SPAN", "code");
  headerBar.append(langSpan, makeEl("DIV"));
  const pre1 = makeEl("PRE", "=== FILE: tools/ChromeAI/a.py ===\ndef a(): return 1\n");
  wrap1.append(headerBar, pre1, makeEl("DIV", "Utilisez le code avec précaution."));
  const outerSecCard = makeEl("DIV");
  outerSecCard.setAttribute("data-turn-id", "sub-block-2");
  const wrap2 = makeEl("DIV");
  const pre2 = makeEl("PRE", "=== FILE: tools/ChromeAI/b.css ===\nbody { margin: 0; }\n");
  wrap2.appendChild(pre2); outerSecCard.appendChild(wrap2);
  turnEl.append(wrap1, outerSecCard); setActivePres([pre1, pre2]);
  const mgr = new sandbox.window.GmcCodeBlockManager(new sandbox.window.GmcSpillDetector(), fakeChat);
  mgr.scan(false);
  const lead = mgr.trackedBlocks.at(0), sec = mgr.trackedBlocks.at(1);
  assert.equal(mgr.trackedBlocks.length, 2);
  assert.equal(lead.groupItems.length, 2);
  assert.equal(sec.isSecondaryInGroup, true);
  assert.equal(sec.placeholderEl.style.display, "none");
  assert.equal(outerSecCard.classList.contains("gmc-grouped-secondary-block"), true);
  assert.equal(langSpan.textContent, "python et css");
  sec.toggleBtn.listeners.click(); assert.equal(pre2.parentNode, wrap1);
  sec.toggleBtn.listeners.click(); assert.equal(pre2.parentNode, wrap2);
  await mgr.verifyWithAi(lead);
  assert.equal(droppedFiles.at(0).name, "verification_tour.txt");
  assert.ok(sentPrompts.at(0).txt.includes("l'ensemble des 2 blocs représentés dans cette carte"));
  await mgr.copyAndPurge(lead);
  assert.ok(getCopied().includes("def a(): return 1") && getCopied().includes("body { margin: 0; }"));
  assert.equal(mgr.getUnpurgedCount(), 0);
});
test("SpillDetector rattache le Markdown avant END_FILE, colore la ligne de groupe en rouge et permet la purge individuelle du dernier bloc", async () => {
  const { sandbox, makeEl, fakeChat, getCopied, setActivePres } = createDomSandbox();
  const turnEl = makeEl("MODEL-RESPONSE"), card1 = makeEl("DIV");
  const pre1 = makeEl("PRE", "=== FILE: docs/NOTES.md ===\n# Titre\n");
  card1.appendChild(pre1);
  const spilledList = makeEl("UL"), liNode = makeEl("LI");
  liNode.appendChild({ nodeType: 3, textContent: "Point 1" });
  spilledList.appendChild(liNode);
  const endMarker1 = makeEl("P");
  endMarker1.appendChild({ nodeType: 3, textContent: "=== END_FILE ===" });
  const card2 = makeEl("DIV");
  const pre2 = makeEl("PRE", "=== FILE: tools/ChromeAI/last.js ===\nconst ok = 1;\n");
  card2.appendChild(pre2);
  const endMarker2 = makeEl("P");
  endMarker2.appendChild({ nodeType: 3, textContent: "=== END_FILE ===" });
  turnEl.append(card1, spilledList, endMarker1, card2, endMarker2);
  setActivePres([pre1, pre2]);
  const mgr = new sandbox.window.GmcCodeBlockManager(new sandbox.window.GmcSpillDetector(), fakeChat);
  mgr.scan(false);
  const lead = mgr.trackedBlocks.at(0), lastMember = mgr.trackedBlocks.at(1);
  assert.equal(lead.groupListEl.children.at(0).classList.contains("gmc-row-spilled"), true);
  assert.equal(endMarker1.classList.contains("gmc-spilled-hidden"), true);
  assert.equal(endMarker2.classList.contains("gmc-spilled-hidden"), true);
  await lastMember._groupPurgeBtn.listeners.click({ stopPropagation() {} });
  assert.equal(getCopied(), "=== FILE: tools/ChromeAI/last.js ===\nconst ok = 1;");
  assert.equal(mgr.isItemPurged(lastMember), true);
  assert.equal(mgr.isItemPurged(lead), false);
  assert.equal(mgr.getUnpurgedCount(), 1);
});
test("CodeBlockManager scinde les blocs fusionnés dans un seul <pre> et absorbe les lignes isolées jusqu'à === END_FILE ===", async () => {
  const { sandbox, makeEl, fakeChat, getCopied, setActivePres } = createDomSandbox();
  const turnEl = makeEl("MODEL-RESPONSE"), card = makeEl("DIV");
  const mergedPre = makeEl("PRE", [
    "=== FILE_PART: tools/ChromeAI/demo.js | 1/2 ===",
    "function alpha() {", "  return 1;", "=== END_FILE ===",
    "=== FILE_PART: tools/ChromeAI/demo.js | 2/2 ===",
    "  const extra = 2;", "  return extra;"
  ].join("\n"));
  card.appendChild(mergedPre);
  const spilledClosingBrace = makeEl("P");
  spilledClosingBrace.appendChild({ nodeType: 3, textContent: "}" });
  const endMarker = makeEl("P");
  endMarker.appendChild({ nodeType: 3, textContent: "=== END_FILE ===" });
  turnEl.append(card, spilledClosingBrace, endMarker);
  setActivePres([mergedPre]);
  const mgr = new sandbox.window.GmcCodeBlockManager(new sandbox.window.GmcSpillDetector(), fakeChat);
  mgr.scan(false);
  assert.equal(mgr.trackedBlocks.length, 2);
  const seg1 = mgr.trackedBlocks.at(0), seg2 = mgr.trackedBlocks.at(1);
  assert.equal(seg1.headerName, "tools/ChromeAI/demo.js | 1/2");
  assert.equal(seg2.headerName, "tools/ChromeAI/demo.js | 2/2");
  await seg1._groupPurgeBtn.listeners.click({ stopPropagation() {} });
  assert.equal(getCopied(), "=== FILE_PART: tools/ChromeAI/demo.js | 1/2 ===\nfunction alpha() {\n  return 1;");
  assert.equal(mgr.isItemPurged(seg1), true);
  assert.equal(mgr.isItemPurged(seg2), false);
  assert.equal(mergedPre.getAttribute("data-gmc-purged"), null);
  await seg2._groupPurgeBtn.listeners.click({ stopPropagation() {} });
  assert.equal(getCopied(), "=== FILE_PART: tools/ChromeAI/demo.js | 2/2 ===\n  const extra = 2;\n  return extra;\n}");
  assert.equal(mgr.isItemPurged(seg2), true);
  assert.equal(mergedPre.getAttribute("data-gmc-purged"), "true");
});

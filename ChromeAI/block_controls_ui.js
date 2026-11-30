// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Création des placeholders, boutons d'en-tête et synchronisation visuelle des groupes.
 */
class BlockControlsUiHelper {
  /** Initialise l'assistant UI avec le détecteur de débordement et l'aperçu SVG. */
  constructor(spillDetector, svgPreview = null) {
    this.spill = spillDetector;
    this.svgPreview = svgPreview;
    this.MAX_SAFE_LINES = 75;
    this.LANG_NAMES = {
      PY: "python", JS: "javascript", JSX: "javascript", TS: "typescript",
      TSX: "typescript", CSS: "css", HTML: "html", JSON: "json",
      MD: "markdown", INI: "ini", TOML: "toml", YAML: "yaml",
      YML: "yaml", XML: "xml", SH: "bash", SQL: "sql", SVG: "svg", TXT: "texte"
    };
  }

  /** Vérifie si le badge correspond à un format affichable en SVG. */
  isSvgCapableBadge(badge) {
    return ["SVG", "HTML", "XML"].includes(String(badge || "").toUpperCase());
  }

  /** Crée un bouton d'action standardisé pour une carte de bloc de code. */
  createCardActionBtn(className, text, title, onClickFn) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = text;
    btn.title = title;
    btn.addEventListener("click", (e) => { e?.stopPropagation?.(); onClickFn(); });
    return btn;
  }

  /** Localise le bouton Copier natif dans la carte englobante. */
  findNativeCopyButton(wrapper) {
    if (!wrapper || typeof wrapper.querySelectorAll !== "function") return null;
    for (const btn of wrapper.querySelectorAll("button, [role='button']")) {
      if (btn.closest?.(".gmc-placeholder")) continue;
      if (String(btn.className || "").includes("gmc-")) continue;
      const aria = btn.getAttribute?.("aria-label") || "";
      const title = btn.getAttribute?.("title") || "";
      const meta = `${aria} ${title} ${btn.textContent || ""}`.toLowerCase();
      if (meta.includes("copier") || meta.includes("copy")) return btn;
    }
    return null;
  }

  /** Déduit le badge d'extension en majuscules depuis l'en-tête FILE. */
  detectFileTypeBadge(headerName) {
    const p = String(headerName || "").split("|").at(0).trim();
    return (p.includes(".") ? p.split(".").pop().toUpperCase() : "TXT") || "TXT";
  }

  /** Formate la liste des types de fichiers affichés (ex: "python et css"). */
  formatCombinedLanguages(badges) {
    const mapped = badges.map((b) => this.LANG_NAMES[b] || b.toLowerCase());
    const u = Array.from(new Set(mapped));
    if (u.length <= 1) return u.at(0) || "";
    if (u.length === 2) return `${u.at(0)} et ${u.at(1)}`;
    return `${u.slice(0, -1).join(", ")} et ${u.at(-1)}`;
  }
  /** Localise le nœud texte affichant le nom du langage dans l'en-tête natif. */
  findHeaderLanguageNode(wrapper) {
    if (!wrapper) return null;
    const roots = [wrapper, wrapper.parentElement].filter(
      (r) => r && typeof r.querySelectorAll === "function"
    );
    const langRe = /^(?:javascript|jsx|typescript|tsx|python|css|html|json|markdown|ini|toml|yaml|xml|bash|sh|sql|text|txt|svg|code|[a-z0-9_-]{1,12})(?:\s*(?:,|et)\s*[a-z0-9_-]+)*$/i;
    for (const root of roots) {
      for (const node of Array.from(root.querySelectorAll("span, div"))) {
        if (node.closest?.(".gmc-placeholder, pre, code, button")) continue;
        if (node.children && node.children.length > 0) continue;
        if (langRe.test(String(node.textContent || "").trim())) return node;
      }
    }
    return null;
  }

  /** Remplace le libellé de langage natif par la synthèse des types du tour. */
  updateHeaderLanguageLabel(wrapper, labelText) {
    const n = this.findHeaderLanguageNode(wrapper);
    if (n && labelText) {
      if (n.dataset && !n.dataset.gmcOrigLang) {
        n.dataset.gmcOrigLang = String(n.textContent || "").trim();
      }
      n.textContent = labelText;
    }
  }

  /** Masque la mention native d'avertissement et === END_FILE === après la carte. */
  hideNativeFooterCaution(wrapper, pre = null) {
    const cautionRe = /^(?:Utilisez le code avec pr[eé]caution\.?|Use code with caution\.?)$/i;
    if (wrapper && typeof wrapper.querySelectorAll === "function") {
      for (const node of Array.from(wrapper.querySelectorAll("div, p, span"))) {
        if (node.closest?.(".gmc-placeholder, pre, code")) continue;
        if (!cautionRe.test(String(node.textContent || "").trim())) continue;
        const p = node.parentElement;
        const box = p && p !== wrapper && !p.querySelector?.("pre") ? p : node;
        box.classList?.add("gmc-hidden-native-footer");
      }
    }
    const edge = pre ? this.spill.findEdgeSibling(pre, "next") : null;
    if (edge?.nodeType === 1) {
      const txt = String(edge.textContent || "").trim();
      if (this.spill.END_FILE_REGEX.test(txt)) {
        edge.classList?.add("gmc-spilled-hidden");
      }
    }
  }

  /** Rapatrie le code débordé dans le <pre> et masque les nœuds débordés hors carte. */
  reintegrateSpilledIntoPre(item, combinedCode) {
    if (!item?.el || !Array.isArray(item.spilledNodes) || item.spilledNodes.length === 0) {
      return;
    }
    for (const node of item.spilledNodes) {
      node.classList?.add("gmc-spilled-hidden");
    }
    if (combinedCode && !item.spilledMerged) {
      const codeNode = item.el.tagName === "CODE"
        ? item.el
        : (item.el.querySelector?.("code") || item.el);
      codeNode.textContent = combinedCode;
      item.spilledMerged = true;
    }
  }
  /** Construit une icône SVG standardisée (copie, téléchargement, validation, vérification). */
  createIconSvg(kind) {
    const ns = ["http://www", "w3", "org/2000/svg"].join(".");
    const mk = (t) => (typeof document.createElementNS === "function"
      ? document.createElementNS(ns, t) : document.createElement(t));
    const svg = mk("svg");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", kind === "done" ? "2.2" : "2");
    if (kind === "done") {
      const poly = mk("polyline");
      poly.setAttribute("points", "20 6 9 17 4 12");
      svg.appendChild(poly);
    } else if (kind === "download") {
      const p = mk("path");
      p.setAttribute("d", "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4");
      const poly = mk("polyline");
      poly.setAttribute("points", "7 10 12 15 17 10");
      const ln = mk("line");
      ln.setAttribute("x1", "12"); ln.setAttribute("y1", "15");
      ln.setAttribute("x2", "12"); ln.setAttribute("y2", "3");
      svg.append(p, poly, ln);
    } else if (kind === "verify") {
      const p1 = mk("path"); p1.setAttribute("d", "M22 2L11 13");
      const p2 = mk("path"); p2.setAttribute("d", "M22 2L15 22l-4-9-9-4 20-7z");
      svg.append(p1, p2);
    } else {
      const r = mk("rect");
      r.setAttribute("x", "9"); r.setAttribute("y", "9");
      r.setAttribute("width", "13"); r.setAttribute("height", "13"); r.setAttribute("rx", "2");
      const p = mk("path");
      p.setAttribute("d", "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1");
      svg.append(r, p);
    }
    return svg;
  }

  /** Crée un bouton de téléchargement .svg et un bouton de purge DOM. */
  createDownloadBtn(item, getCodeFn) {
    const btn = this.createCardActionBtn(
      "gmc-verify-btn gmc-svg-download-btn", "", "Télécharger l'image SVG (.svg)",
      () => {
        if (this.svgPreview?.downloadSvg(getCodeFn(item), item.headerName)) {
          btn.textContent = "";
          btn.appendChild?.(this.createIconSvg("done"));
          btn.classList.add("gmc-verified-btn");
          setTimeout(() => {
            btn.textContent = "";
            btn.appendChild?.(this.createIconSvg("download"));
            btn.classList.remove("gmc-verified-btn");
          }, 1400);
        }
      }
    );
    btn.style.display = "none";
    btn.appendChild?.(this.createIconSvg("download"));
    return btn;
  }
  /** Crée un bouton d'action "Copier & purger" rattaché à l'élément suivi. */
  createPurgeBtn(item, onPurgeFn) {
    const btn = this.createCardActionBtn("gmc-purge-btn", "", "Copier dans watch_clipboard et purger du DOM", () => onPurgeFn(item));
    btn.appendChild?.(this.createIconSvg("copy")); item.purgeButtons.push(btn); return btn;
  }

  /** Instancie l'objet de suivi d'un <pre> et sa carte placeholder associée. */
  buildTrackedBlockItem(pre, headerName, preExisting, mgr) {
    const placeholderEl = document.createElement("div"); placeholderEl.className = "gmc-placeholder";
    const mainRow = document.createElement("div"); mainRow.className = "gmc-placeholder-main";
    const labelEl = document.createElement("span"), actionsEl = document.createElement("div"); actionsEl.className = "gmc-placeholder-actions";
    const groupListEl = document.createElement("div"); groupListEl.className = "gmc-group-list"; groupListEl.style.display = "none";
    const item = { el: pre, headerName, placeholderEl, mainRow, groupListEl, labelEl, toggleBtn: null, verifyBtn: null, batchBtn: null, downloadBtn: null, purgeButtons: [], spilledNodes: [], purged: false, preExisting, cardEl: placeholderEl, _groupPurgeBtn: null };
    item.toggleBtn = this.createCardActionBtn("gmc-toggle-btn", "Afficher", "Afficher ou masquer le code", () => mgr.toggleBlockDisplay(item));
    item.verifyBtn = this.createCardActionBtn("gmc-verify-btn", "", "Vérifier ce bloc avec l'IA", () => mgr.verifyWithAi(item));
    item.verifyBtn.appendChild?.(this.createIconSvg("verify"));
    item.downloadBtn = this.createDownloadBtn(item, (it) => mgr.extractCombinedCode(it));
    item.placeholderPurgeBtn = this.createPurgeBtn(item, (it) => mgr.copyAndPurge(it));
    item.batchBtn = this.createCardActionBtn("gmc-batch-purge-btn gmc-header-batch-btn", "📋 Copier & purger", "Copier et purger ce bloc et les suivants", () => mgr.copyAndPurgeFrom(item));
    actionsEl.append(item.toggleBtn, item.downloadBtn, item.verifyBtn, item.placeholderPurgeBtn);
    mainRow.append(labelEl, actionsEl); placeholderEl.append(mainRow, groupListEl);
    return item;
  }

  /** Attache le bouton bleu Copier & purger et l'icône Vérifier dans l'en-tête du bloc. */
  attachHeaderControls(pre, item) {
    if (item.isSecondaryInGroup) return;
    const wrapper = this.spill.findCodeBlockWrapper(pre) || pre.parentElement;
    if (!wrapper) return;
    this.hideNativeFooterCaution(wrapper, pre);
    const nativeCopy = this.findNativeCopyButton(wrapper);
    if (nativeCopy) nativeCopy.classList?.add("gmc-hidden-native-copy");
    const langNode = this.findHeaderLanguageNode(wrapper), anchorParent = langNode?.parentElement || nativeCopy?.parentElement || wrapper;
    anchorParent.classList?.add("gmc-code-header-compact");
    if (item.placeholderPurgeBtn) item.placeholderPurgeBtn.style.display = "none";
    const insertAfter = (node, afterNode) => { if (node && typeof document !== "undefined" && node.parentElement !== anchorParent) anchorParent.insertBefore(node, (afterNode ? afterNode.nextSibling : anchorParent.firstChild) || null); };
    let cursor = langNode?.parentElement === anchorParent ? langNode : (nativeCopy?.parentElement === anchorParent ? nativeCopy : null);
    if (item.batchBtn) { item.batchBtn.classList.add("gmc-header-batch-btn"); insertAfter(item.batchBtn, cursor); cursor = item.batchBtn; }
    if (item.verifyBtn) { item.verifyBtn.classList.add("gmc-code-header-btn"); insertAfter(item.verifyBtn, cursor); }
    for (const child of Array.from(anchorParent.children || [])) {
      if (child !== langNode && !child.contains?.(langNode) && !child.classList?.contains("gmc-batch-purge-btn") && !child.classList?.contains("gmc-code-header-btn") && !child.querySelector?.(".gmc-batch-purge-btn, .gmc-code-header-btn")) child.classList?.add("gmc-hidden-native-copy");
    }
  }

  /** Synchronise le libellé, le style d'alerte, l'aperçu SVG et la visibilité. */
  syncItemVisuals(item, mgr) {
    this.hideNativeFooterCaution(null, item.el);
    if (item.isSecondaryInGroup) { if (item.placeholderEl?.style) item.placeholderEl.style.display = "none"; return; }
    if (item.placeholderEl?.style) item.placeholderEl.style.display = "flex";
    const members = Array.isArray(item.groupItems) && item.groupItems.length > 1 ? item.groupItems : [item];
    const rem = typeof mgr.getUnpurgedBlocksFrom === "function" ? mgr.getUnpurgedBlocksFrom(item) : members.filter((m) => !mgr.isItemPurged(m));
    const wrapper = this.spill.findCodeBlockWrapper(item.el);
    if (wrapper) this.updateHeaderLanguageLabel(wrapper, this.formatCombinedLanguages(members.map((m) => this.detectFileTypeBadge(m.headerName))));
    if (item.batchBtn?.style) { item.batchBtn.style.display = rem.length === 0 ? "none" : "inline-flex"; if (rem.length > 0) item.batchBtn.textContent = mgr.isItemPurged(item) ? `📋 Copier le reste & purger (${rem.length} bloc${rem.length > 1 ? "s" : ""})` : (rem.length > 1 ? `📋 Copier à partir d'ici & purger (${rem.length} blocs)` : "📋 Copier & purger"); }
    const isMulti = members.length > 1;
    item.placeholderEl.classList?.toggle("gmc-group-card", isMulti);
    if (item.mainRow?.style) item.mainRow.style.display = isMulti ? "none" : "flex";
    if (item.groupListEl?.style) item.groupListEl.style.display = isMulti ? "flex" : "none";
    if (isMulti) {
      while (item.groupListEl.firstChild) item.groupListEl.removeChild(item.groupListEl.firstChild);
      for (const m of members) {
        this.hideNativeFooterCaution(null, m.el);
        const row = document.createElement("div"); row.className = "gmc-group-row";
        const rowLbl = document.createElement("span"), rowActs = document.createElement("div"); rowActs.className = "gmc-group-row-actions";
        if (mgr.isItemPurged(m)) rowLbl.textContent = `✅ ${m.headerName} — Contenu copié et purgé`;
        else { const mCode = mgr.extractSingleItemCode(m), mLines = mCode ? mCode.split("\n").length : 0, mSpill = Boolean(m.spilledNodes?.length > 0); this.reintegrateSpilledIntoPre(m, mCode); const mSvg = this.isSvgCapableBadge(this.detectFileTypeBadge(m.headerName)) && Boolean(this.svgPreview?.hasSvg(mCode)); if (mSvg && this.svgPreview?.bindHoverTarget) this.svgPreview.bindHoverTarget(row, () => mgr.extractSingleItemCode(m)); row.classList?.toggle("gmc-row-spilled", mSpill); row.classList?.toggle("gmc-row-oversized", !mSpill && mLines > this.MAX_SAFE_LINES); rowLbl.textContent = mgr.formatLabel(m.headerName, mLines, mSpill, mSvg); }
        if (!m._groupPurgeBtn) m._groupPurgeBtn = this.createPurgeBtn(m, (it) => mgr.copyAndPurge(it));
        rowActs.append(m.toggleBtn, m._groupPurgeBtn); row.append(rowLbl, rowActs); item.groupListEl.appendChild(row);
      }
      return;
    }
    if (!mgr.isItemPurged(item)) {
      const code = mgr.extractSingleItemCode(item), lineCount = code ? code.split("\n").length : 0, hasSpill = Boolean(item.spilledNodes?.length > 0);
      this.reintegrateSpilledIntoPre(item, code);
      const hasSvg = this.isSvgCapableBadge(this.detectFileTypeBadge(item.headerName)) && Boolean(this.svgPreview?.hasSvg(code));
      item.hasSpill = hasSpill;
      if (item.downloadBtn?.style) item.downloadBtn.style.display = hasSvg ? "inline-flex" : "none";
      if (hasSvg && this.svgPreview?.bindHoverTarget) { const getText = () => mgr.extractCombinedCode(item); this.svgPreview.bindHoverTarget(item.placeholderEl, getText); this.svgPreview.bindHoverTarget(item.el, getText); }
      item.placeholderEl.classList?.toggle("gmc-spilled", hasSpill); item.placeholderEl.classList?.toggle("gmc-oversized", !hasSpill && lineCount > this.MAX_SAFE_LINES);
      if (item.labelEl) item.labelEl.textContent = mgr.formatLabel(item.headerName, lineCount, hasSpill, hasSvg);
    }
  }
}
window.GmcBlockControlsUiHelper = BlockControlsUiHelper;

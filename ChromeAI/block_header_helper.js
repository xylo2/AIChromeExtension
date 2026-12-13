// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Gestion des badges de langage et des boutons intégrés dans l'en-tête natif.
 */
class BlockHeaderUiHelper {
  /** Initialise la table de correspondance des extensions vers les langages. */
  constructor() {
    this.LANG_NAMES = {
      PY: "python", JS: "javascript", JSX: "javascript", TS: "typescript",
      TSX: "typescript", CSS: "css", HTML: "html", JSON: "json",
      MD: "markdown", INI: "ini", TOML: "toml", YAML: "yaml",
      YML: "yaml", XML: "xml", SH: "bash", SQL: "sql", SVG: "svg", TXT: "texte"
    };
  }

  /** Déduit le badge d'extension en majuscules depuis l'en-tête FILE. */
  detectFileTypeBadge(headerName) {
    const cleanPath = String(headerName || "").split("|").at(0).trim();
    const ext = cleanPath.includes(".")
      ? cleanPath.split(".").pop().toUpperCase()
      : "TXT";
    return ext || "TXT";
  }

  /** Formate la liste des types de fichiers affichés (ex: "python et css"). */
  formatCombinedLanguages(badges) {
    const mapped = badges.map((b) => this.LANG_NAMES[b] || b.toLowerCase());
    const unique = Array.from(new Set(mapped));
    if (unique.length <= 1) return unique.at(0) || "";
    if (unique.length === 2) return `${unique.at(0)} et ${unique.at(1)}`;
    return `${unique.slice(0, -1).join(", ")} et ${unique.at(-1)}`;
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

  /** Localise le nœud texte affichant le nom du langage dans l'en-tête. */
  findHeaderLanguageNode(wrapper) {
    if (!wrapper) return null;
    const roots = [wrapper, wrapper.parentElement].filter(
      (r) => r && typeof r.querySelectorAll === "function"
    );
    const known = "javascript|jsx|typescript|tsx|python|css|html|json"
      + "|markdown|ini|toml|yaml|xml|bash|sh|sql|text|txt|svg|code"
      + "|[a-z0-9_-]{1,12}";
    const langRe = new RegExp(
      `^(?:${known})(?:\\s*(?:,|et)\\s*[a-z0-9_-]+)*$`,
      "i"
    );
    for (const root of roots) {
      for (const node of Array.from(root.querySelectorAll("span, div"))) {
        if (node.closest?.(".gmc-placeholder, pre, code, button")) continue;
        if (node.children && node.children.length > 0) continue;
        if (langRe.test(String(node.textContent || "").trim())) return node;
      }
    }
    return null;
  }
  /** Remplace le libellé de langage natif par la synthèse du tour. */
  updateHeaderLanguageLabel(wrapper, labelText) {
    const node = this.findHeaderLanguageNode(wrapper);
    if (node && labelText) {
      if (node.dataset && !node.dataset.gmcOrigLang) {
        node.dataset.gmcOrigLang = String(node.textContent || "").trim();
      }
      node.textContent = labelText;
    }
  }

  /** Masque les boutons natifs superflus dans l'en-tête compacté. */
  hideExtraHeaderControls(anchorParent, langNode) {
    for (const child of Array.from(anchorParent.children || [])) {
      const cls = child.classList;
      const keep = child === langNode
        || child.contains?.(langNode)
        || cls?.contains("gmc-batch-purge-btn")
        || cls?.contains("gmc-code-header-btn")
        || child.querySelector?.(".gmc-batch-purge-btn, .gmc-code-header-btn");
      if (!keep) cls?.add("gmc-hidden-native-copy");
    }
  }

  /** Attache les boutons Copier & purger et Vérifier dans l'en-tête. */
  attachHeaderControls(spill, pre, item) {
    if (item.isSecondaryInGroup) return;
    const wrapper = spill.findCodeBlockWrapper(pre) || pre.parentElement;
    if (!wrapper) return;
    item._mgrRef?.grouper?.hideNativeFooterCaution?.(spill, wrapper, pre);
    const nativeCopy = this.findNativeCopyButton(wrapper);
    nativeCopy?.classList?.add("gmc-hidden-native-copy");
    const langNode = this.findHeaderLanguageNode(wrapper);
    const anchorParent = langNode?.parentElement
      || nativeCopy?.parentElement
      || wrapper;
    anchorParent.classList?.add("gmc-code-header-compact");
    if (item.placeholderPurgeBtn) {
      item.placeholderPurgeBtn.style.display = "none";
    }
    /** Insère un bouton juste après le nœud de référence donné. */
    const insertAfter = (node, afterNode) => {
      const canInsert = node
        && typeof document !== "undefined"
        && node.parentElement !== anchorParent;
      if (canInsert) {
        const ref = (afterNode ? afterNode.nextSibling : anchorParent.firstChild)
          || null;
        anchorParent.insertBefore(node, ref);
      }
    };
    let cursor = langNode?.parentElement === anchorParent
      ? langNode
      : (nativeCopy?.parentElement === anchorParent ? nativeCopy : null);
    if (item.batchBtn) {
      item.batchBtn.classList.add("gmc-header-batch-btn");
      insertAfter(item.batchBtn, cursor);
      cursor = item.batchBtn;
    }
    if (item.verifyBtn) {
      item.verifyBtn.classList.add("gmc-code-header-btn");
      insertAfter(item.verifyBtn, cursor);
    }
    this.hideExtraHeaderControls(anchorParent, langNode);
  }
}
window.GmcBlockHeaderUiHelper = BlockHeaderUiHelper;

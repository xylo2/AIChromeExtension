// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Contrat minimal attendu de SpillDetector pour l'en-tête de bloc. */
export interface BlockHeaderSpillTarget {
  findCodeBlockWrapper(el: Element | null): Element | null;
}

/** Élément suivi portant les contrôles d'en-tête de bloc. */
export interface BlockHeaderItemTarget {
  isSecondaryInGroup?: boolean;
  placeholderPurgeBtn?: HTMLElement | null;
  batchBtn?: HTMLElement | null;
  verifyBtn?: HTMLElement | null;
  _mgrRef?: {
    grouper?: {
      hideNativeFooterCaution?: (
        spill: unknown,
        wrapper: Element | null,
        pre?: Element | null
      ) => void;
    } | null;
  } | null;
}

/**
 * Gestion des badges de langage et des boutons intégrés dans l'en-tête natif.
 */
export class BlockHeaderUiHelper {
  readonly LANG_NAMES: Record<string, string> = {
    PY: "python",
    JS: "javascript",
    JSX: "javascript",
    TS: "typescript",
    TSX: "typescript",
    CSS: "css",
    HTML: "html",
    JSON: "json",
    MD: "markdown",
    INI: "ini",
    TOML: "toml",
    YAML: "yaml",
    YML: "yaml",
    XML: "xml",
    SH: "bash",
    SQL: "sql",
    SVG: "svg",
    TXT: "texte",
  };

  /** Déduit le badge d'extension en majuscules depuis l'en-tête FILE. */
  detectFileTypeBadge(headerName: string): string {
    const cleanPath = String(headerName || "").split("|")[0]?.trim() || "";
    const ext = cleanPath.includes(".")
      ? cleanPath.split(".").pop()?.toUpperCase() || "TXT"
      : "TXT";
    return ext || "TXT";
  }

  /** Formate la liste des types de fichiers affichés (ex: "python et css"). */
  formatCombinedLanguages(badges: string[]): string {
    const mapped = badges.map((b) => this.LANG_NAMES[b] || b.toLowerCase());
    const unique = Array.from(new Set(mapped));
    if (unique.length <= 1) return unique[0] || "";
    if (unique.length === 2) return `${unique[0]} et ${unique[1]}`;
    return `${unique.slice(0, -1).join(", ")} et ${unique.at(-1)}`;
  }

  /** Localise le bouton Copier natif dans la carte englobante. */
  findNativeCopyButton(wrapper: Element | null): HTMLElement | null {
    if (!wrapper || typeof wrapper.querySelectorAll !== "function") return null;
    for (const btn of Array.from(wrapper.querySelectorAll<HTMLElement>("button, [role='button']"))) {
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
  findHeaderLanguageNode(wrapper: Element | null): HTMLElement | null {
    if (!wrapper) return null;
    const roots = [wrapper, wrapper.parentElement].filter(
      (r): r is HTMLElement => Boolean(r && typeof r.querySelectorAll === "function")
    );
    const known = "javascript|jsx|typescript|tsx|python|css|html|json"
      + "|markdown|ini|toml|yaml|xml|bash|sh|sql|text|txt|svg|code"
      + "|[a-z0-9_-]{1,12}";
    const langRe = new RegExp(
      `^(?:${known})(?:\\s*(?:,|et)\\s*[a-z0-9_-]+)*$`,
      "i"
    );
    for (const root of roots) {
      for (const node of Array.from(root.querySelectorAll<HTMLElement>("span, div"))) {
        if (node.closest?.(".gmc-placeholder, pre, code, button")) continue;
        if (node.children && node.children.length > 0) continue;
        if (langRe.test(String(node.textContent || "").trim())) return node;
      }
    }
    return null;
  }

  /** Remplace le libellé de langage natif par la synthèse du tour. */
  updateHeaderLanguageLabel(wrapper: Element | null, labelText: string): void {
    const node = this.findHeaderLanguageNode(wrapper);
    if (node && labelText) {
      if (node.dataset && !node.dataset.gmcOrigLang) {
        node.dataset.gmcOrigLang = String(node.textContent || "").trim();
      }
      node.textContent = labelText;
    }
  }

  /** Masque les boutons natifs superflus dans l'en-tête compacté. */
  hideExtraHeaderControls(
    anchorParent: Element,
    langNode: Element | null
  ): void {
    for (const child of Array.from(anchorParent.children || [])) {
      const cls = child.classList;
      const keep = child === langNode
        || (langNode ? child.contains?.(langNode) : false)
        || cls?.contains("gmc-batch-purge-btn")
        || cls?.contains("gmc-code-header-btn")
        || Boolean(child.querySelector?.(".gmc-batch-purge-btn, .gmc-code-header-btn"));
      if (!keep) cls?.add("gmc-hidden-native-copy");
    }
  }

  /** Attache les boutons Copier & purger et Vérifier dans l'en-tête. */
  attachHeaderControls(
    spill: BlockHeaderSpillTarget,
    pre: Element,
    item: BlockHeaderItemTarget
  ): void {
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
    const insertAfter = (node: HTMLElement | null | undefined, afterNode: Node | null) => {
      const canInsert = node
        && typeof document !== "undefined"
        && node.parentElement !== anchorParent;
      if (canInsert) {
        const ref = (afterNode ? afterNode.nextSibling : anchorParent.firstChild)
          || null;
        anchorParent.insertBefore(node, ref);
      }
    };
    let cursor: Node | null = langNode?.parentElement === anchorParent
      ? langNode
      : nativeCopy?.parentElement === anchorParent
        ? nativeCopy
        : null;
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

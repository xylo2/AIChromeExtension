// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Extraction et filtrage des chemins cités dans une bulle de réponse IA.
 */
class FileRequestParser {
  /** Initialise les regex de détection de chemins et de balises. */
  constructor() {
    const exts = "py|js|mjs|cjs|ts|jsx|tsx|css|html|json|md"
      + "|ini|toml|ya?ml|sh|bat|ps1|sql|cfg|txt";
    const seg = "(?:\\.\\.[\\\\/])?(?:[A-Za-z0-9_.-]+[\\\\/])*";
    const file = `[A-Za-z0-9_.-]+\\.(?:${exts})`;
    this.EXT_RE = new RegExp(`^${seg}${file}$`, "i");
    this.INLINE_FILE_RE = new RegExp(
      `(?:^|[^A-Za-z0-9_./\\\\-])(${seg}${file})(?=$|[^A-Za-z0-9_./\\\\-])`,
      "gi"
    );
    this.PROVIDED_TAG_RE = new RegExp(
      "===\\s*(?:FILE(?:_PART)?|DELETE_FILE):\\s*"
        + "([^|=\\n]+?)(?:\\s*\\|\\s*\\d+/\\d+)?\\s*===",
      "g"
    );
  }

  /** Enregistre un chemin déjà fourni dans les ensembles de filtre. */
  registerProvidedPath(rawPath, exactLow, baseLow) {
    const norm = String(rawPath || "")
      .trim()
      .replace(/\\/g, "/")
      .replace(/^\/+/, "")
      .toLowerCase();
    if (!norm) return;
    exactLow.add(norm);
    const parts = norm.split("/").filter(Boolean);
    if (parts.length > 1) exactLow.add(parts.slice(1).join("/"));
    if (parts.at(-1)) baseLow.add(parts.at(-1));
  }

  /** Recense les chemins déjà générés en blocs dans la bulle. */
  collectProvidedBlockPaths(turnEl) {
    const exactLow = new Set();
    const baseLow = new Set();
    /** Analyse un texte brut pour extraire les balises FILE. */
    const scanText = (txt) => {
      this.PROVIDED_TAG_RE.lastIndex = 0;
      let m = this.PROVIDED_TAG_RE.exec(String(txt || ""));
      while (m) {
        this.registerProvidedPath(m.at(1), exactLow, baseLow);
        m = this.PROVIDED_TAG_RE.exec(String(txt || ""));
      }
    };
    /** Enregistre le chemin affiché sur un bloc déjà purgé. */
    const registerPurged = (rawTxt) => {
      const noIcon = String(rawTxt || "").trim().replace(/^✅\s*/, "");
      const head = noIcon.split(/\s+—\s+/)[0].split(/\s+\|\s+/)[0].trim();
      if (head && this.EXT_RE.test(head)) {
        this.registerProvidedPath(head, exactLow, baseLow);
      }
    };
    scanText(turnEl?.textContent || "");
    if (typeof turnEl?.querySelectorAll === "function") {
      for (const pre of Array.from(turnEl.querySelectorAll("pre"))) {
        if (pre.getAttribute?.("data-gmc-purged") === "true") {
          registerPurged(pre.textContent);
        } else {
          scanText(pre.textContent);
        }
      }
      const spanSel = ".gmc-placeholder-main span, .gmc-group-row span";
      for (const sp of Array.from(turnEl.querySelectorAll(spanSel))) {
        registerPurged(sp.textContent);
      }
    }
    return { exactLow, baseLow };
  }

  /** Nettoie les délimiteurs typographiques autour d'un candidat. */
  normalizeCandidateToken(raw) {
    return String(raw || "")
      .trim()
      .replace(/^[`"'(\[*_«“‘•◦▪▸►–—→-]+|[`"')\]*_»”’.,:;!?#]+$/g, "")
      .replace(/\\/g, "/");
  }

  /** Ajoute un candidat valide non déjà fourni dans la bulle. */
  pushCandidatePath(raw, provided, seen, seenLow) {
    const clean = this.normalizeCandidateToken(raw);
    const badPrefix = /^(?:e\.g|ex|v\d+\.\d+)\./i.test(clean);
    if (!clean || clean.includes("://") || !this.EXT_RE.test(clean)) return;
    if (badPrefix) return;
    const low = clean.toLowerCase();
    const base = low.split("/").at(-1) || "";
    const alreadyProvided = provided.exactLow.has(low)
      || (base && provided.baseLow.has(base));
    if (alreadyProvided || seenLow.has(low)) return;
    seenLow.add(low);
    seen.add(clean);
  }

  /** Extrait les candidats depuis les balises code, listes et texte. */
  extractCandidatePaths(turnEl) {
    if (!turnEl) return [];
    const seen = new Set();
    const seenLow = new Set();
    const provided = this.collectProvidedBlockPaths(turnEl);
    /** Analyse un texte inline pour collecter les chemins cités. */
    const scanInline = (txt) => {
      this.INLINE_FILE_RE.lastIndex = 0;
      let m = this.INLINE_FILE_RE.exec(String(txt || ""));
      while (m) {
        this.pushCandidatePath(m.at(1), provided, seen, seenLow);
        m = this.INLINE_FILE_RE.exec(String(txt || ""));
      }
    };
    const skipSel = [
      "pre", ".gmc-placeholder", ".gmc-floating-bar",
      ".gmc-git-panel", ".gmc-file-req-bar"
    ].join(", ");
    if (typeof turnEl.querySelectorAll === "function") {
      for (const node of Array.from(turnEl.querySelectorAll("code, li"))) {
        if (node.closest?.(skipSel)) continue;
        if (node.tagName === "CODE") {
          this.pushCandidatePath(node.textContent, provided, seen, seenLow);
        }
        scanInline(node.textContent);
      }
    }
    scanInline(turnEl.textContent);
    const all = Array.from(seen);
    const filtered = all.filter(
      (p) => p.split("/").at(-1)?.toLowerCase() !== "instructions_ia.md"
    );
    return filtered.length > 0 ? filtered : all;
  }
}
window.GmcFileRequestParser = FileRequestParser;

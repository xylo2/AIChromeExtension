// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Règles heuristiques de classification des lignes de code, UI, Markdown et balises.
 */
class SpillTextHeuristics {
  /** Initialise les expressions régulières de balises et de motifs de code. */
  constructor() {
    this.FILE_TAG_REGEX = /^(?:(?:#|\/\/)\s*)?=== (?:FILE(?:_PART)?|DELETE_FILE):\s*(.+?)\s*===\s*$/;
    this.DELETE_FILE_REGEX = /^(?:(?:#|\/\/)\s*)?=== DELETE_FILE:\s*(.+?)\s*===\s*$/;
    this.END_FILE_REGEX = /^(?:(?:#|\/\/)\s*)?=== END_FILE ===\s*$/;
    this.INLINE_END_FILE_RE = /\s*(?:(?:#|\/\/)\s*)?=== END_FILE ===\s*$/;
    this.COMMIT_TAG_REGEX = /^(?:(?:#|\/\/)\s*)?=== COMMIT_MESSAGE ===\s*$/;
    this.TRIPLE_BACKTICK = String.fromCharCode(96).repeat(3);
  }

  /** Uniformise les espaces insécables et les fins de ligne en LF. */
  normalizeText(raw) {
    return (raw || "").replace(/\u00a0/g, " ").replace(/\r\n?/g, "\n");
  }

  /** Retourne la première ligne non vide du bloc. */
  findFirstNonEmptyLine(rawText) {
    for (const rawLine of this.normalizeText(rawText).split("\n")) {
      const trimmed = rawLine.trim();
      if (trimmed) return trimmed;
    }
    return "";
  }

  /** Indique si la ligne correspond à une balise FILE, DELETE_FILE, END_FILE ou COMMIT_MESSAGE. */
  isBoundaryTag(text) {
    const first = this.findFirstNonEmptyLine(text);
    return this.FILE_TAG_REGEX.test(first) || this.END_FILE_REGEX.test(first) || this.COMMIT_TAG_REGEX.test(first);
  }

  /** Détecte si l'en-tête du bloc cible un fichier Markdown (.md / .markdown). */
  isMarkdownBlockHeader(rawCode) {
    const m = this.findFirstNonEmptyLine(rawCode).match(this.FILE_TAG_REGEX);
    if (!m) return false;
    const filePath = String(m.at(1) || "").split("|").at(0).trim().toLowerCase();
    return filePath.endsWith(".md") || filePath.endsWith(".markdown");
  }

  /** Sépare un éventuel marqueur === END_FILE === fusionné en fin de texte. */
  splitTrailingEndMarker(rawText) {
    const norm = this.normalizeText(rawText);
    if (!this.INLINE_END_FILE_RE.test(norm)) return { hasEnd: false, beforeEnd: norm };
    return { hasEnd: true, beforeEnd: norm.replace(this.INLINE_END_FILE_RE, "").replace(/\n+$/, "") };
  }

  /** Détecte les artefacts internes FollowUp à exclure du code. */
  isFollowUpArtifact(text) {
    const t = this.normalizeText(text).trim();
    return t === "<FollowUp>" || t === "</FollowUp>" || t.startsWith("<FollowUp>") || t.endsWith("</FollowUp>");
  }
  /** Identifie les textes d'interface Google AI ou noms de langages isolés. */
  isUiOrLangNoise(text) {
    const t = this.normalizeText(text).trim();
    if (/^(?:<!DOCTYPE\s+html>|<html[\s>])/i.test(t)) return false;
    const lower = t.toLowerCase();
    const exactNoise = new Set([
      "extrait de code", "code snippet", "copier", "copy", "copié", "copied",
      "télécharger", "download", "python", "javascript", "js", "ts", "typescript",
      "json", "html", "css", "bash", "sh", "shell", "text", "plaintext", "ini", "toml", "yaml", "md", "markdown"
    ]);
    if (exactNoise.has(lower)) return true;
    return /^(?:extrait de code|code snippet)\s*(?:copier|copy|télécharger|download|\s)*$/i.test(t);
  }

  /** Indique si un bloc Markdown tronqué doit continuer à absorber la suite HTML du tour. */
  looksLikeMarkdownContinuation(node, text) {
    const t = this.normalizeText(text).trim();
    if (!t || this.isFollowUpArtifact(t) || this.isUiOrLangNoise(t) || this.isBoundaryTag(t)) return false;
    const tag = String(node?.tagName || "").toUpperCase();
    if (["UL", "OL", "BLOCKQUOTE", "TABLE", "PRE"].includes(tag) || /^H[1-6]$/.test(tag)) return true;
    if (/^(?:[-*+]\s|\d+\.\s|#{1,6}\s|>\s|\|)/.test(t)) return true;
    return /^(?:P|DIV)$/.test(tag) && t.length > 0 && !/^(?:Voici|Tu peux|Souhaites-tu|Veux-tu)\b/i.test(t);
  }

  /** Évalue heuristiquement si un paragraphe contient du code débordé. */
  looksLikeSpilledCode(text) {
    const t = this.normalizeText(text).trim();
    if (!t || this.isFollowUpArtifact(t) || this.isUiOrLangNoise(t)) return false;
    if (this.isBoundaryTag(t) || t.includes(this.TRIPLE_BACKTICK)) return true;
    if (/^(?:def |async def |class |import |from |if |elif |else:|for |while |try:|except|finally:|with |return |raise |yield |assert |@|function |const |let |var |export |public |private |protected |void |int |str |bool |#include|package |using )/.test(t)) return true;
    if (/^(?:[A-Za-z_][A-Za-z0-9_.]*\s*=|\s{2,}\S|\}|\)|\]|\{|\(|\[|\/\/|\/\*|\*\/|#\s)/.test(t)) return true;
    return /[;{}()[\]=<>]/.test(t) && !/^[A-ZÀ-Ÿ][^.!?]*[.!?]$/.test(t);
  }
}
window.GmcSpillTextHeuristics = SpillTextHeuristics;

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Règles heuristiques de classification des lignes de code, UI et balises.
 */
class SpillTextHeuristics {
  /** Initialise les expressions régulières de balises et de motifs. */
  constructor() {
    this.FILE_TAG_REGEX = new RegExp(
      "^(?:(?:#|//)\\s*)?=== (?:FILE(?:_PART)?|DELETE_FILE):"
        + "\\s*(.+?)\\s*===\\s*$"
    );
    this.DELETE_FILE_REGEX = new RegExp(
      "^(?:(?:#|//)\\s*)?=== DELETE_FILE:\\s*(.+?)\\s*===\\s*$"
    );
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

  /** Indique si la ligne est une balise FILE, DELETE_FILE ou END_FILE. */
  isBoundaryTag(text) {
    const first = this.findFirstNonEmptyLine(text);
    return this.FILE_TAG_REGEX.test(first)
      || this.END_FILE_REGEX.test(first)
      || this.COMMIT_TAG_REGEX.test(first);
  }

  /** Détecte si l'en-tête du bloc cible un fichier Markdown. */
  isMarkdownBlockHeader(rawCode) {
    const m = this.findFirstNonEmptyLine(rawCode).match(this.FILE_TAG_REGEX);
    if (!m) return false;
    const target = String(m.at(1) || "").split("|").at(0).trim();
    const filePath = target.toLowerCase();
    return filePath.endsWith(".md") || filePath.endsWith(".markdown");
  }

  /** Sépare un éventuel marqueur END_FILE fusionné en fin de texte. */
  splitTrailingEndMarker(rawText) {
    const norm = this.normalizeText(rawText);
    if (!this.INLINE_END_FILE_RE.test(norm)) {
      return { hasEnd: false, beforeEnd: norm };
    }
    const beforeEnd = norm
      .replace(this.INLINE_END_FILE_RE, "")
      .replace(/\n+$/, "");
    return { hasEnd: true, beforeEnd };
  }
  /** Détecte les artefacts internes FollowUp à exclure du code. */
  isFollowUpArtifact(text) {
    const t = this.normalizeText(text).trim();
    return t === "<FollowUp>"
      || t === "</FollowUp>"
      || t.startsWith("<FollowUp>")
      || t.endsWith("</FollowUp>");
  }

  /** Identifie les textes d'interface ou noms de langages isolés. */
  isUiOrLangNoise(text) {
    const t = this.normalizeText(text).trim();
    if (/^(?:<!DOCTYPE\s+html>|<html[\s>])/i.test(t)) return false;
    const lower = t.toLowerCase();
    const exactNoise = new Set([
      "extrait de code", "code snippet", "copier", "copy",
      "copié", "copied", "télécharger", "download",
      "python", "javascript", "js", "ts", "typescript",
      "json", "html", "css", "bash", "sh", "shell",
      "text", "plaintext", "ini", "toml", "yaml", "md", "markdown"
    ]);
    if (exactNoise.has(lower)) return true;
    const uiRe = new RegExp(
      "^(?:extrait de code|code snippet)\\s*"
        + "(?:copier|copy|télécharger|download|\\s)*$",
      "i"
    );
    return uiRe.test(t);
  }

  /** Indique si un bloc Markdown tronqué doit absorber la suite HTML. */
  looksLikeMarkdownContinuation(node, text) {
    const t = this.normalizeText(text).trim();
    const skip = !t
      || this.isFollowUpArtifact(t)
      || this.isUiOrLangNoise(t)
      || this.isBoundaryTag(t);
    if (skip) return false;
    const tag = String(node?.tagName || "").toUpperCase();
    const blockTags = ["UL", "OL", "BLOCKQUOTE", "TABLE", "PRE"];
    if (blockTags.includes(tag) || /^H[1-6]$/.test(tag)) return true;
    if (/^(?:[-*+]\s|\d+\.\s|#{1,6}\s|>\s|\|)/.test(t)) return true;
    const leadRe = /^(?:Voici|Tu peux|Souhaites-tu|Veux-tu)\b/i;
    return /^(?:P|DIV)$/.test(tag) && t.length > 0 && !leadRe.test(t);
  }

  /** Évalue heuristiquement si un paragraphe contient du code débordé. */
  looksLikeSpilledCode(text) {
    const t = this.normalizeText(text).trim();
    if (!t || this.isFollowUpArtifact(t) || this.isUiOrLangNoise(t)) {
      return false;
    }
    if (this.isBoundaryTag(t) || t.includes(this.TRIPLE_BACKTICK)) {
      return true;
    }
    const kwRe = new RegExp(
      "^(?:def |async def |class |import |from |if |elif |else:|for "
        + "|while |try:|except|finally:|with |return |raise |yield "
        + "|assert |@|function |const |let |var |export |public "
        + "|private |protected |void |int |str |bool |#include"
        + "|package |using )"
    );
    if (kwRe.test(t)) return true;
    const symRe = new RegExp(
      "^(?:[A-Za-z_][A-Za-z0-9_.]*\\s*=|\\s{2,}\\S"
        + "|\\}|\\)|\\]|\\{|\\(|\\[|//|/\\*|\\*/|#\\s)"
    );
    if (symRe.test(t)) return true;
    const codePunctRe = new RegExp("[;{}()[\\]=<>]");
    const hasCodePunct = codePunctRe.test(t);
    const isSentence = /^[A-ZÀ-Ÿ][^.!?]*[.!?]$/.test(t);
    return hasCodePunct && !isSentence;
  }
}
window.GmcSpillTextHeuristics = SpillTextHeuristics;

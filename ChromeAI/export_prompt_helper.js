// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Découpage en lots <= maxTokens, formatage des prompts et rendu des sélecteurs d'export.
 */
class ExportPromptHelper {
  /** Indique si l'hôte actif est DeepSeek. */
  static isDeepSeekHost() {
    const h = typeof window !== "undefined" ? String(window.location?.hostname || "") : "";
    const dsRoot = ["deepseek", "com"].join(".");
    return h === dsRoot || h.endsWith("." + dsRoot);
  }

  /** Estime le volume en tokens (~4 caractères par token). */
  static estimateTextTokens(text) {
    const s = String(text || "");
    return s ? Math.max(1, Math.ceil(s.length / 4)) : 0;
  }

  /** Regroupe des sections de fichiers en lots <= maxTokens en évitant un reliquat minuscule. */
  static groupSectionsByTokenLimit(sections, maxTokens) {
    const groups = [];
    let currSecs = [];
    let currToks = 0;
    for (const sec of sections) {
      const secToks = ExportPromptHelper.estimateTextTokens(sec);
      if (currSecs.length > 0 && currToks + secToks > maxTokens) {
        groups.push({ secs: currSecs, toks: currToks });
        currSecs = [];
        currToks = 0;
      }
      currSecs.push(sec);
      currToks += secToks;
    }
    if (currSecs.length > 0) groups.push({ secs: currSecs, toks: currToks });
    if (groups.length >= 2) {
      const tail = groups.at(-1);
      if (tail && tail.toks <= Math.round(maxTokens * 0.15)) {
        const prev = groups.at(-2);
        prev.secs.push(...tail.secs);
        prev.toks += tail.toks;
        groups.pop();
      }
    }
    return groups.map((g) => g.secs);
  }
  /** Découpe un export consolidé aux frontières de fichiers. */
  static splitExportIntoChunks(content, filename, maxTokens = 22000) {
    const raw = String(content || "");
    const fname = String(filename || "project_export.txt");
    if (!raw || ExportPromptHelper.estimateTextTokens(raw) <= maxTokens) {
      return [{ filename: fname, content: raw, tokens: ExportPromptHelper.estimateTextTokens(raw), fileCount: 0, part: 1, totalParts: 1 }];
    }
    const sections = [];
    let currBlock = [];
    const isSep = (ln) => /^===\s*FILE:\s*.+===\s*$/.test(ln) || /^---\s+\S.+\s+---\s*$/.test(ln);
    for (const ln of raw.split("\n")) {
      if (isSep(ln) && currBlock.length > 0) {
        sections.push(currBlock.join("\n") + "\n");
        currBlock = [];
      }
      currBlock.push(ln);
    }
    if (currBlock.length > 0) sections.push(currBlock.join("\n"));
    const groups = ExportPromptHelper.groupSectionsByTokenLimit(sections, maxTokens);
    const totalParts = groups.length;
    if (totalParts <= 1) {
      const merged = groups.at(0)?.join("") || raw;
      return [{ filename: fname, content: merged, tokens: ExportPromptHelper.estimateTextTokens(merged), fileCount: sections.length, part: 1, totalParts: 1 }];
    }
    const stem = fname.replace(/\.txt$/i, "");
    return groups.map((secs, idx) => {
      const partNum = idx + 1;
      const partName = `${stem}_part${partNum}_of_${totalParts}.txt`;
      const fullText = `=== LOT ${partNum}/${totalParts} (${secs.length} bloc(s)) ===\n\n` + secs.join("");
      return { filename: partName, content: fullText, tokens: ExportPromptHelper.estimateTextTokens(fullText), fileCount: secs.length, part: partNum, totalParts };
    });
  }

  /** Formate le badge de volume estimé en tokens et fichiers. */
  static formatTokenBadge(info) {
    if (!info || typeof info.tokens !== "number") return "";
    const tokStr = info.tokens >= 1000 ? `~${(info.tokens / 1000).toFixed(1)}k tok` : `~${info.tokens} tok`;
    return ` (${tokStr}${typeof info.files === "number" ? `, ${info.files} fic.` : ""})`;
  }

  /** Construit le message d'accompagnement envoyé avec le fichier joint. */
  static buildExportPrompt(mode, filename, fileCount, estTokens, subpaths = [], chunkInfo = null) {
    const cleanMode = ["full", "code", "tests", "skeleton"].includes(mode) ? mode : "full";
    const tokInfo = estTokens > 0 ? ` (~${estTokens >= 1000 ? `${(estTokens / 1000).toFixed(1)}k` : estTokens} tokens)` : "";
    const countInfo = Number(fileCount) > 0 ? `, ${fileCount} fichier(s)` : "";
    const subInfo = Array.isArray(subpaths) && subpaths.length > 0 ? ` [Dossiers : ${subpaths.join(", ")}]` : "";
    if (chunkInfo && chunkInfo.totalParts > 1) {
      const nextStep = chunkInfo.part === chunkInfo.totalParts
        ? "C'est le dernier lot : tu disposes maintenant de 100 % du projet."
        : `Réponds simplement « Lot ${chunkInfo.part}/${chunkInfo.totalParts} reçu » en attendant le lot ${chunkInfo.part + 1}/${chunkInfo.totalParts} (ne réponds pas encore sur le fond).`;
      return `Fichier joint (\x60${filename}\x60 — Lot ${chunkInfo.part}/${chunkInfo.totalParts}${countInfo}${tokInfo})${subInfo} :\n${nextStep}`;
    }
    const labels = {
      code: "Export partiel : CODE UNIQUEMENT (sans les fichiers de tests)",
      skeleton: "Export partiel : SQUELETTE / SIGNATURES UNIQUEMENT",
      tests: "Export partiel : TESTS UNIQUEMENT",
      full: "Export COMPLET du projet (code + tests)"
    };
    return `Fichier joint (\x60${filename}\x60${countInfo}${tokInfo})${subInfo} — **${labels[cleanMode]}** :`;
  }

  /** Crée une puce case à cocher standardisée pour le menu d'export. */
  static createFilterChip(labelTxt, checked, onChange, extraClass = "", title = "") {
    const lbl = document.createElement("label");
    lbl.className = ("gmc-export-folder-chip " + extraClass).trim();
    if (title) lbl.title = title;
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = Boolean(checked);
    if (!cb.dataset) cb.dataset = {};
    cb.addEventListener("change", onChange);
    const txtNode = typeof document.createTextNode === "function" ? document.createTextNode(` ${labelTxt}`) : ` ${labelTxt}`;
    lbl.append(cb, txtNode);
    return { lbl, cb };
  }
}
window.GmcExportPromptHelper = ExportPromptHelper;

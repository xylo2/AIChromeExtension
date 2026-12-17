// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { SiteAdapter } from "../adapters/index";
import { resolveSiteAdapter } from "../adapters/index";

/** Descripteur d'un lot d'export découpé. */
export interface ExportChunk {
  filename: string;
  content: string;
  tokens: number;
  fileCount: number;
  part: number;
  totalParts: number;
}

/** Informations d'estimation de volume retournées par /export-preview. */
export interface ExportModeEstimate {
  tokens?: number;
  files?: number;
}

/**
 * Découpage en lots <= maxTokens, formatage des prompts et sélecteurs.
 */
export class ExportPromptHelper {
  /** Résout l'adaptateur de plateforme IA pour l'hôte actif. */
  static getSiteAdapter(): SiteAdapter {
    const h = typeof window !== "undefined"
      ? String(window.location?.hostname || "").toLowerCase()
      : "";
    return resolveSiteAdapter(h);
  }

  /** Indique si l'hôte actif est DeepSeek. */
  static isDeepSeekHost(): boolean {
    return ExportPromptHelper.getSiteAdapter().id === "deepseek";
  }

  /** Estime le volume en tokens (~4 caractères par token). */
  static estimateTextTokens(text: string): number {
    const s = String(text || "");
    return s ? Math.max(1, Math.ceil(s.length / 4)) : 0;
  }

  /** Regroupe des sections de fichiers en lots <= maxTokens. */
  static groupSectionsByTokenLimit(sections: string[], maxTokens: number): string[][] {
    const groups: Array<{ secs: string[]; toks: number }> = [];
    let currSecs: string[] = [];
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
        const prev = groups.at(-2)!;
        prev.secs.push(...tail.secs);
        prev.toks += tail.toks;
        groups.pop();
      }
    }
    return groups.map((g) => g.secs);
  }
  /** Découpe un export consolidé aux frontières de fichiers. */
  static splitExportIntoChunks(
    content: string,
    filename: string,
    maxTokens = 22000
  ): ExportChunk[] {
    const raw = String(content || "");
    const fname = String(filename || "project_export.txt");
    const totalEst = ExportPromptHelper.estimateTextTokens(raw);
    if (!raw || totalEst <= maxTokens) {
      return [{
        filename: fname,
        content: raw,
        tokens: totalEst,
        fileCount: 0,
        part: 1,
        totalParts: 1,
      }];
    }
    const sections: string[] = [];
    let currBlock: string[] = [];
    /** Indique si la ligne marque une frontière de fichier exporté. */
    const isSep = (ln: string) => (
      /^===\s*FILE:\s*.+===\s*$/.test(ln)
      || /^---\s+\S.+\s+---\s*$/.test(ln)
    );
    for (const ln of raw.split("\n")) {
      if (isSep(ln) && currBlock.length > 0) {
        sections.push(currBlock.join("\n") + "\n");
        currBlock = [];
      }
      currBlock.push(ln);
    }
    if (currBlock.length > 0) sections.push(currBlock.join("\n"));
    const groups = ExportPromptHelper.groupSectionsByTokenLimit(
      sections,
      maxTokens
    );
    const totalParts = groups.length;
    if (totalParts <= 1) {
      const merged = groups.at(0)?.join("") || raw;
      return [{
        filename: fname,
        content: merged,
        tokens: ExportPromptHelper.estimateTextTokens(merged),
        fileCount: sections.length,
        part: 1,
        totalParts: 1,
      }];
    }
    const stem = fname.replace(/\.txt$/i, "");
    return groups.map((secs, idx) => {
      const partNum = idx + 1;
      const partName = `${stem}_part${partNum}_of_${totalParts}.txt`;
      const banner = `=== LOT ${partNum}/${totalParts} (${secs.length} bloc(s)) ===\n\n`;
      const fullText = banner + secs.join("");
      return {
        filename: partName,
        content: fullText,
        tokens: ExportPromptHelper.estimateTextTokens(fullText),
        fileCount: secs.length,
        part: partNum,
        totalParts,
      };
    });
  }
  /** Formate le badge de volume estimé en tokens et fichiers. */
  static formatTokenBadge(info?: ExportModeEstimate | null): string {
    if (!info || typeof info.tokens !== "number") return "";
    const tokStr = info.tokens >= 1000
      ? `~${(info.tokens / 1000).toFixed(1)}k tok`
      : `~${info.tokens} tok`;
    const ficStr = typeof info.files === "number" ? `, ${info.files} fic.` : "";
    return ` (${tokStr}${ficStr})`;
  }

  /** Construit le message d'accompagnement envoyé avec le fichier joint. */
  static buildExportPrompt(
    mode: string,
    filename: string,
    fileCount?: number,
    estTokens = 0,
    subpaths: string[] = [],
    chunkInfo: Pick<ExportChunk, "part" | "totalParts"> | null = null
  ): string {
    const validModes = ["full", "code", "tests", "skeleton"] as const;
    const cleanMode = (validModes as readonly string[]).includes(mode)
      ? (mode as (typeof validModes)[number])
      : "full";
    const fmtTok = estTokens >= 1000
      ? `${(estTokens / 1000).toFixed(1)}k`
      : estTokens;
    const tokInfo = estTokens > 0 ? ` (~${fmtTok} tokens)` : "";
    const countInfo = Number(fileCount) > 0 ? `, ${fileCount} fichier(s)` : "";
    const hasSubs = Array.isArray(subpaths) && subpaths.length > 0;
    const subInfo = hasSubs ? ` [Dossiers : ${subpaths.join(", ")}]` : "";
    const bt = "\x60";
    if (chunkInfo && chunkInfo.totalParts > 1) {
      const isLast = chunkInfo.part === chunkInfo.totalParts;
      const nextStep = isLast
        ? "C'est le dernier lot : tu disposes maintenant de 100 % du projet."
        : `Réponds simplement « Lot ${chunkInfo.part}/${chunkInfo.totalParts} reçu » `
          + `en attendant le lot ${chunkInfo.part + 1}/${chunkInfo.totalParts} `
          + "(ne réponds pas encore sur le fond).";
      const partTag = `${chunkInfo.part}/${chunkInfo.totalParts}`;
      return `Fichier joint (${bt}${filename}${bt} — Lot ${partTag}`
        + `${countInfo}${tokInfo})${subInfo} :\n${nextStep}`;
    }
    const labels: Record<(typeof validModes)[number], string> = {
      code: "Export partiel : CODE UNIQUEMENT (sans les fichiers de tests)",
      skeleton: "Export partiel : SQUELETTE / SIGNATURES UNIQUEMENT",
      tests: "Export partiel : TESTS UNIQUEMENT",
      full: "Export COMPLET du projet (code + tests)",
    };
    return `Fichier joint (${bt}${filename}${bt}${countInfo}${tokInfo})`
      + `${subInfo} — **${labels[cleanMode]}** :`;
  }

  /** Crée une puce case à cocher standardisée pour le menu d'export. */
  static createFilterChip(
    labelTxt: string,
    checked: boolean | undefined,
    onChange: () => void,
    extraClass = "",
    title = ""
  ): { lbl: HTMLLabelElement; cb: HTMLInputElement } {
    const lbl = document.createElement("label");
    lbl.className = ("gmc-export-folder-chip " + extraClass).trim();
    if (title) lbl.title = title;
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = Boolean(checked);
    if (!cb.dataset) (cb as unknown as { dataset: Record<string, string> }).dataset = {};
    cb.addEventListener("change", onChange);
    const txtNode = typeof document.createTextNode === "function"
      ? document.createTextNode(` ${labelTxt}`)
      : (` ${labelTxt}` as unknown as Text);
    lbl.append(cb, txtNode);
    return { lbl, cb };
  }
}

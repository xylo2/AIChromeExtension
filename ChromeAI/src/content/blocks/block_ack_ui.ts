// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { SpillCollectResult } from "../parser/spill_detector";
import type { TrackedBlockItem } from "./block_controls_render";

/** Contrat minimal de SpillDetector attendu par BlockAckUiHelper. */
export interface BlockAckSpillTarget {
  FILE_TAG_REGEX?: RegExp;
  findFirstNonEmptyLine(rawText: string): string;
  extractRawCode(el: Element): string;
  collect(el: Element | null): SpillCollectResult;
}

/** Contrat minimal de CodeBlockManager attendu par BlockAckUiHelper. */
export interface BlockAckUiManagerTarget {
  spill: BlockAckSpillTarget;
  trackedBlocks: TrackedBlockItem[];
  scan(preExisting?: boolean): void;
  isItemPurged(item: TrackedBlockItem): boolean;
}

/** Gestion visuelle des états d'attente, extraction et repli. */
export class BlockAckUiHelper {
  /** Calcule une empreinte stable par en-tête et début de code. */
  static computeBlockSignature(headerName: string, rawCode: string): string {
    const hdr = String(headerName || "").trim();
    const head = String(rawCode || "").replace(/\s+/g, " ").trim();
    return hdr ? `${hdr}|${head.slice(0, 160)}` : "";
  }

  /** Garantit la balise FILE / FILE_PART / DELETE_FILE en 1re ligne. */
  static ensureHeaderLine(
    headerName: string,
    codeText: string,
    spill: BlockAckSpillTarget | null,
    isDelete = false
  ): string {
    const hdr = String(headerName || "").trim();
    const body = String(codeText || "").trim();
    if (!hdr || hdr === "image.svg") {
      return body;
    }
    if (isDelete) {
      return `=== DELETE_FILE: ${hdr} ===\n=== END_FILE ===`;
    }
    const first = spill
      ? spill.findFirstNonEmptyLine(body)
      : body.split("\n").map((l) => l.trim()).find(Boolean) || "";
    const re = /^(?:(?:#|\/\/)\s*)?=== (?:FILE(?:_PART)?|DELETE_FILE):/;
    if ((spill?.FILE_TAG_REGEX || re).test(first)) {
      return body;
    }
    const tag = `=== ${hdr.includes("|") ? "FILE_PART" : "FILE"}: ${hdr} ===`;
    return body ? `${tag}\n${body}` : tag;
  }

  /** Collecte les en-têtes cibles uniques d'une liste de blocs. */
  static collectTargetHeaders(targets: Array<Pick<TrackedBlockItem, "headerName">>): string[] {
    const out: string[] = [];
    for (const item of targets || []) {
      const clean = String(item?.headerName || "")
        .trim()
        .replace(/\\/g, "/")
        .replace(/\s+/g, " ");
      if (clean && clean !== "image.svg" && !out.includes(clean)) {
        out.push(clean);
      }
    }
    return out;
  }

  /** Résout la liste de blocs actifs après re-render DOM éventuel. */
  static resolveLiveTargets(
    targets: TrackedBlockItem[],
    mgr: BlockAckUiManagerTarget
  ): TrackedBlockItem[] {
    const raw = Array.isArray(targets) ? targets.filter(Boolean) : [];
    if (raw.some((it) => it?.el && it.el.isConnected === false)) {
      mgr.scan(false);
    }
    return raw.map((it) => {
      if (!it?.el || it.el.isConnected !== false) {
        return it;
      }
      return mgr.trackedBlocks.find(
        (b) => b?.headerName === it.headerName && !mgr.isItemPurged(b)
      ) || it;
    });
  }

  /** Extrait le code complet d'un bloc avec débordement et en-tête. */
  static extractSingleItemCode(
    item: TrackedBlockItem,
    mgr: BlockAckUiManagerTarget
  ): string {
    const isDel = Boolean(item?.isDeleteBlock);
    if (mgr.isItemPurged(item) && item.cachedCombinedCode) {
      return BlockAckUiHelper.ensureHeaderLine(
        item.headerName,
        item.cachedCombinedCode,
        mgr.spill,
        isDel
      );
    }
    const base = item?.isVirtualSegment
      ? (item.virtualRawCode || "")
      : mgr.spill.extractRawCode(item.el);
    const sp = !item?.isVirtualSegment || item.isLastVirtualSegment
      ? mgr.spill.collect(item.el)
      : null;
    if (sp) {
      item.spilledNodes = sp.nodes;
    }
    const raw = [sp?.beforeText, base, sp?.afterText].filter(Boolean).join("\n");
    const out = BlockAckUiHelper.ensureHeaderLine(
      item.headerName,
      raw,
      mgr.spill,
      isDel
    );
    if (out) {
      item.cachedCombinedCode = out;
    }
    return out;
  }
  /** Met à jour le libellé temporaire d'un élément pendant l'envoi. */
  static setPendingLabel(
    el: HTMLElement | null | undefined,
    key: string,
    statusMsg: string,
    suffix = false
  ): void {
    if (!el) {
      return;
    }
    const ds = el.dataset || ((el as unknown as { dataset: Record<string, string> }).dataset = {});
    if (statusMsg) {
      if (!ds[key]) {
        ds[key] = el.textContent || "";
      }
      el.textContent = suffix
        ? `${ds[key]} — ${statusMsg}`
        : statusMsg;
    } else if (ds[key]) {
      el.textContent = ds[key]!;
      delete ds[key];
    }
  }

  /** Écrit le contenu dans le presse-papiers et sonde l'acquittement. */
  static async confirmViaClipboardFallback(
    ackCls: {
      sendRuntimeMessage: (payload: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
      hasConfirmedHeaders: (
        st: Record<string, unknown>,
        expected: string[],
        baseSeq: number,
        counts: Map<string, number>
      ) => boolean;
      isDirectRejection: (st: Record<string, unknown> | null) => boolean;
    },
    expected: string[],
    payload: string,
    direct: Record<string, unknown> | null
  ): Promise<{ ok: boolean; rejected?: string; reason?: string }> {
    const clip = typeof navigator !== "undefined" ? navigator.clipboard : null;
    let wroteClip = false;
    if (clip?.writeText) {
      await clip.writeText(payload);
      wroteClip = true;
    }
    const msg = { type: "REFRESH_STATUS", softRefresh: true };
    const base = await ackCls.sendRuntimeMessage(msg);
    if (!base || !base.running || expected.length === 0) {
      return { ok: true, rejected: "" };
    }
    const baseSeq = Number(base.processedSeq || 0);
    const rawCounts = (base.processedHeaderCounts as Record<string, number>) || {};
    const counts = new Map<string, number>(Object.entries(rawCounts));
    const deadline = Date.now() + 2600;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 220));
      const st = await ackCls.sendRuntimeMessage(msg);
      if (st && ackCls.hasConfirmedHeaders(st, expected, baseSeq, counts)) {
        return { ok: true, rejected: "" };
      }
      if (ackCls.isDirectRejection(st)) {
        return { ok: false, rejected: String(st?.lastEvent || "Bloc rejeté") };
      }
    }
    const isAuth = /401|unauthorized|jeton|token/i.test(String(direct?.error || ""));
    if (wroteClip && isAuth) {
      return { ok: true, rejected: "" };
    }
    return { ok: false, reason: String(direct?.error || "Timeout (2600 ms)") };
  }

  /** Applique ou retire l'état d'attente visuelle d'un bloc suivi. */
  static syncSingleTargetPending(item: TrackedBlockItem | null | undefined, statusMsg = ""): void {
    if (!item) {
      return;
    }
    const awaiting = Boolean(statusMsg);
    item.awaitingWatcherAck = awaiting;
    if (item.batchBtn) {
      item.batchBtn.disabled = awaiting;
      BlockAckUiHelper.setPendingLabel(item.batchBtn, "origLabel", statusMsg);
    }
    for (const btn of item.purgeButtons || []) {
      if (btn) {
        btn.disabled = awaiting;
      }
    }
    for (const row of Array.from(item.groupListEl?.children || [])) {
      const lbl = (row?.firstElementChild || Array.from(row?.children || [])[0]) as HTMLElement | undefined;
      BlockAckUiHelper.setPendingLabel(lbl, "origTxt", statusMsg, true);
    }
  }

  /** Affiche brièvement le motif de rejet sur la carte/bouton du bloc. */
  static flashRejectionNotice(targets: TrackedBlockItem[], reason: string): void {
    const shortMsg = String(reason || "Rejeté").slice(0, 48);
    for (const item of targets || []) {
      if (item?.batchBtn) {
        item.batchBtn.textContent = `⚠️ ${shortMsg}`;
        item.batchBtn.title = String(reason || "");
      }
      if (item?.labelEl) {
        item.labelEl.title = String(reason || "");
      }
    }
  }
}

const g = globalThis as Record<string, unknown>;
g.GmcBlockAckUiHelper = BlockAckUiHelper;
if (typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).GmcBlockAckUiHelper =
    BlockAckUiHelper;
}

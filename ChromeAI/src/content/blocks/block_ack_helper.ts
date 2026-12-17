// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { isRuntimeAlive } from "../../shared/messages";
import type { BlockAckSpillTarget, BlockAckUiManagerTarget } from "./block_ack_ui";
import { BlockAckUiHelper } from "./block_ack_ui";
import type { TrackedBlockItem } from "./block_controls_render";
import type { BlockControlsUiHelper } from "./block_controls_ui";

/** Contrat complet attendu de CodeBlockManager par BlockAckHelper. */
export interface BlockAckManagerTarget extends BlockAckUiManagerTarget {
  spill: BlockAckSpillTarget & {
    splitMergedBlocks?: (rawText: string) => Array<{
      headerName: string;
      isDeleteBlock: boolean;
      code: string;
    }>;
  };
  controlsUi: BlockControlsUiHelper | null;
  onPurge?: (() => void) | null;
  onManualCopy?: (() => void) | null;
  pruneDisconnectedBlocks(): void;
  isDeleteHeader(rawCode: string): boolean;
  detectHeaderName(rawCode: string): string | null;
  registerTrackedSegment(
    pre: Element,
    seg: {
      headerName: string;
      isDeleteBlock?: boolean;
      code?: string;
      isVirtualSegment?: boolean;
      isLastVirtualSegment?: boolean;
    },
    preExisting: boolean,
    insertAnchor: boolean
  ): void;
  groupTurnBlocks(): void;
  refreshAllBlockControls(): void;
  purgeDomOnly(item: TrackedBlockItem): boolean;
  hasNextUnpurgedBlock(item: TrackedBlockItem): boolean;
  maybeAutoSendSuite(item: TrackedBlockItem): boolean;
  syncItem(item: TrackedBlockItem): void;
}

/** Acquittement monotone avant purge DOM et repli autonome de scan. */
export class BlockAckHelper {
  /** Calcule une empreinte stable par en-tête et début de code. */
  static computeBlockSignature(headerName: string, rawCode: string): string {
    return BlockAckUiHelper.computeBlockSignature(headerName, rawCode);
  }

  /** Garantit la balise FILE / FILE_PART / DELETE_FILE en 1re ligne. */
  static ensureHeaderLine(
    headerName: string,
    codeText: string,
    spill: BlockAckSpillTarget | null,
    isDelete = false
  ): string {
    return BlockAckUiHelper.ensureHeaderLine(headerName, codeText, spill, isDelete);
  }

  /** Collecte les en-têtes cibles uniques d'une liste de blocs. */
  static collectTargetHeaders(targets: Array<Pick<TrackedBlockItem, "headerName">>): string[] {
    return BlockAckUiHelper.collectTargetHeaders(targets);
  }

  /** Résout la liste de blocs actifs après re-render DOM éventuel. */
  static resolveLiveTargets(
    targets: TrackedBlockItem[],
    mgr: BlockAckUiManagerTarget
  ): TrackedBlockItem[] {
    return BlockAckUiHelper.resolveLiveTargets(targets, mgr);
  }

  /** Extrait le code complet d'un bloc avec débordement et en-tête. */
  static extractSingleItemCode(
    item: TrackedBlockItem,
    mgr: BlockAckUiManagerTarget
  ): string {
    return BlockAckUiHelper.extractSingleItemCode(item, mgr);
  }

  /** Extrait le code combiné d'un bloc seul ou d'un groupe de tour. */
  static extractCombinedCode(
    item: TrackedBlockItem,
    mgr: BlockAckUiManagerTarget
  ): string {
    const members = Array.isArray(item?.groupItems) && item.groupItems.length > 1
      ? item.groupItems
      : [item];
    return members
      .map((m) => BlockAckHelper.extractSingleItemCode(m, mgr))
      .filter(Boolean)
      .join("\n\n");
  }

  /** Parcourt les balises pre et enregistre les nouveaux blocs. */
  static scanDocumentBlocks(mgr: BlockAckManagerTarget, preExisting = false): void {
    mgr.pruneDisconnectedBlocks();
    if (typeof document?.querySelectorAll !== "function") return;
    for (const pre of Array.from(document.querySelectorAll("pre"))) {
      if (pre.getAttribute("data-gmc-processed") === "true") continue;
      const raw = mgr.spill.extractRawCode(pre);
      const isDel = mgr.isDeleteHeader(raw);
      if (!raw.includes("\n") && !preExisting && !isDel) continue;
      const headerName = mgr.detectHeaderName(raw);
      if (!headerName || !mgr.controlsUi) continue;
      pre.setAttribute("data-gmc-processed", "true");
      const merged = mgr.spill.splitMergedBlocks?.(raw) || [];
      if (merged.length > 1) {
        merged.forEach((seg, idx) => {
          const isLastVirtualSegment = idx === merged.length - 1;
          const info = { ...seg, isVirtualSegment: true, isLastVirtualSegment };
          mgr.registerTrackedSegment(pre, info, preExisting, idx === 0);
        });
      } else {
        const info = { headerName, isDeleteBlock: isDel, code: raw };
        mgr.registerTrackedSegment(pre, info, preExisting, true);
      }
    }
    mgr.groupTurnBlocks();
    mgr.refreshAllBlockControls();
  }
  /** Envoie un message au service worker en gérant lastError. */
  static sendRuntimeMessage(
    payload: Record<string, unknown>
  ): Promise<Record<string, unknown> | null> {
    return new Promise((resolve) => {
      if (!isRuntimeAlive() || typeof chrome.runtime?.sendMessage !== "function") {
        resolve(null);
        return;
      }
      try {
        chrome.runtime.sendMessage(payload, (res) => {
          resolve(chrome.runtime?.lastError ? null : ((res as Record<string, unknown>) || null));
        });
      } catch {
        resolve(null);
      }
    });
  }

  /** Journalise un échec d'assemblage dans le Service Worker et la console. */
  static reportAckFailure(reason: string, expected: string[] = []): void {
    const scope = expected.slice(0, 3).join(", ");
    const detail = scope ? `${reason} [${scope}]` : reason;
    if (typeof console !== "undefined" && console.warn) {
      console.warn("[ChromeAI] Échec copie/purge :", detail);
    }
    void BlockAckHelper.sendRuntimeMessage({
      type: "LOG_LOCAL_EVENT",
      category: "ERR",
      message: detail,
    });
  }

  /** Indique si la réponse HTTP directe signale un rejet immédiat. */
  static isDirectRejection(direct: Record<string, unknown> | null | undefined): boolean {
    if (!direct) return false;
    if (direct.blocked === true) return true;
    const msg = String(direct.error || direct.last_event || "").trim();
    return /^\[(?:BLOQU[EÉ]|ENT[ÊE]TE CASS[ÉE]|SYNTAXE|TRUNC|TAILLE)\]/i.test(msg);
  }

  /** Vérifie par compteur monotone l'acquittement des en-têtes. */
  static hasConfirmedHeaders(
    st: Record<string, unknown> | null | undefined,
    expected: string[],
    baseSeq = 0,
    baseCounts: Map<string, number> | null = null
  ): boolean {
    if (!st || !st.running) return true;
    if (Number(st.processedSeq || 0) <= Number(baseSeq || 0)) return false;
    const counts = (st.processedHeaderCounts as Record<string, number>) || {};
    const acks = Array.isArray(st.processedHeaders) ? (st.processedHeaders as string[]) : [];
    return expected.every((hdr) => (
      baseCounts?.has?.(hdr)
        ? Number(counts[hdr] || 0) > Number(baseCounts.get(hdr) || 0)
        : acks.includes(hdr)
    ));
  }

  /** Met à jour l'état d'attente visuelle d'un bloc suivi. */
  static syncSingleTargetPending(item: TrackedBlockItem | null | undefined, statusMsg = ""): void {
    BlockAckUiHelper.syncSingleTargetPending(item, statusMsg);
  }

  /** Copie les blocs ciblés, attend confirmation puis purge le DOM. */
  static async copyAndPurgeTargets(
    targets: TrackedBlockItem[],
    isAutoCycle: boolean,
    mgr: BlockAckManagerTarget
  ): Promise<number> {
    const live = BlockAckHelper.resolveLiveTargets(targets, mgr);
    const ready = live.filter((it) => !mgr.isItemPurged(it) && !it.awaitingWatcherAck);
    if (ready.length === 0) return 0;
    const payload = ready.map((it) => {
      const text = it._capturedPayload || BlockAckHelper.extractSingleItemCode(it, mgr);
      it._capturedPayload = "";
      return text;
    }).filter(Boolean).join("\n\n");
    const ok = Boolean(payload) && await BlockAckHelper.copyAndConfirmBeforePurge(ready, payload, mgr);
    if (!ok) return 0;
    const purgedCount = ready.filter((item) => mgr.purgeDomOnly(item)).length;
    if (purgedCount > 0) {
      mgr.refreshAllBlockControls();
      mgr.onPurge?.();
      if (!isAutoCycle) mgr.onManualCopy?.();
      const last = ready.at(-1);
      if (last && !isAutoCycle && !mgr.hasNextUnpurgedBlock(last)) {
        mgr.maybeAutoSendSuite(last);
      }
    }
    return purgedCount;
  }

  /** Copie dans le presse-papiers et vérifie l'acquittement. */
  static async copyAndConfirmBeforePurge(
    targets: TrackedBlockItem[],
    payload: string,
    mgr: Pick<BlockAckManagerTarget, "syncItem">
  ): Promise<boolean> {
    const expected = BlockAckHelper.collectTargetHeaders(targets);
    targets.forEach((it) => BlockAckHelper.syncSingleTargetPending(it, "⏳ Envoi..."));
    let rejectedReason = "";
    try {
      const direct = await BlockAckHelper.sendRuntimeMessage({
        type: "PROCESS_CLIPBOARD_DIRECT",
        text: payload,
      });
      if (direct?.ok && !direct?.ignored && Number(direct.updated ?? 1) > 0) return true;
      if (BlockAckHelper.isDirectRejection(direct)) {
        rejectedReason = String(direct?.error || direct?.last_event || "");
        BlockAckHelper.reportAckFailure(rejectedReason || "Bloc rejeté", expected);
        return false;
      }
      const fb = await BlockAckUiHelper.confirmViaClipboardFallback(
        BlockAckHelper,
        expected,
        payload,
        direct
      );
      if (!fb.ok) {
        rejectedReason = fb.rejected || "";
        BlockAckHelper.reportAckFailure(rejectedReason || fb.reason || "Erreur inconnue", expected);
      }
      return fb.ok;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erreur inconnue";
      BlockAckHelper.reportAckFailure(msg, expected);
      return false;
    } finally {
      for (const item of targets) {
        BlockAckHelper.syncSingleTargetPending(item, "");
        if (item?.el && item?.cardEl) mgr.syncItem(item);
      }
      if (rejectedReason) BlockAckUiHelper.flashRejectionNotice(targets, rejectedReason);
    }
  }
}

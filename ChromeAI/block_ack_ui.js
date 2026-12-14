// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Gestion visuelle des états d'attente et de rejet lors d'un envoi. */
class BlockAckUiHelper {
  /** Met à jour le libellé temporaire d'un élément pendant l'envoi. */
  static setPendingLabel(el, key, statusMsg, suffix = false) {
    if (!el) return;
    if (statusMsg) {
      el.dataset ||= {};
      if (!el.dataset[key]) el.dataset[key] = el.textContent || "";
      el.textContent = suffix
        ? `${el.dataset[key]} — ${statusMsg}`
        : statusMsg;
    } else if (el.dataset?.[key]) {
      el.textContent = el.dataset[key];
      delete el.dataset[key];
    }
  }

  /** Applique ou retire l'état d'attente visuelle d'un bloc suivi. */
  static syncSingleTargetPending(item, statusMsg = "") {
    if (!item) return;
    const awaiting = Boolean(statusMsg);
    item.awaitingWatcherAck = awaiting;
    if (item.batchBtn) {
      item.batchBtn.disabled = awaiting;
      BlockAckUiHelper.setPendingLabel(item.batchBtn, "origLabel", statusMsg);
    }
    for (const btn of item.purgeButtons || []) {
      if (btn) btn.disabled = awaiting;
    }
    for (const row of Array.from(item.groupListEl?.children || [])) {
      const lbl = row?.firstElementChild || Array.from(row?.children || [])[0];
      BlockAckUiHelper.setPendingLabel(lbl, "origTxt", statusMsg, true);
    }
  }

  /** Affiche brièvement le motif de rejet sur la carte/bouton du bloc. */
  static flashRejectionNotice(targets, reason) {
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

globalThis.GmcBlockAckUiHelper = BlockAckUiHelper;
if (typeof window !== "undefined") window.GmcBlockAckUiHelper = BlockAckUiHelper;

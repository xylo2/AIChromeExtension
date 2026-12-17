// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { PanelDragHelper } from "../ui/panel_drag_helper";

/** Détail d'erreur de syntaxe retourné par /last-syntax-error. */
export interface SyntaxErrorDetail {
  file?: string;
  message?: string;
  snippet?: string;
}

/** Contrat minimal attendu de EventHistoryPanelManager pour la modale .prev. */
export interface EventHistoryDiffTarget {
  diffPanelEl: HTMLElement | null;
  sendBgMessage?: (
    msg: Record<string, unknown>,
    cb: (res?: { ok?: boolean; diff?: string }) => void
  ) => void;
  closeDiffModal(): void;
  makeRowActionBtn(
    label: string,
    title: string,
    onClickFn: () => void
  ): HTMLButtonElement;
  triggerEntryAction(msgType: string, subject: string): void;
}

/**
 * Popin de diff avant/après (.prev) et formatage des rapports d'anomalies pour l'IA.
 */
export class EventHistoryDiffUiHelper {
  /** Construit le conteneur coloré (rouge/vert/contexte) d'un diff unifié. */
  static buildColoredDiffView(diffText: string): HTMLDivElement {
    const box = document.createElement("div");
    box.className = "gmc-test-output-pre gmc-diff-viewer-box";
    for (const rawLine of String(diffText || "").split("\n")) {
      const ln = document.createElement("div");
      ln.className = "gmc-diff-line";
      if (rawLine.startsWith("+++") || rawLine.startsWith("---")) {
        ln.classList.add("gmc-diff-meta");
      } else if (rawLine.startsWith("@@")) {
        ln.classList.add("gmc-diff-hunk");
      } else if (rawLine.startsWith("+")) {
        ln.classList.add("gmc-diff-add");
      } else if (rawLine.startsWith("-")) {
        ln.classList.add("gmc-diff-del");
      }
      ln.textContent = rawLine || " ";
      box.appendChild(ln);
    }
    return box;
  }

  /** Ouvre la popin de diff unifié avant/après (.prev) avec bouton Restaurer. */
  static openPrevDiffModal(
    panelMgr: EventHistoryDiffTarget,
    subject: string
  ): void {
    if (typeof panelMgr?.sendBgMessage !== "function" || !subject) return;
    panelMgr.sendBgMessage({ type: "GET_FILE_PREV_DIFF", file: subject }, (res) => {
      if (!res?.ok) return;
      panelMgr.closeDiffModal();
      const modal = document.createElement("div");
      modal.className = "gmc-git-panel gmc-test-output-panel gmc-diff-modal-panel";
      const header = document.createElement("div");
      header.className = "gmc-git-panel-header";
      header.textContent = `🔍 Diff avant/après (.prev) — ${subject}`;
      const diffBox = EventHistoryDiffUiHelper.buildColoredDiffView(res.diff || "");
      const actions = document.createElement("div");
      actions.className = "gmc-git-panel-actions";
      const restoreBtn = panelMgr.makeRowActionBtn(
        "↩️ Restaurer l'ancienne version",
        "",
        () => panelMgr.triggerEntryAction("RESTORE_FILE_PREV", subject)
      );
      restoreBtn.className = "gmc-git-btn-validate";
      const closeBtn = panelMgr.makeRowActionBtn(
        "Fermer",
        "",
        () => panelMgr.closeDiffModal()
      );
      closeBtn.className = "gmc-git-btn-close";
      actions.append(restoreBtn, closeBtn);
      modal.append(header, diffBox, actions);
      document.body.appendChild(modal);
      PanelDragHelper.attach(modal, header, "prev_diff_modal");
      panelMgr.diffPanelEl = modal;
    });
  }
  /** Construit les questions et consignes de découpage pour les fichiers > 250 lignes. */
  static buildSizeQuestions(
    broken: string[],
    extractSubjectFn: (ev: string) => string
  ): string[] {
    const out: string[] = [];
    for (const ev of broken) {
      if (!/^\[TAILLE\]/i.test(String(ev || "").trim())) continue;
      const file = extractSubjectFn(ev) || "ce fichier";
      const count = ev.match(/\((\d+)\s+lignes/i)?.[1] || "> 250";
      out.push(
        `Pourquoi as-tu envoyé le fichier \`${file}\` à ${count} lignes `
        + "alors que le maximum autorisé est 250 lignes ?"
      );
    }
    if (out.length > 0) {
      out.push(
        "Vérifie ta méthode de comptage des lignes (compte les sauts de ligne réels "
        + "ou utilise un outil Python plutôt qu'une estimation), puis découpe les fichiers "
        + "trop gros en créant des classes dans d'autres fichiers."
      );
    }
    return out;
  }

  /** Construit le prompt complet signalant les statuts KO et fichiers trop longs à l'IA. */
  static buildBrokenFilesPrompt(
    broken: string[],
    syntaxErr: SyntaxErrorDetail | null | undefined,
    extractSubjectFn: (ev: string) => string
  ): string {
    const ticks = String.fromCharCode(96).repeat(3);
    const lines = [
      "Statuts non fonctionnels ou fichiers trop volumineux détectés :",
      ticks + "text",
      broken.join("\n"),
      ticks,
    ];
    if (syntaxErr?.file) {
      lines.push(
        `Détail dans \x60${syntaxErr.file}\x60 (${syntaxErr.message || ""}) :`,
        ticks + "text",
        String(syntaxErr.snippet || ""),
        ticks
      );
    }
    lines.push(...EventHistoryDiffUiHelper.buildSizeQuestions(broken, extractSubjectFn));
    lines.push(
      "Peux-tu corriger, compléter ou découper les fichiers concernés (max 250 lignes/fichier) ?"
    );
    return lines.join("\n");
  }
}

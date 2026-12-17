// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { PanelDragHelper } from "../ui/panel_drag_helper";
import type { EventHistoryDiffTarget, SyntaxErrorDetail } from "./event_history_diff_ui";
import { EventHistoryDiffUiHelper } from "./event_history_diff_ui";

/** État du watcher manipulé par la popin de suivi d'assemblage. */
export interface HistoryWatcherState {
  activeProject?: string;
  lastEvent?: string | null;
  recentEvents?: string[];
  eventTimestamps?: Record<string, string>;
  prevFiles?: string[];
  lockedFiles?: string[];
  stagedFiles?: string[];
  hasSyntaxError?: boolean;
  hasHeaderError?: boolean;
}

/** Réponse retournée par les actions de restauration/verrouillage/reset. */
export interface HistoryActionReply {
  ok?: boolean;
  diff?: string;
  last_event?: string | null;
  recent_events?: string[];
  event_timestamps?: Record<string, string>;
  prev_files?: string[];
  locked_files?: string[];
  staged_files?: string[];
  syntax_error?: SyntaxErrorDetail | null;
}

/**
 * Popin mobile affichant le dernier statut horodaté de chacun des 10 derniers
 * fichiers, le verrouillage 🔒/🔓 (.staged), le diff (.prev) et la restauration.
 */
export class EventHistoryPanelManager implements EventHistoryDiffTarget {
  readonly chat: {
    insertPrompt?: (
      prompt: string,
      opts?: boolean | { minDelayMs?: number; maxWaitMs?: number }
    ) => boolean;
  } | null;
  readonly sendBgMessage?: (
    msg: Record<string, unknown>,
    cb: (res?: HistoryActionReply) => void
  ) => void;
  readonly budget: { recordPayload?: (text: string) => void } | null;
  readonly onBeforeSend: ((broken: string[]) => void) | null;
  readonly onRunFileTest: ((filePath: string) => void) | null;

  panelEl: HTMLDivElement | null = null;
  headerEl: HTMLDivElement | null = null;
  listEl: HTMLDivElement | null = null;
  sendBtnEl: HTMLButtonElement | null = null;
  diffPanelEl: HTMLElement | null = null;
  getStateFn: (() => HistoryWatcherState | null) | null = null;
  lastRenderSig = "";

  constructor(
    chatInjector: EventHistoryPanelManager["chat"],
    sendBgMessage?: EventHistoryPanelManager["sendBgMessage"],
    tokenBudget: EventHistoryPanelManager["budget"] = null,
    onBeforeSend: ((broken: string[]) => void) | null = null,
    onRunFileTest: ((filePath: string) => void) | null = null
  ) {
    this.chat = chatInjector;
    this.sendBgMessage = sendBgMessage;
    this.budget = tokenBudget;
    this.onBeforeSend = onBeforeSend;
    this.onRunFileTest = onRunFileTest;
  }

  /** Extrait la clé d'identification du fichier depuis un événement. */
  extractEventSubject(eventStr: string): string {
    const clean = String(eventStr || "").trim();
    const m = clean.match(/^\[[^\]]+\]\s+([^\s(]+)/);
    return m ? m[1]! : clean;
  }

  /** Déduplique les événements par fichier en gardant le plus récent. */
  getLatestByFile(watcherState: HistoryWatcherState | null | undefined): string[] {
    const rawList = Array.isArray(watcherState?.recentEvents)
      ? watcherState.recentEvents
      : [];
    const fallback = watcherState?.lastEvent
      ? [String(watcherState.lastEvent)]
      : [];
    const source = rawList.length > 0 ? rawList : fallback;
    const latestMap = new Map<string, string>();
    for (const rawEv of source) {
      const ev = String(rawEv || "").trim();
      if (!ev) continue;
      const subj = this.extractEventSubject(ev);
      if (latestMap.has(subj)) latestMap.delete(subj);
      latestMap.set(subj, ev);
    }
    return Array.from(latestMap.values()).slice(-10).reverse();
  }

  /** Indique si une ligne de statut correspond à un état KO ou > 250l. */
  isNonFunctionalStatus(eventStr: string): boolean {
    const badRe = new RegExp(
      "^\\[(?:SYNTAXE|TRUNC|ATTENTE|BLOQU[EÉ]|TAILLE|ENT[ÊE]TE CASS[ÉE])\\]",
      "i"
    );
    return badRe.test(String(eventStr || "").trim());
  }

  /** Extrait les statuts non fonctionnels parmi la liste dédupliquée. */
  extractNonFunctionalStatuses(events: string[]): string[] {
    const list = Array.isArray(events) ? events : [];
    return list
      .map((e) => String(e || "").trim())
      .filter((e) => this.isNonFunctionalStatus(e));
  }
  /** Ferme la popin de diff .prev si elle est ouverte. */
  closeDiffModal(): void {
    if (this.diffPanelEl) {
      this.diffPanelEl.remove();
      this.diffPanelEl = null;
    }
  }

  /** Ferme et détruit la fenêtre d'historique sur clic de Fermer. */
  close(): void {
    this.closeDiffModal();
    this.lastRenderSig = "";
    if (this.panelEl) {
      this.panelEl.remove();
      this.panelEl = null;
      this.headerEl = null;
      this.listEl = null;
      this.sendBtnEl = null;
    }
  }

  /** Synchronise l'état local après restauration ou réinitialisation. */
  applyStateFromResponse(
    st: HistoryWatcherState | null | undefined,
    msgType: string,
    res: HistoryActionReply | undefined
  ): void {
    if (!st || !res?.ok) return;
    st.lastEvent = res.last_event ?? null;
    st.recentEvents = Array.isArray(res.recent_events)
      ? res.recent_events
      : [];
    const hasTs = res.event_timestamps
      && typeof res.event_timestamps === "object";
    if (hasTs) st.eventTimestamps = res.event_timestamps;
    if (Array.isArray(res.prev_files)) st.prevFiles = res.prev_files;
    if (Array.isArray(res.locked_files)) st.lockedFiles = res.locked_files;
    if (Array.isArray(res.staged_files)) st.stagedFiles = res.staged_files;
    if (msgType === "RESET_FILE_EVENT" || msgType === "IGNORE_FILE_EVENT") {
      st.hasSyntaxError = st.recentEvents.some(
        (e) => /^\[(?:SYNTAXE|TRUNC)\]/i.test(String(e))
      );
      st.hasHeaderError = st.recentEvents.some(
        (e) => /^\[ENT[ÊE]TE CASS[ÉE]\]/i.test(String(e))
      );
    }
  }

  /** Déclenche la restauration .prev, le verrouillage ou le reset. */
  triggerEntryAction(msgType: string, subject: string): void {
    if (typeof this.sendBgMessage !== "function" || !subject) return;
    const isFileArg = msgType === "RESTORE_FILE_PREV"
      || msgType === "TOGGLE_FILE_LOCK";
    const payload = isFileArg
      ? { type: msgType, file: subject }
      : { type: msgType, subject };
    this.sendBgMessage(payload, (res) => {
      const st = typeof this.getStateFn === "function"
        ? this.getStateFn()
        : null;
      this.applyStateFromResponse(st, msgType, res);
      if (msgType === "RESTORE_FILE_PREV" && res?.ok) this.closeDiffModal();
      this.refresh(st);
      this.sendBgMessage?.({ type: "REFRESH_STATUS" }, () => {});
    });
  }

  /** Délègue l'ouverture de la popin de diff avant/après (.prev). */
  openPrevDiffModal(subject: string): void {
    EventHistoryDiffUiHelper.openPrevDiffModal(this, subject);
  }

  /** Construit un bouton d'action compact pour une ligne de suivi. */
  makeRowActionBtn(
    label: string,
    title: string,
    onClickFn: () => void
  ): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-event-action-btn";
    btn.textContent = label;
    if (title) btn.title = title;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      onClickFn();
    });
    return btn;
  }

  /** Construit le groupe de boutons d'action d'une ligne de suivi. */
  buildRowActionButtons(
    subj: string,
    isBad: boolean,
    hasPrev: boolean,
    isLocked: boolean
  ): HTMLDivElement {
    const btnBox = document.createElement("div");
    btnBox.className = "gmc-event-row-actions";
    if (hasPrev) {
      btnBox.appendChild(
        this.makeRowActionBtn(
          "↩️ Restaurer",
          "Restaurer la sauvegarde .prev précédente",
          () => this.triggerEntryAction("RESTORE_FILE_PREV", subj)
        )
      );
    }
    const canTest = !isBad
      && typeof this.onRunFileTest === "function"
      && /\.(?:py|js)$/i.test(subj);
    if (canTest) {
      btnBox.appendChild(
        this.makeRowActionBtn(
          "🧪 Tester ce fichier",
          "Exécuter le test ciblé sur ce fichier",
          () => this.onRunFileTest!(subj)
        )
      );
    }
    btnBox.append(
      this.makeRowActionBtn(
        "🔄 Réinitialiser",
        "Réinitialiser l'état et purger les parties en cache",
        () => this.triggerEntryAction("RESET_FILE_EVENT", subj)
      ),
      this.makeRowActionBtn(
        "🚫 Ignorer",
        "Ignorer cette entrée (faux fichier)",
        () => this.triggerEntryAction("IGNORE_FILE_EVENT", subj)
      ),
      this.makeRowActionBtn(
        isLocked ? "🔓" : "🔒",
        isLocked
          ? "Déverrouiller et appliquer .staged"
          : "Verrouiller manuellement (.staged)",
        () => this.triggerEntryAction("TOGGLE_FILE_LOCK", subj)
      )
    );
    return btnBox;
  }
  /** Construit une ligne de statut horodatée avec diff et cadenas. */
  buildEventRow(
    ev: string,
    prevSet = new Set<string>(),
    lockSet = new Set<string>(),
    stagedSet = new Set<string>(),
    timestamps: Record<string, string> = {}
  ): HTMLDivElement {
    const isBad = this.isNonFunctionalStatus(ev);
    const subj = this.extractEventSubject(ev);
    const hasPrev = prevSet.has(subj);
    const isLocked = lockSet.has(subj);
    const isStaged = stagedSet.has(subj);
    const hasTs = timestamps
      && typeof timestamps[subj] === "string"
      && timestamps[subj];
    const tsPrefix = hasTs ? `${timestamps[subj]} ` : "";
    const row = document.createElement("div");
    row.className = "gmc-git-item-row gmc-event-row";
    row.style.borderLeft = isBad
      ? "3px solid #ef4444"
      : isLocked
        ? "3px solid #f59e0b"
        : "3px solid #22c55e";
    row.style.color = isBad ? "#fca5a5" : "#e2e8f0";
    const lbl = document.createElement("span");
    lbl.className = "gmc-git-item-path";
    const tags = [
      isLocked ? "[🔒]" : "",
      isStaged ? "[⏸️ .staged]" : "",
      hasPrev ? "[🔍 .prev]" : "",
    ].filter(Boolean).join(" ");
    const icon = isBad ? "⚠️ " : isLocked ? "🔒 " : "✅ ";
    lbl.textContent = icon + tsPrefix + ev + (tags ? " " + tags : "");
    if (hasPrev) {
      lbl.style.cursor = "pointer";
      lbl.title = "Cliquer pour afficher le diff avant/après (.prev)";
      lbl.addEventListener("click", (e) => {
        e.stopPropagation();
        this.openPrevDiffModal(subj);
      });
    }
    row.append(lbl, this.buildRowActionButtons(subj, isBad, hasPrev, isLocked));
    return row;
  }

  /** Rend les lignes et met à jour l'en-tête et le bouton d'envoi. */
  private _renderListContents(
    proj: string,
    items: string[],
    broken: string[],
    sets: { prev: Set<string>; lock: Set<string>; staged: Set<string> },
    timestamps: Record<string, string>
  ): void {
    if (!this.listEl) return;
    if (this.headerEl) {
      const badge = PanelDragHelper.formatProjectBadge(proj);
      this.headerEl.textContent = `📋 Suivi d'assemblage${badge} (max 10)`;
    }
    while (this.listEl.firstChild) {
      this.listEl.removeChild(this.listEl.firstChild);
    }
    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "gmc-git-item-row";
      empty.textContent = "Aucun fichier copié récemment.";
      this.listEl.appendChild(empty);
    } else {
      for (const ev of items) {
        this.listEl.appendChild(
          this.buildEventRow(ev, sets.prev, sets.lock, sets.staged, timestamps)
        );
      }
    }
    if (this.sendBtnEl) {
      this.sendBtnEl.disabled = broken.length === 0;
      this.sendBtnEl.textContent = broken.length > 0
        ? `📤 Transmettre à l'IA (${broken.length})`
        : "📤 Aucun statut KO";
    }
  }

  /** Met à jour dynamiquement le contenu sans détruire le DOM inutilement. */
  refresh(watcherState: HistoryWatcherState | null | undefined): void {
    if (!this.panelEl || !this.listEl) return;
    const proj = String(watcherState?.activeProject || "").trim();
    const items = this.getLatestByFile(watcherState);
    const prevArr = Array.isArray(watcherState?.prevFiles)
      ? watcherState.prevFiles
      : [];
    const lockArr = Array.isArray(watcherState?.lockedFiles)
      ? watcherState.lockedFiles
      : [];
    const stagedArr = Array.isArray(watcherState?.stagedFiles)
      ? watcherState.stagedFiles
      : [];
    const timestamps = watcherState?.eventTimestamps
      && typeof watcherState.eventTimestamps === "object"
      ? watcherState.eventTimestamps
      : {};
    const sig = JSON.stringify([
      proj, items, prevArr, lockArr, stagedArr, timestamps,
    ]);
    if (this.lastRenderSig === sig && this.listEl.children.length > 0) return;
    this.lastRenderSig = sig;
    const sets = {
      prev: new Set(prevArr),
      lock: new Set(lockArr),
      staged: new Set(stagedArr),
    };
    this._renderListContents(
      proj,
      items,
      this.extractNonFunctionalStatuses(items),
      sets,
      timestamps
    );
  }

  /** Transmet à l'IA les fichiers non fonctionnels sans fermer la popin. */
  sendNonFunctionalToAi(watcherState: HistoryWatcherState | null | undefined): void {
    const broken = this.extractNonFunctionalStatuses(
      this.getLatestByFile(watcherState)
    );
    if (broken.length === 0) return;
    if (typeof this.onBeforeSend === "function") this.onBeforeSend(broken);
    /** Construit et insère le prompt récapitulatif des fichiers KO. */
    const dispatchPrompt = (syntaxErr: SyntaxErrorDetail | null | undefined) => {
      const prompt = EventHistoryDiffUiHelper.buildBrokenFilesPrompt(
        broken,
        syntaxErr,
        (e) => this.extractEventSubject(e)
      );
      this.budget?.recordPayload?.(prompt);
      this.chat?.insertPrompt?.(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
    };
    if (watcherState?.hasSyntaxError && typeof this.sendBgMessage === "function") {
      this.sendBgMessage({ type: "GET_SYNTAX_ERROR" }, (res) => {
        dispatchPrompt(res?.ok ? res.syntax_error : null);
      });
    } else {
      dispatchPrompt(null);
    }
  }

  /** Ouvre ou ferme la fenêtre déplaçable des derniers statuts. */
  toggle(getWatcherState: (() => HistoryWatcherState | null) | null): void {
    if (this.panelEl) {
      this.close();
      return;
    }
    this.lastRenderSig = "";
    this.getStateFn = typeof getWatcherState === "function"
      ? getWatcherState
      : null;
    const panel = document.createElement("div");
    panel.className = "gmc-git-panel gmc-event-history-panel";
    const header = document.createElement("div");
    header.className = "gmc-git-panel-header";
    const list = document.createElement("div");
    list.className = "gmc-git-panel-list";
    const actions = document.createElement("div");
    actions.className = "gmc-git-panel-actions";
    const sendBtn = this.makeRowActionBtn(
      "",
      "Transmettre les fichiers KO ou > 250 lignes à l'IA",
      () => this.sendNonFunctionalToAi(
        this.getStateFn ? this.getStateFn() : null
      )
    );
    sendBtn.className = "gmc-git-btn-verify";
    const closeBtn = this.makeRowActionBtn("Fermer", "", () => this.close());
    closeBtn.className = "gmc-git-btn-close";
    actions.append(sendBtn, closeBtn);
    panel.append(header, list, actions);
    document.body.appendChild(panel);
    PanelDragHelper.attach(panel, header, "event_history_panel");
    this.panelEl = panel;
    this.headerEl = header;
    this.listEl = list;
    this.sendBtnEl = sendBtn;
    this.refresh(this.getStateFn ? this.getStateFn() : null);
  }
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Popin mobile affichant le dernier statut de chacun des 10 derniers fichiers,
 * le diff unifié avant/après (.prev) coloré, la restauration et l'envoi des KO à l'IA.
 */
class EventHistoryPanelManager {
  /** Initialise les dépendances d'injection, de budget et d'envoi au service worker. */
  constructor(chatInjector, sendBgMessage, tokenBudget = null, onBeforeSend = null) {
    this.chat = chatInjector;
    this.sendBgMessage = sendBgMessage;
    this.budget = tokenBudget;
    this.onBeforeSend = onBeforeSend;
    this.panelEl = null;
    this.headerEl = null;
    this.listEl = null;
    this.sendBtnEl = null;
    this.diffPanelEl = null;
    this.getStateFn = null;
  }

  /** Extrait la clé d'identification du fichier depuis un libellé d'événement. */
  extractEventSubject(eventStr) {
    const clean = String(eventStr || "").trim();
    const m = clean.match(/^\[[^\]]+\]\s+([^\s(]+)/);
    return m ? m.at(1) : clean;
  }

  /** Déduplique les événements par fichier en conservant uniquement le plus récent. */
  getLatestByFile(watcherState) {
    const rawList = Array.isArray(watcherState?.recentEvents) ? watcherState.recentEvents : [];
    const fallback = watcherState?.lastEvent ? [String(watcherState.lastEvent)] : [];
    const source = rawList.length > 0 ? rawList : fallback;
    const latestMap = new Map();
    for (const rawEv of source) {
      const ev = String(rawEv || "").trim();
      if (!ev) continue;
      const subj = this.extractEventSubject(ev);
      if (latestMap.has(subj)) latestMap.delete(subj);
      latestMap.set(subj, ev);
    }
    return Array.from(latestMap.values()).slice(-10).reverse();
  }

  /** Indique si une ligne de statut correspond à un état non fonctionnel ou > 250 lignes. */
  isNonFunctionalStatus(eventStr) {
    return /^\[(?:SYNTAXE|ATTENTE|BLOQU[EÉ]|TAILLE|ENT[ÊE]TE CASS[ÉE])\]/i.test(String(eventStr || "").trim());
  }

  /** Extrait les statuts non fonctionnels parmi la liste dédupliquée. */
  extractNonFunctionalStatuses(events) {
    return (Array.isArray(events) ? events : []).map((e) => String(e || "").trim()).filter((e) => this.isNonFunctionalStatus(e));
  }

  /** Ferme la popin de diff .prev si elle est ouverte. */
  closeDiffModal() {
    if (this.diffPanelEl) { this.diffPanelEl.remove(); this.diffPanelEl = null; }
  }

  /** Ferme et détruit la fenêtre d'historique sur clic du bouton Fermer. */
  close() {
    this.closeDiffModal();
    if (this.panelEl) { this.panelEl.remove(); this.panelEl = null; this.headerEl = null; this.listEl = null; this.sendBtnEl = null; }
  }
  /** Déclenche la restauration .prev, la réinitialisation ou l'ignorance d'une entrée. */
  triggerEntryAction(msgType, subject) {
    if (typeof this.sendBgMessage !== "function" || !subject) return;
    const payload = msgType === "RESTORE_FILE_PREV" ? { type: msgType, file: subject } : { type: msgType, subject };
    this.sendBgMessage(payload, (res) => {
      const st = typeof this.getStateFn === "function" ? this.getStateFn() : null;
      if (st && res?.ok) {
        st.lastEvent = res.last_event ?? null;
        st.recentEvents = Array.isArray(res.recent_events) ? res.recent_events : [];
        if (Array.isArray(res.prev_files)) st.prevFiles = res.prev_files;
        if (msgType === "RESET_FILE_EVENT" || msgType === "IGNORE_FILE_EVENT") {
          st.hasSyntaxError = st.recentEvents.some((e) => /^\[SYNTAXE\]/i.test(String(e)));
          st.hasHeaderError = st.recentEvents.some((e) => /^\[ENT[ÊE]TE CASS[ÉE]\]/i.test(String(e)));
        }
      }
      if (msgType === "RESTORE_FILE_PREV" && res?.ok) this.closeDiffModal();
      this.refresh(st);
      this.sendBgMessage({ type: "REFRESH_STATUS" }, () => {});
    });
  }

  /** Construit le conteneur coloré (rouge/vert/contexte) d'un diff unifié. */
  buildColoredDiffView(diffText) {
    const box = document.createElement("div");
    box.className = "gmc-test-output-pre gmc-diff-viewer-box";
    for (const rawLine of String(diffText || "").split("\n")) {
      const ln = document.createElement("div");
      ln.className = "gmc-diff-line";
      if (rawLine.startsWith("+++") || rawLine.startsWith("---")) ln.classList.add("gmc-diff-meta");
      else if (rawLine.startsWith("@@")) ln.classList.add("gmc-diff-hunk");
      else if (rawLine.startsWith("+")) ln.classList.add("gmc-diff-add");
      else if (rawLine.startsWith("-")) ln.classList.add("gmc-diff-del");
      ln.textContent = rawLine || " ";
      box.appendChild(ln);
    }
    return box;
  }

  /** Ouvre la popin de diff unifié avant/après (.prev) avec bouton Restaurer. */
  openPrevDiffModal(subject) {
    if (typeof this.sendBgMessage !== "function" || !subject) return;
    this.sendBgMessage({ type: "GET_FILE_PREV_DIFF", file: subject }, (res) => {
      if (!res?.ok) return;
      this.closeDiffModal();
      const modal = document.createElement("div");
      modal.className = "gmc-git-panel gmc-test-output-panel gmc-diff-modal-panel";
      const header = document.createElement("div");
      header.className = "gmc-git-panel-header";
      header.textContent = `🔍 Diff avant/après (.prev) — ${subject}`;
      const diffBox = this.buildColoredDiffView(res.diff || "");
      const actions = document.createElement("div");
      actions.className = "gmc-git-panel-actions";
      const restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "gmc-git-btn-validate";
      restoreBtn.textContent = "↩️ Restaurer l'ancienne version";
      restoreBtn.addEventListener("click", (e) => { e.stopPropagation(); this.triggerEntryAction("RESTORE_FILE_PREV", subject); });
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "gmc-git-btn-close";
      closeBtn.textContent = "Fermer";
      closeBtn.addEventListener("click", (e) => { e.stopPropagation(); this.closeDiffModal(); });
      actions.append(restoreBtn, closeBtn);
      modal.append(header, diffBox, actions);
      document.body.appendChild(modal);
      window.GmcPanelDragHelper?.attach?.(modal, header, "prev_diff_modal");
      this.diffPanelEl = modal;
    });
  }
  /** Construit un bouton d'action compact pour une ligne de suivi. */
  makeRowActionBtn(label, title, onClickFn) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gmc-event-action-btn";
    btn.textContent = label;
    btn.title = title;
    btn.addEventListener("click", (e) => { e.stopPropagation(); onClickFn(); });
    return btn;
  }

  /** Construit une ligne de statut avec diff .prev cliquable et boutons d'action. */
  buildEventRow(ev, prevSet = new Set()) {
    const isBad = this.isNonFunctionalStatus(ev);
    const subj = this.extractEventSubject(ev);
    const hasPrev = prevSet.has(subj);
    const row = document.createElement("div");
    row.className = "gmc-git-item-row gmc-event-row";
    row.style.borderLeft = isBad ? "3px solid #ef4444" : "3px solid #22c55e";
    row.style.color = isBad ? "#fca5a5" : "#e2e8f0";
    const lbl = document.createElement("span");
    lbl.className = "gmc-git-item-path";
    lbl.textContent = (isBad ? "⚠️ " : "✅ ") + ev + (hasPrev ? " [🔍 .prev]" : "");
    if (hasPrev) {
      lbl.style.cursor = "pointer";
      lbl.title = "Cliquer pour afficher le diff avant/après (.prev)";
      lbl.addEventListener("click", (e) => { e.stopPropagation(); this.openPrevDiffModal(subj); });
    }
    const btnBox = document.createElement("div");
    btnBox.className = "gmc-event-row-actions";
    if (hasPrev) {
      btnBox.appendChild(this.makeRowActionBtn("↩️ Restaurer", "Restaurer la sauvegarde .prev précédente", () => this.triggerEntryAction("RESTORE_FILE_PREV", subj)));
    }
    btnBox.append(
      this.makeRowActionBtn("🔄 Réinitialiser", "Réinitialiser l'état et purger les parties en cache", () => this.triggerEntryAction("RESET_FILE_EVENT", subj)),
      this.makeRowActionBtn("🚫 Ignorer", "Ignorer cette entrée (faux fichier)", () => this.triggerEntryAction("IGNORE_FILE_EVENT", subj))
    );
    row.append(lbl, btnBox);
    return row;
  }

  /** Met à jour dynamiquement le contenu et le projet de la fenêtre ouverte. */
  refresh(watcherState) {
    if (!this.panelEl || !this.listEl) return;
    if (this.headerEl) {
      const proj = String(watcherState?.activeProject || "").trim();
      const badge = window.GmcPanelDragHelper?.formatProjectBadge ? window.GmcPanelDragHelper.formatProjectBadge(proj) : ` [${proj || "."}]`;
      this.headerEl.textContent = `📋 Suivi d'assemblage${badge} (max 10)`;
    }
    const items = this.getLatestByFile(watcherState);
    const broken = this.extractNonFunctionalStatuses(items);
    const prevSet = new Set(Array.isArray(watcherState?.prevFiles) ? watcherState.prevFiles : []);
    while (this.listEl.firstChild) this.listEl.removeChild(this.listEl.firstChild);
    if (items.length === 0) {
      const empty = document.createElement("div"); empty.className = "gmc-git-item-row"; empty.textContent = "Aucun fichier copié récemment.";
      this.listEl.appendChild(empty);
    } else {
      for (const ev of items) this.listEl.appendChild(this.buildEventRow(ev, prevSet));
    }
    if (this.sendBtnEl) {
      this.sendBtnEl.disabled = broken.length === 0;
      this.sendBtnEl.textContent = broken.length > 0 ? `📤 Transmettre à l'IA (${broken.length})` : "📤 Aucun statut KO";
    }
  }

  /** Transmet à l'IA les fichiers non fonctionnels sans fermer automatiquement la popin. */
  sendNonFunctionalToAi(watcherState) {
    const broken = this.extractNonFunctionalStatuses(this.getLatestByFile(watcherState));
    if (broken.length === 0) return;
    if (typeof this.onBeforeSend === "function") this.onBeforeSend(broken);
    const ticks = String.fromCharCode(96).repeat(3);
    const dispatchPrompt = (syntaxErr) => {
      const lines = ["Statuts non fonctionnels ou fichiers trop volumineux détectés :", ticks + "text", broken.join("\n"), ticks];
      if (syntaxErr?.file) lines.push(`Détail de l'erreur de syntaxe dans \x60${syntaxErr.file}\x60 (${syntaxErr.message || ""}) :`, ticks + "text", String(syntaxErr.snippet || ""), ticks);
      lines.push("Peux-tu corriger, compléter ou découper les fichiers concernés (max 250 lignes/fichier) ?");
      const prompt = lines.join("\n");
      this.budget?.recordPayload?.(prompt);
      this.chat?.insertPrompt?.(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
    };
    if (watcherState?.hasSyntaxError && typeof this.sendBgMessage === "function") {
      this.sendBgMessage({ type: "GET_SYNTAX_ERROR" }, (res) => dispatchPrompt(res?.ok ? res.syntax_error : null));
    } else dispatchPrompt(null);
  }

  /** Ouvre ou ferme la fenêtre déplaçable des derniers statuts par fichier. */
  toggle(getWatcherState) {
    if (this.panelEl) { this.close(); return; }
    this.getStateFn = typeof getWatcherState === "function" ? getWatcherState : null;
    const panel = document.createElement("div"); panel.className = "gmc-git-panel gmc-event-history-panel";
    const header = document.createElement("div"); header.className = "gmc-git-panel-header";
    const list = document.createElement("div"); list.className = "gmc-git-panel-list";
    const actions = document.createElement("div"); actions.className = "gmc-git-panel-actions";
    const sendBtn = document.createElement("button"); sendBtn.type = "button"; sendBtn.className = "gmc-git-btn-verify";
    sendBtn.title = "Transmettre les fichiers KO ou > 250 lignes à l'IA";
    sendBtn.addEventListener("click", (e) => { e.stopPropagation(); this.sendNonFunctionalToAi(this.getStateFn ? this.getStateFn() : null); });
    const closeBtn = document.createElement("button"); closeBtn.type = "button"; closeBtn.className = "gmc-git-btn-close"; closeBtn.textContent = "Fermer";
    closeBtn.addEventListener("click", (e) => { e.stopPropagation(); this.close(); });
    actions.append(sendBtn, closeBtn); panel.append(header, list, actions); document.body.appendChild(panel);
    window.GmcPanelDragHelper?.attach?.(panel, header, "event_history_panel");
    this.panelEl = panel; this.headerEl = header; this.listEl = list; this.sendBtnEl = sendBtn;
    this.refresh(this.getStateFn ? this.getStateFn() : null);
  }
}
window.GmcEventHistoryPanelManager = EventHistoryPanelManager;

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Construction, mise à jour d'état, seuils de budget et nettoyage DOM de la barre flottante.
 */
class FloatingBarUiHelper {
  /** Crée un bouton standardisé dans une rangée de la barre flottante. */
  static makeBarButton(floatingBar, parent, cls, text, title = "", hidden = false, ariaLabel = "") {
    const firstCls = cls.split(" ").at(0);
    let el = floatingBar.querySelector("." + firstCls) || parent.querySelector("." + firstCls);
    if (!el) {
      el = document.createElement("button");
      el.type = "button";
      el.className = cls;
      el.textContent = text;
      if (hidden) el.style.display = "none";
    }
    if (title) el.title = title;
    el.setAttribute?.("aria-label", ariaLabel || title || text);
    if (el.parentElement !== parent) parent.appendChild(el);
    return el;
  }

  /** Retourne les seuils (vert, orange, rouge, max) adaptés au modèle actif. */
  static getBudgetThresholds() {
    const host = String(window.location?.hostname || "").toLowerCase();
    const isDs = host === "deepseek.com" || host.endsWith(".deepseek.com");
    return isDs
      ? { warn: 55000, danger: 95000, maxLabel: "128k" }
      : { warn: 350000, danger: 650000, maxLabel: "1M" };
  }

  /** Calcule l'état visuel ('green' | 'orange' | 'red') et le libellé du budget tokens. */
  static computeBudgetVisualState(totalTokens) {
    const total = Number(totalTokens || 0);
    const { warn, danger, maxLabel } = FloatingBarUiHelper.getBudgetThresholds();
    const decimals = total >= 100000 ? 0 : 1;
    const kVal = total >= 1000 ? `${(total / 1000).toFixed(decimals)}k` : `${total}`;
    const tone = total > danger ? "red" : (total >= warn ? "orange" : "green");
    const level = tone === "red" ? "fail" : (tone === "orange" ? "running" : "pass");
    const statusTxt = tone === "red"
      ? "Contexte saturé : ouvrir un nouveau chat"
      : (tone === "orange" ? "Contexte chargé : privilégier skeleton / code" : "Contexte confortable");
    return {
      total, kVal, maxLabel, tone, level,
      compactLabel: `📊 ${kVal} / ${maxLabel} tok`,
      badgeLabel: `📊 ${kVal} tok`,
      badgeTitle: `Budget estimé : ~${kVal} / ${maxLabel} tokens — ${statusTxt}`
    };
  }

  /** Formate un libellé d'état synthétique sans exposer de nom de fichier. */
  static formatCleanEventPill(watcherState) {
    const evStr = String(watcherState?.lastEvent || "").trim();
    const isNonFunc = Boolean(watcherState?.hasSyntaxError || /^\[(?:SYNTAXE|ATTENTE|BLOQU[EÉ]|TAILLE)\]/i.test(evStr));
    if (watcherState?.hasSyntaxError || /^\[SYNTAXE\]/i.test(evStr)) return { text: "⚠️ [SYNTAXE]", isNonFunc: true };
    if (/^\[BLOQU[EÉ]\]/i.test(evStr)) return { text: "⛔ [BLOQUÉ]", isNonFunc: true };
    if (/^\[TAILLE\]/i.test(evStr)) return { text: "⚠️ [TAILLE >250l]", isNonFunc: true };
    if (/^\[ATTENTE\]/i.test(evStr)) return { text: "⏳ [EN ATTENTE]", isNonFunc: true };
    if (/^\[COMPLET\]/i.test(evStr)) return { text: "✅ [COMPLET]", isNonFunc: false };
    return { text: "✅ [OK]", isNonFunc };
  }
  /** Initialise la barre flottante, ses 4 rangées, le sélecteur projet et tous ses boutons. */
  static buildBarElements() {
    let floatingBar = document.querySelector(".gmc-floating-bar");
    if (!floatingBar) {
      floatingBar = document.createElement("div");
      floatingBar.className = "gmc-floating-bar";
      document.body.appendChild(floatingBar);
    }
    floatingBar.setAttribute?.("role", "region");
    floatingBar.setAttribute?.("aria-label", "Barre d'outils Watch Clipboard");
    const ensureRow = (cls) => {
      let row = floatingBar.querySelector("." + cls);
      if (!row) { row = document.createElement("div"); row.className = "gmc-floating-row " + cls; floatingBar.appendChild(row); }
      return row;
    };
    const serviceRow = ensureRow("gmc-floating-row-status");
    const projectRow = ensureRow("gmc-floating-row-actions");
    const testsRow = ensureRow("gmc-floating-row-tests");
    const domRow = ensureRow("gmc-floating-row-dom");
    let projectSelect = floatingBar.querySelector(".gmc-project-select") || serviceRow.querySelector(".gmc-project-select");
    if (!projectSelect) { projectSelect = document.createElement("select"); projectSelect.className = "gmc-project-select"; projectSelect.style.display = "none"; }
    projectSelect.title = "Sélectionner le projet actif";
    projectSelect.setAttribute?.("aria-label", "Sélectionner le projet actif");
    const mk = (parent, cls, text, title, hidden, aria) => FloatingBarUiHelper.makeBarButton(floatingBar, parent, cls, text, title, hidden, aria);
    const els = {
      statusPill: mk(serviceRow, "gmc-global-status-pill offline", "🔴 Watcher OFF", "Démarrer ou inspecter Watch Clipboard", false, "Statut Watch Clipboard"),
      projectSelect,
      budgetPill: mk(serviceRow, "gmc-budget-pill", "📊 0 tok", "Budget de contexte actif", true, "Budget estimé de tokens"),
      autoSyntaxBtn: mk(serviceRow, "gmc-auto-syntax-btn", "⚡ Fix ON", "Corriger automatiquement les erreurs de syntaxe", true, "Correction automatique de syntaxe"),
      autoTestBtn: mk(serviceRow, "gmc-auto-test-btn", "🔄 Cycle OFF", "Enchaîner automatiquement copie, Continue et tests", true, "Cycle automatique complet"),
      newChatBtn: mk(projectRow, "gmc-new-chat-btn", "🆕 Nouveau chat", "Ouvrir une nouvelle conversation AI vierge", true, "Ouvrir un nouveau chat"),
      todoBtn: mk(projectRow, "gmc-todo-btn", "📝 TODO", "Afficher le fichier TODO.md du projet actif", true, "Afficher TODO.md"),
      exportBtn: mk(projectRow, "gmc-export-btn", "📦 Exporter le projet", "Exporter le projet vers le chat", true, "Exporter le projet"),
      buildBtn: mk(projectRow, "gmc-build-btn", "🔨 Générer le package", "Générer le package (tools/build_package.py)", true, "Générer le package"),
      buildLogBtn: mk(projectRow, "gmc-build-log-btn", "📄 Sortie build", "Afficher le journal de build", true, "Afficher le journal de build"),
      gitBtn: mk(projectRow, "gmc-git-btn", "🔀 Modifications Git", "Inspecter les fichiers modifiés (Git status)", true, "Inspecter Git status"),
      commitMsgBtn: mk(projectRow, "gmc-commit-msg-btn", "💬 Message de commit", "Demander le message de commit à l'IA", true, "Demander le message de commit"),
      testsBtn: mk(testsRow, "gmc-tests-btn", "🧪 Lancer les tests", "Lancer la suite de tests unitaires", true, "Lancer les tests unitaires"),
      rerunFailedBtn: mk(testsRow, "gmc-rerun-failed-btn", "🎯 Relancer les tests KO (0)", "Relancer uniquement les tests KO", true, "Relancer les tests en échec"),
      testLogBtn: mk(testsRow, "gmc-test-log-btn", "📋 Sortie tests", "Afficher le rapport complet des tests", true, "Afficher le rapport des tests"),
      coverageBtn: mk(testsRow, "gmc-coverage-btn", "📊 Couverture de tests", "Insérer le rapport de couverture", true, "Afficher la couverture"),
      eventPill: mk(domRow, "gmc-global-event-pill", "", "Afficher le suivi d'assemblage des fichiers", true, "Statut d'assemblage"),
      purgeBtn: mk(domRow, "gmc-purge-all-btn", "🧹 Purger DOM", "Purger tous les blocs de code du DOM", true, "Purger tous les blocs de code du DOM")
    };
    els.eventPill.setAttribute?.("aria-live", "polite");
    if (els.projectSelect.parentElement !== serviceRow) serviceRow.insertBefore(els.projectSelect, els.budgetPill);
    return { floatingBar, serviceRow, projectRow, testsRow, domRow, els };
  }

  /** Attache les boutons rapides près du compositeur (Continue, jamais Suite seul -> erreurs serveur IA). */
  static attachQuickButtons(composerUi, els) {
    const mkQuick = (cls, text, title = "", hidden = false) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = ("gmc-composer-btn " + cls).trim();
      b.textContent = text;
      if (title) b.title = title;
      if (hidden) b.style.display = "none";
      composerUi.groupEl.appendChild(b);
      return b;
    };
    els.guidedBtn = mkQuick("gmc-composer-primary", "", "", true);
    els.nextChunkBtn = mkQuick("gmc-composer-primary", "", "Envoyer le lot suivant", true);
    els.yesBtn = mkQuick("", "Oui", "Envoyer « Oui »");
    els.nextBtn = mkQuick("", "Continue", "Envoyer « Continue »");
    els.excuseBtn = mkQuick("gmc-composer-muted", "🎲 Excuse", "Insérer une excuse");
  }
  /** Met à jour les options du sélecteur déroulant de projets. */
  static renderProjectOptions(selectEl, projects, activeProj) {
    const cleanActive = String(activeProj || "").trim();
    const list = Array.isArray(projects) ? projects : [];
    const sig = cleanActive + "|" + list.join(",");
    if (!selectEl.dataset) selectEl.dataset = {};
    if (selectEl.dataset.sig === sig) { selectEl.value = cleanActive; return; }
    selectEl.dataset.sig = sig;
    while (selectEl.firstChild) selectEl.removeChild(selectEl.firstChild);
    const rootOpt = document.createElement("option");
    rootOpt.value = "";
    rootOpt.textContent = "📁 . (Racine)";
    selectEl.appendChild(rootOpt);
    const allNames = cleanActive && !list.includes(cleanActive) ? [cleanActive, ...list] : list;
    for (const pName of allNames) {
      const opt = document.createElement("option");
      opt.value = pName;
      opt.textContent = "📂 " + pName;
      selectEl.appendChild(opt);
    }
    selectEl.value = cleanActive;
  }

  /** Synchronise la visibilité des boutons, badges et rangées de la barre flottante. */
  static syncBarVisibility(ctx) {
    const { floatingBar, projectRow, testsRow, domRow, els, watcherState, isStartingWatcher, tokenBudget, setBtnState, blockManager, canRequestCommitMsg, todoPanel, testActions, eventsCtrl, eventHistoryPanel } = ctx;
    const running = Boolean(watcherState?.running);
    floatingBar.classList.toggle("gmc-offline-bar", !running);
    els.statusPill.className = "gmc-global-status-pill " + (running ? "online" : "offline");
    const folder = watcherState.targetDir ? watcherState.targetDir.split(/[\\/]/).filter(Boolean).pop() : "";
    if (running) {
      els.statusPill.textContent = "🟢 Watcher actif";
      els.statusPill.title = folder ? `Watch Clipboard actif sur ${folder}` : "Watch Clipboard actif";
      els.statusPill.setAttribute?.("aria-label", "Watch Clipboard actif" + (folder ? " sur " + folder : ""));
    } else if (!isStartingWatcher) {
      els.statusPill.textContent = "🔴 Watcher OFF";
      els.statusPill.setAttribute?.("aria-label", "Watch Clipboard hors ligne (cliquer pour démarrer)");
    }
    if (els.projectSelect?.style) els.projectSelect.style.display = running ? "inline-block" : "none";
    if (els.budgetPill) {
      els.budgetPill.style.display = running ? "inline-flex" : "none";
      if (running && tokenBudget) { const b = tokenBudget.formatBadgeState(); setBtnState(els.budgetPill, b.level, b.label); els.budgetPill.title = b.title + "\n(Cliquer pour remettre à zéro)"; }
    }
    const unpurgedCount = running ? blockManager.getUnpurgedCount() : 0;
    els.purgeBtn.style.display = running && unpurgedCount > 0 ? "inline-flex" : "none";
    els.autoSyntaxBtn.style.display = running ? "inline-flex" : "none";
    els.autoTestBtn.style.display = running ? "inline-flex" : "none";
    els.commitMsgBtn.style.display = running && watcherState.hasGit && canRequestCommitMsg ? "inline-flex" : "none";
    els.gitBtn.style.display = running && watcherState.hasGit ? "inline-flex" : "none";
    els.buildBtn.style.display = running && watcherState.hasBuildPackage ? "inline-flex" : "none";
    els.newChatBtn.style.display = running ? "inline-flex" : "none";
    els.todoBtn.style.display = running && watcherState.hasTodo ? "inline-flex" : "none";
    if (!running || !watcherState.hasTodo) todoPanel?.close();
    els.exportBtn.style.display = running && watcherState.hasExporter ? "inline-flex" : "none";
    els.testsBtn.style.display = running && watcherState.hasRunTestsClip ? "inline-flex" : "none";
    els.testsBtn.disabled = Boolean(testActions.panel.isRunning);
    els.testLogBtn.style.display = running && watcherState.hasRunTestsClip && (testActions.panel.fullReport || testActions.panel.isRunning) ? "inline-flex" : "none";
    els.buildLogBtn.style.display = running && watcherState.hasBuildPackage && (eventsCtrl?.buildPanel?.fullReport || eventsCtrl?.buildPanel?.isRunning) ? "inline-flex" : "none";
    testActions.renderCoverageIndicator();
    els.eventPill.style.display = running && watcherState.lastEvent ? "inline-flex" : "none";
    if (running && watcherState.lastEvent) {
      const pillInfo = FloatingBarUiHelper.formatCleanEventPill(watcherState);
      els.eventPill.classList.toggle("state-fail", pillInfo.isNonFunc);
      els.eventPill.textContent = pillInfo.text;
      els.eventPill.title = "Cliquer pour afficher les 10 derniers statuts de fichiers";
      eventHistoryPanel?.refresh(watcherState);
    } else eventHistoryPanel?.close();
    const toggleRow = (row, list) => { if (row) row.style.display = list.some((b) => b && b.style.display !== "none") ? "flex" : "none"; };
    toggleRow(projectRow, [els.newChatBtn, els.todoBtn, els.exportBtn, els.buildBtn, els.buildLogBtn, els.gitBtn, els.commitMsgBtn]);
    toggleRow(testsRow, [els.testsBtn, els.rerunFailedBtn, els.testLogBtn, els.coverageBtn]);
    toggleRow(domRow, [els.eventPill, els.purgeBtn]);
  }

  /** Attache les écouteurs Chrome/DOM de cycle de vie et la boucle de scrutin. */
  static bindPageLifecycle(opts) {
    const { isAlive, eventsCtrl, chatInjector, getWatcherState, refreshState, scanAll, floatingBar, stopOrphanedInstance, tokenBudget, updateIndicators, composerUi, chunkSender } = opts;
    if (isAlive()) {
      try {
        chrome.storage?.onChanged?.addListener((changes, area) => {
          if (isAlive() && area === "local" && changes.watchClipboardState?.newValue) eventsCtrl.handleStateUpdate(changes.watchClipboardState.newValue);
        });
        chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
          if (!isAlive()) return;
          if (msg?.type === "WATCHER_STATE_CHANGED" && msg.state) eventsCtrl.handleStateUpdate(msg.state);
          if (msg?.type === "INSERT_TEST_RESULT" && msg.output) sendResponse({ inserted: chatInjector.insertTestResults(msg.output, false) });
        });
      } catch (_err) {}
    }
    document.addEventListener("visibilitychange", () => { if (isAlive() && !document.hidden) { refreshState(); if (getWatcherState()?.running) scanAll(true); } });
    window.addEventListener("focus", () => { if (isAlive()) { refreshState(); if (getWatcherState()?.running) scanAll(true); } });
    let lastKey = tokenBudget ? tokenBudget.getConversationKey() : "";
    const timer = setInterval(() => {
      if (!isAlive()) { floatingBar.removeAttribute("data-gmc-live"); stopOrphanedInstance(); return; }
      const curKey = tokenBudget ? tokenBudget.getConversationKey() : "";
      if (curKey !== lastKey) { lastKey = curKey; tokenBudget?.syncFromStorage(() => updateIndicators()); scanAll(true); chunkSender?.checkPendingFreshExport(); }
      if (getWatcherState()?.running) { composerUi.mount(); chunkSender?.checkAutoNextChunk(); }
      refreshState();
    }, 2000);
    window.__gmcStatusTimer = timer;
    return timer;
  }

  /** Délègue le filtrage des mutations DOM internes à PanelDragHelper. */
  static isExternalMutation(records) {
    return window.GmcPanelDragHelper?.isExternalMutation ? window.GmcPanelDragHelper.isExternalMutation(records) : true;
  }

  /** Délègue le nettoyage intégral du DOM injecté à PanelDragHelper. */
  static cleanupExtensionDom(blockManager) {
    if (window.GmcPanelDragHelper?.cleanupExtensionDom) window.GmcPanelDragHelper.cleanupExtensionDom(blockManager);
    else window.__gmcInitialized = false;
  }
}
window.GmcFloatingBarUiHelper = FloatingBarUiHelper;

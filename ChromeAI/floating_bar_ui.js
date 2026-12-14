// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Construction, mise à jour d'état et nettoyage DOM de la barre flottante.
 */
class FloatingBarUiHelper {
  /** Crée un bouton standardisé dans une rangée de la barre flottante. */
  static makeBarButton(
    floatingBar,
    parent,
    cls,
    text,
    title = "",
    hidden = false,
    ariaLabel = ""
  ) {
    const firstCls = cls.split(" ").at(0);
    let el = floatingBar.querySelector("." + firstCls)
      || parent.querySelector("." + firstCls);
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

  /** Formate un libellé d'état synthétique sans exposer de fichier. */
  static formatCleanEventPill(watcherState) {
    const evStr = String(watcherState?.lastEvent || "")
      .trim()
      .replace(/^\d{2}:\d{2}:\d{2}\s+/, "");
    const nonFuncRe = new RegExp(
      "^\\[(?:SYNTAXE|TRUNC|ATTENTE|BLOQU[EÉ]|TAILLE|ENT[ÊE]TE CASS[ÉE])\\]",
      "i"
    );
    const isNonFunc = Boolean(
      watcherState?.hasSyntaxError
      || watcherState?.hasHeaderError
      || nonFuncRe.test(evStr)
    );
    if (watcherState?.hasHeaderError || /^\[ENT[ÊE]TE CASS[ÉE]\]/i.test(evStr)) {
      return { text: "⚠️ [ENTÊTE CASSÉ]", isNonFunc: true };
    }
    if (/^\[TRUNC\]/i.test(evStr)) {
      return { text: "⚠️ [TRUNC]", isNonFunc: true };
    }
    if (watcherState?.hasSyntaxError || /^\[SYNTAXE\]/i.test(evStr)) {
      return { text: "⚠️ [SYNTAXE]", isNonFunc: true };
    }
    if (/^\[BLOQU[EÉ]\]/i.test(evStr)) {
      return { text: "⛔ [BLOQUÉ]", isNonFunc: true };
    }
    if (/^\[TAILLE\]/i.test(evStr)) {
      return { text: "⚠️ [TAILLE >250l]", isNonFunc: true };
    }
    if (/^\[ATTENTE\]/i.test(evStr)) {
      return { text: "⏳ [EN ATTENTE]", isNonFunc: true };
    }
    if (/^\[VERROUILL[EÉ]\]/i.test(evStr)) {
      return { text: "🔒 [VERROUILLÉ]", isNonFunc: false };
    }
    if (/^\[D[ÉE]VERROUILL[EÉ]\]/i.test(evStr)) {
      return { text: "🔓 [DÉVERROUILLÉ]", isNonFunc: false };
    }
    if (/^\[SUPPRIM[EÉ]\]/i.test(evStr)) {
      return { text: "🗑️ [SUPPRIMÉ]", isNonFunc: false };
    }
    if (/^\[COMPLET\]/i.test(evStr)) {
      return { text: "✅ [COMPLET]", isNonFunc: false };
    }
    return { text: "✅ [OK]", isNonFunc };
  }
  /** Initialise la barre flottante, ses 4 rangées et tous ses boutons. */
  static buildBarElements() {
    document
      .querySelectorAll?.(".gmc-floating-bar:not([data-gmc-live='true'])")
      ?.forEach?.((stale) => stale.remove?.());
    let floatingBar = document.querySelector(".gmc-floating-bar")
      || Object.assign(
        document.createElement("div"),
        { className: "gmc-floating-bar" }
      );
    if (!floatingBar.parentElement) document.body.appendChild(floatingBar);
    floatingBar.setAttribute?.("role", "region");
    floatingBar.setAttribute?.("aria-label", "Barre d'outils Watch Clipboard");
    /** Retourne ou crée une rangée de la barre flottante. */
    const ensureRow = (cls) => floatingBar.querySelector("." + cls)
      || floatingBar.appendChild(
        Object.assign(
          document.createElement("div"),
          { className: "gmc-floating-row " + cls }
        )
      );
    const serviceRow = ensureRow("gmc-floating-row-status");
    const projectRow = ensureRow("gmc-floating-row-actions");
    const testsRow = ensureRow("gmc-floating-row-tests");
    const domRow = ensureRow("gmc-floating-row-dom");
    const projectSelect = floatingBar.querySelector(".gmc-project-select")
      || Object.assign(
        document.createElement("select"),
        { className: "gmc-project-select", style: { display: "none" } }
      );
    projectSelect.title = "Sélectionner le projet actif";
    projectSelect.setAttribute?.("aria-label", "Sélectionner le projet actif");
    const budgetPill = document.querySelector(".gmc-budget-pill")
      || Object.assign(
        document.createElement("button"),
        {
          type: "button",
          className: "gmc-budget-pill",
          textContent: "📊 0 / 1M tok",
          style: { display: "none" }
        }
      );
    /** Crée un bouton dans la barre flottante. */
    const mk = (p, c, t, ti, h, a) => FloatingBarUiHelper.makeBarButton(
      floatingBar,
      p,
      c,
      t,
      ti,
      h,
      a
    );
    const els = {
      statusPill: mk(
        serviceRow,
        "gmc-global-status-pill offline",
        "🔴 Watcher OFF",
        "Démarrer ou inspecter Watch Clipboard",
        false,
        "Statut Watch Clipboard"
      ),
      projectSelect,
      budgetPill,
      autoSyntaxBtn: mk(
        serviceRow,
        "gmc-auto-syntax-btn",
        "⚡ Fix ON",
        "Corriger automatiquement les erreurs de syntaxe",
        true,
        "Correction automatique de syntaxe"
      ),
      autoTestBtn: mk(
        serviceRow,
        "gmc-auto-test-btn",
        "🔄 Cycle OFF",
        "Enchaîner automatiquement copie, Continue et tests",
        true,
        "Cycle automatique complet"
      ),
      newChatBtn: mk(
        projectRow,
        "gmc-new-chat-btn",
        "🆕 Nouveau chat",
        "Ouvre une nouvelle conversation AI vierge",
        true,
        "Ouvre un nouveau chat"
      ),
      todoBtn: mk(
        projectRow,
        "gmc-todo-btn",
        "📝 TODO",
        "Afficher le fichier TODO.md du projet actif",
        true,
        "Afficher TODO.md"
      ),
      exportBtn: mk(
        projectRow,
        "gmc-export-btn",
        "📦 Exporter le projet",
        "Exporter le projet vers le chat",
        true,
        "Exporter le projet"
      ),
      buildBtn: mk(
        projectRow,
        "gmc-build-btn",
        "🔨 Générer le package",
        "Générer le package (tools/build_package.py)",
        true,
        "Générer le package"
      ),
      buildLogBtn: mk(
        projectRow,
        "gmc-build-log-btn",
        "📄 Sortie build",
        "Afficher le journal de build",
        true,
        "Afficher le journal de build"
      ),
      gitBtn: mk(
        projectRow,
        "gmc-git-btn",
        "🔀 Modifications Git",
        "Inspecter les fichiers modifiés (Git status)",
        true,
        "Inspecter Git status"
      ),
      commitMsgBtn: mk(
        projectRow,
        "gmc-commit-msg-btn",
        "💬 Message de commit",
        "Demander le message de commit à l'IA",
        true,
        "Demander le message de commit"
      ),
      testsBtn: mk(
        testsRow,
        "gmc-tests-btn",
        "🧪 Lancer les tests",
        "Lancer la suite de tests unitaires",
        true,
        "Lancer les tests unitaires"
      ),
      rerunFailedBtn: mk(
        testsRow,
        "gmc-rerun-failed-btn",
        "🎯 Relancer les tests KO (0)",
        "Relancer uniquement les tests KO",
        true,
        "Relancer les tests en échec"
      ),
      testLogBtn: mk(
        testsRow,
        "gmc-test-log-btn",
        "📋 Sortie tests",
        "Afficher le rapport complet des tests",
        true,
        "Afficher le rapport des tests"
      ),
      coverageBtn: mk(
        testsRow,
        "gmc-coverage-btn",
        "📊 Couverture de tests",
        "Insérer le rapport de couverture",
        true,
        "Afficher la couverture"
      ),
      eventPill: mk(
        domRow,
        "gmc-global-event-pill",
        "",
        "Afficher le suivi d'assemblage des fichiers",
        true,
        "Statut d'assemblage"
      ),
      purgeBtn: mk(
        domRow,
        "gmc-purge-all-btn",
        "🧹 Purger DOM",
        "Purger tous les blocs de code du DOM",
        true,
        "Purger tous les blocs de code du DOM"
      )
    };
    els.eventPill.setAttribute?.("aria-live", "polite");
    if (els.projectSelect.parentElement !== serviceRow) {
      serviceRow.appendChild(els.projectSelect);
    }
    return { floatingBar, serviceRow, projectRow, testsRow, domRow, els };
  }

  /** Attache les boutons rapides près du compositeur. */
  static attachQuickButtons(composerUi, els) {
    /** Instancie un bouton rapide dans le groupe compositeur. */
    const mkQuick = (cls, text, title = "", hidden = false) => {
      const b = Object.assign(document.createElement("button"), {
        type: "button",
        className: ("gmc-composer-btn " + cls).trim(),
        textContent: text
      });
      if (title) b.title = title;
      if (hidden) b.style.display = "none";
      composerUi.groupEl.appendChild(b);
      return b;
    };
    els.guidedBtn = mkQuick("gmc-composer-primary", "", "", true);
    els.nextChunkBtn = mkQuick(
      "gmc-composer-primary",
      "",
      "Envoyer le lot suivant",
      true
    );
    els.yesBtn = mkQuick("gmc-composer-yes", "Oui", "Envoyer « Oui »");
    els.nextBtn = mkQuick(
      "gmc-composer-continue",
      "Continue",
      "Envoyer « Continue »"
    );
    els.consignesBtn = mkQuick(
      "gmc-composer-consignes",
      "⚡ Consignes ▾",
      "Insérer une consigne dans le champ (sans envoyer)"
    );
    els.excuseBtn = mkQuick(
      "gmc-composer-excuse",
      "🎲 Excuse",
      "Insérer une excuse"
    );
  }
  /** Met à jour les options du sélecteur déroulant de projets. */
  static renderProjectOptions(selectEl, projects, activeProj) {
    const cleanActive = String(activeProj || "").trim();
    const list = Array.isArray(projects) ? projects : new Array();
    const sig = cleanActive + "|" + list.join(",");
    if (!selectEl.dataset) selectEl.dataset = {};
    if (selectEl.dataset.sig === sig) {
      selectEl.value = cleanActive;
      return;
    }
    selectEl.dataset.sig = sig;
    while (selectEl.firstChild) selectEl.removeChild(selectEl.firstChild);
    selectEl.appendChild(
      Object.assign(document.createElement("option"), {
        value: "",
        textContent: "📁 . (Racine)"
      })
    );
    const allNames = cleanActive && !list.includes(cleanActive)
      ? [cleanActive, ...list]
      : list;
    for (const pName of allNames) {
      selectEl.appendChild(
        Object.assign(document.createElement("option"), {
          value: pName,
          textContent: "📂 " + pName
        })
      );
    }
    selectEl.value = cleanActive;
  }

  /** Rattache la barre flottante au body si détachée par le SPA. */
  static ensureBarAttached(floatingBar) {
    const detached = floatingBar
      && typeof document !== "undefined"
      && document.body?.appendChild
      && (floatingBar.isConnected === false || !floatingBar.parentElement);
    if (detached) {
      document.body.appendChild(floatingBar);
    }
  }

  /** Synchronise la visibilité des boutons, badges et rangées. */
  static syncBarVisibility(ctx) {
    const {
      floatingBar,
      projectRow,
      testsRow,
      domRow,
      els,
      watcherState,
      isStartingWatcher,
      tokenBudget,
      blockManager,
      canRequestCommitMsg,
      todoPanel,
      testActions,
      eventsCtrl,
      eventHistoryPanel
    } = ctx;
    FloatingBarUiHelper.ensureBarAttached(floatingBar);
    const running = Boolean(watcherState?.running);
    floatingBar.classList.toggle("gmc-offline-bar", !running);
    els.statusPill.className = "gmc-global-status-pill "
      + (running ? "online" : "offline");
    const folder = watcherState.targetDir
      ? watcherState.targetDir.split(/[\\/]/).filter(Boolean).pop()
      : "";
    if (running) {
      els.statusPill.textContent = "🟢 Watcher actif";
      els.statusPill.title = folder
        ? `Watch Clipboard actif sur ${folder}`
        : "Watch Clipboard actif";
      const suffix = folder ? " sur " + folder : "";
      els.statusPill.setAttribute?.("aria-label", "Watch Clipboard actif" + suffix);
    } else if (!isStartingWatcher) {
      els.statusPill.textContent = "🔴 Watcher OFF";
      els.statusPill.setAttribute?.(
        "aria-label",
        "Watch Clipboard hors ligne (cliquer pour démarrer)"
      );
    }
    if (els.projectSelect?.style) {
      els.projectSelect.style.display = running ? "inline-block" : "none";
    }
    if (els.budgetPill) {
      els.budgetPill.style.display = running ? "inline-flex" : "none";
      if (running && tokenBudget) {
        const b = tokenBudget.formatBadgeState();
        els.budgetPill.classList?.remove(
          "state-pass",
          "state-warn",
          "state-fail",
          "state-running"
        );
        if (b.level) els.budgetPill.classList?.add("state-" + b.level);
        els.budgetPill.textContent = b.label;
        els.budgetPill.title = b.title;
      }
    }
    const unpurgedCount = running ? blockManager.getUnpurgedCount() : 0;
    els.purgeBtn.style.display = running && unpurgedCount > 0
      ? "inline-flex"
      : "none";
    els.autoSyntaxBtn.style.display = running ? "inline-flex" : "none";
    els.autoTestBtn.style.display = running ? "inline-flex" : "none";
    const showCommit = running && watcherState.hasGit && canRequestCommitMsg;
    els.commitMsgBtn.style.display = showCommit ? "inline-flex" : "none";
    els.gitBtn.style.display = running && watcherState.hasGit
      ? "inline-flex"
      : "none";
    els.buildBtn.style.display = running && watcherState.hasBuildPackage
      ? "inline-flex"
      : "none";
    els.newChatBtn.style.display = running ? "inline-flex" : "none";
    els.todoBtn.style.display = running && watcherState.hasTodo
      ? "inline-flex"
      : "none";
    if (!running || !watcherState.hasTodo) todoPanel?.close();
    els.exportBtn.style.display = running && watcherState.hasExporter
      ? "inline-flex"
      : "none";
    els.testsBtn.style.display = running && watcherState.hasRunTestsClip
      ? "inline-flex"
      : "none";
    const wasOfflineBtn = running
      && !testActions.panel.isRunning
      && els.testsBtn.textContent === "❌ Watcher hors ligne";
    if (wasOfflineBtn) testActions.resetTestsButton?.();
    const hasTestLog = testActions.panel.fullReport
      || testActions.panel.isRunning;
    els.testLogBtn.style.display = running && watcherState.hasRunTestsClip && hasTestLog
      ? "inline-flex"
      : "none";
    const hasBuildLog = eventsCtrl?.buildPanel?.fullReport
      || eventsCtrl?.buildPanel?.isRunning;
    els.buildLogBtn.style.display = running && watcherState.hasBuildPackage && hasBuildLog
      ? "inline-flex"
      : "none";
    testActions.renderCoverageIndicator();
    els.eventPill.style.display = running && watcherState.lastEvent
      ? "inline-flex"
      : "none";
    if (running && watcherState.lastEvent) {
      const pillInfo = FloatingBarUiHelper.formatCleanEventPill(watcherState);
      els.eventPill.classList.toggle("state-fail", pillInfo.isNonFunc);
      els.eventPill.textContent = pillInfo.text;
      els.eventPill.title = "Cliquer pour afficher les 10 derniers statuts";
      eventHistoryPanel?.refresh(watcherState);
    } else {
      eventHistoryPanel?.close();
    }
    /** Affiche la rangée si au moins un de ses boutons est visible. */
    const toggleRow = (row, list) => {
      if (row) {
        const visible = list.some((b) => b && b.style.display !== "none");
        row.style.display = visible ? "flex" : "none";
      }
    };
    toggleRow(
      projectRow,
      new Array(
        els.newChatBtn,
        els.todoBtn,
        els.exportBtn,
        els.buildBtn,
        els.buildLogBtn,
        els.gitBtn,
        els.commitMsgBtn
      )
    );
    toggleRow(
      testsRow,
      new Array(
        els.testsBtn,
        els.rerunFailedBtn,
        els.testLogBtn,
        els.coverageBtn
      )
    );
    toggleRow(domRow, new Array(els.eventPill, els.purgeBtn));
  }
  /** Attache les écouteurs Chrome/DOM de cycle de vie. */
  static bindPageLifecycle(opts) {
    const {
      isAlive,
      eventsCtrl,
      chatInjector,
      getWatcherState,
      refreshState,
      scanAll,
      floatingBar,
      stopOrphanedInstance,
      tokenBudget,
      updateIndicators,
      composerUi,
      chunkSender
    } = opts;
    let isPageCached = false;
    if (isAlive()) {
      try {
        chrome.storage?.onChanged?.addListener((changes, area) => {
          const valid = isAlive()
            && !isPageCached
            && area === "local"
            && changes.watchClipboardState?.newValue;
          if (valid) {
            eventsCtrl.handleStateUpdate(changes.watchClipboardState.newValue);
          }
        });
        chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
          if (!isAlive() || isPageCached) return;
          if (msg?.type === "WATCHER_STATE_CHANGED" && msg.state) {
            eventsCtrl.handleStateUpdate(msg.state);
          }
          if (msg?.type === "INSERT_TEST_RESULT" && msg.output) {
            sendResponse({
              inserted: chatInjector.insertTestResults(msg.output, false)
            });
          }
        });
      } catch (_err) {}
    }
    window.addEventListener("pagehide", () => {
      isPageCached = true;
    });
    window.addEventListener("pageshow", () => {
      isPageCached = false;
      if (isAlive()) {
        refreshState();
        if (getWatcherState()?.running) scanAll(true);
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (isAlive() && !isPageCached && !document.hidden) {
        refreshState();
        if (getWatcherState()?.running) scanAll(true);
      }
    });
    window.addEventListener("focus", () => {
      if (isAlive() && !isPageCached) {
        refreshState();
        if (getWatcherState()?.running) scanAll(true);
      }
    });
    let lastKey = tokenBudget ? tokenBudget.getConversationKey() : "";
    const timer = setInterval(() => {
      if (!isAlive()) {
        floatingBar.removeAttribute("data-gmc-live");
        stopOrphanedInstance();
        return;
      }
      if (isPageCached || (typeof document !== "undefined" && document.hidden)) {
        return;
      }
      FloatingBarUiHelper.ensureBarAttached(floatingBar);
      const curKey = tokenBudget ? tokenBudget.getConversationKey() : "";
      if (curKey !== lastKey) {
        lastKey = curKey;
        tokenBudget?.syncFromStorage(() => updateIndicators());
        scanAll(true);
        chunkSender?.checkPendingFreshExport();
      }
      if (getWatcherState()?.running) {
        const lvl = tokenBudget
          ? tokenBudget.formatBadgeState().level
          : "pass";
        composerUi.mount(opts.els?.budgetPill || null, lvl);
        chunkSender?.checkAutoNextChunk();
      }
    }, 4000);
    window.__gmcStatusTimer = timer;
    return timer;
  }

  /** Indique si une liste de MutationRecords provient hors extension. */
  static isExternalMutation(records) {
    const ownSel = [
      ".gmc-floating-bar",
      ".gmc-composer-quick-group",
      ".gmc-budget-pill",
      ".gmc-placeholder",
      ".gmc-git-panel",
      ".gmc-svg-preview-tooltip",
      ".gmc-autosuite-banner",
      ".gmc-prompt-queue-pill",
      ".gmc-consignes-menu",
      ".gmc-file-req-bar"
    ].join(", ");
    return records.some((r) => {
      const t = r.target;
      const ownTarget = t
        && t.nodeType === 1
        && (String(t.className || "").includes("gmc-") || t.closest?.(ownSel));
      if (ownTarget) return false;
      const nodes = new Array(
        ...(r.addedNodes || new Array()),
        ...(r.removedNodes || new Array())
      );
      return nodes.length === 0 || nodes.some(
        (n) => n.nodeType !== 1 || !String(n.className || "").includes("gmc-")
      );
    });
  }

  /** Nettoie intégralement les éléments injectés par l'extension. */
  static cleanupExtensionDom(blockManager) {
    window.__gmcInitialized = false;
    for (const item of blockManager?.trackedBlocks || new Array()) {
      const needsRestore = item?.isSecondaryInGroup
        && item.origParent
        && item.el?.parentNode
        && item.el.parentNode !== item.origParent;
      if (needsRestore) {
        item.origParent.insertBefore(item.el, item.origNextSibling || null);
      }
    }
    const panelSel = new Array(
      ".gmc-floating-bar",
      ".gmc-composer-quick-group",
      ".gmc-budget-pill",
      ".gmc-placeholder",
      ".gmc-purge-btn",
      ".gmc-verify-btn",
      ".gmc-batch-purge-btn",
      ".gmc-git-panel",
      ".gmc-start-error-panel",
      ".gmc-commit-action-bar",
      ".gmc-svg-preview-tooltip",
      ".gmc-autosuite-banner",
      ".gmc-prompt-queue-pill",
      ".gmc-consignes-menu",
      ".gmc-file-req-bar"
    ).join(", ");
    document.querySelectorAll(panelSel).forEach((node) => node.remove());
    const hiddenCls = new Array(
      "gmc-collapsed-code",
      "gmc-spilled-hidden",
      "gmc-collapsed-turn",
      "gmc-grouped-secondary-block",
      "gmc-hidden-native-copy",
      "gmc-hidden-native-footer",
      "gmc-code-header-compact",
      "gmc-purged-code",
      "gmc-composer-tinted",
      "gmc-composer-budget-green",
      "gmc-composer-budget-orange",
      "gmc-composer-budget-red"
    );
    document.querySelectorAll("." + hiddenCls.join(", .")).forEach((el) => {
      el.classList?.remove(...hiddenCls);
    });
    document.querySelectorAll("[data-gmc-orig-lang]").forEach((el) => {
      if (el.dataset?.gmcOrigLang) el.textContent = el.dataset.gmcOrigLang;
      delete el.dataset.gmcOrigLang;
    });
    const attrs = new Array(
      "data-gmc-processed",
      "data-gmc-commit-processed",
      "data-gmc-svg-bound",
      "data-gmc-hidden-card",
      "data-gmc-turn-state",
      "data-gmc-purged",
      "data-gmc-has-purge",
      "data-gmc-copy-watched"
    );
    const attrSel = attrs.map((a) => "[" + a + "]").join(", ");
    document.querySelectorAll(attrSel).forEach((el) => {
      attrs.forEach((a) => el.removeAttribute(a));
    });
  }
}
window.GmcFloatingBarUiHelper = FloatingBarUiHelper;

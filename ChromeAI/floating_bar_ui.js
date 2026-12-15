// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Construction DOM, positionnement et synchronisation de la barre flottante. */
class FloatingBarUiHelper {
  /** Crée un bouton stylisé dans la barre flottante. */
  static makeBtn(cls, label, title = "", hidden = false) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = cls;
    btn.textContent = label;
    if (title) btn.title = title;
    if (hidden) btn.style.display = "none";
    return btn;
  }

  /** Attache la barre flottante au body si elle a été détachée par la SPA. */
  static ensureBarAttached(floatingBar) {
    if (!floatingBar || typeof document === "undefined" || !document.body) {
      return;
    }
    if (floatingBar.getAttribute?.("data-gmc-live") === "false") return;
    if (!floatingBar.isConnected || !floatingBar.parentElement) {
      document.body.appendChild(floatingBar);
    }
  }

  /** Indique si un nœud appartient à l'interface ChromeAI. */
  static _isOwnUiNode(node) {
    if (!node || node.nodeType !== 1) return false;
    const cls = String(node.className || "");
    const ownSel = ".gmc-floating-bar, .gmc-git-panel, .gmc-placeholder";
    return cls.includes("gmc-") || Boolean(node.closest?.(ownSel));
  }

  /** Indique si une mutation DOM est externe à l'interface ChromeAI. */
  static isExternalMutation(records) {
    return Array.from(records || []).some((rec) => {
      const added = Array.from(rec.addedNodes || []);
      const removed = Array.from(rec.removedNodes || []);
      return added.some((n) => !FloatingBarUiHelper._isOwnUiNode(n))
        || removed.some((n) => !FloatingBarUiHelper._isOwnUiNode(n));
    });
  }

  /** Supprime les éléments DOM injectés par une instance précédente. */
  static cleanupExtensionDom(blockManager = null) {
    const selectors = [
      ".gmc-floating-bar", ".gmc-git-panel", ".gmc-consignes-menu",
      ".gmc-prompt-queue-pill", ".gmc-missing-prompt-panel",
      ".gmc-budget-pill", ".gmc-composer-quick-group", ".gmc-file-req-bar",
    ];
    for (const sel of selectors) {
      document.querySelectorAll?.(sel)?.forEach?.((el) => {
        el.setAttribute?.("data-gmc-live", "false");
        el.remove?.();
      });
    }
    if (blockManager?.trackedBlocks) blockManager.trackedBlocks = [];
  }
  /** Instancie le dictionnaire des boutons et contrôles de la barre. */
  static _createBarControls() {
    const mk = FloatingBarUiHelper.makeBtn;
    const projectSelect = Object.assign(document.createElement("select"), {
      className: "gmc-project-select",
      title: "Sélectionner le projet actif",
    });
    return {
      statusPill: mk(
        "gmc-global-status-pill offline",
        "🔴 Watcher OFF",
        "Démarrer watch_clipboard"
      ),
      projectSelect,
      budgetPill: mk(
        "gmc-budget-pill",
        "📊 0 / 1M tok",
        "Vérifier l'estimation de tokens",
        true
      ),
      autoSyntaxBtn: mk("gmc-auto-syntax-btn", "⚡ Fix ON", "Auto-fix syntaxe"),
      autoTestBtn: mk("gmc-auto-test-btn", "🔄 Cycle OFF", "Cycle automatique"),
      newChatBtn: mk("gmc-new-chat-btn", "💬 Nouveau chat", "Ouvrir un nouveau chat"),
      todoBtn: mk("gmc-todo-btn", "📝 TODO", "Afficher TODO.md", true),
      exportBtn: mk("gmc-export-btn", "📦 Exporter", "Exporter le projet", true),
      nextChunkBtn: mk(
        "gmc-next-chunk-btn", "📤 Lot suivant", "Envoyer le lot suivant", true
      ),
      buildBtn: mk(
        "gmc-build-btn", "🔨 Générer le package", "Exécuter build_package.py", true
      ),
      buildLogBtn: mk(
        "gmc-build-log-btn", "📋 Log build", "Afficher le log de build", true
      ),
      gitBtn: mk(
        "gmc-git-btn", "🔀 Modifications Git", "Afficher git status", true
      ),
      commitMsgBtn: mk(
        "gmc-commit-msg-btn", "✍️ Générer commit", "Générer message de commit", true
      ),
      testsBtn: mk(
        "gmc-tests-btn", "🧪 Lancer les tests", "Exécuter les tests", true
      ),
      rerunFailedBtn: mk(
        "gmc-rerun-failed-btn",
        "🎯 Relancer les tests KO (0)",
        "Relancer les tests KO",
        true
      ),
      testLogBtn: mk(
        "gmc-test-log-btn", "📄 Sortie tests", "Afficher la sortie des tests", true
      ),
      coverageBtn: mk(
        "gmc-coverage-btn", "📊 Couverture", "Envoyer le rapport de couverture", true
      ),
      eventPill: mk(
        "gmc-global-event-pill", "ℹ️ Prêt", "Suivi d'assemblage", true
      ),
      purgeBtn: mk(
        "gmc-purge-all-btn", "🧹 Purger DOM", "Purger les blocs enregistrés", true
      ),
      guidedBtn: mk("gmc-guided-btn", "🚨 Action", "Action guidée", true),
      yesBtn: mk("gmc-composer-btn gmc-quick-yes-btn", "Oui", "Envoyer Oui"),
      nextBtn: mk(
        "gmc-composer-btn gmc-quick-next-btn", "Continue", "Envoyer Continue"
      ),
      consignesBtn: mk(
        "gmc-composer-btn gmc-composer-consignes",
        "💡 Consignes ▾",
        "Consignes rapides"
      ),
      excuseBtn: mk(
        "gmc-composer-btn gmc-composer-excuse", "😅 Excuse", "Insérer une excuse"
      ),
    };
  }

  /** Construit la barre flottante, ses rangées et l'objet els. */
  static buildBarElements() {
    document.querySelectorAll?.(".gmc-floating-bar")?.forEach?.((b) => b.remove?.());
    document.querySelectorAll?.(".gmc-project-select")?.forEach?.((s) => s.remove?.());
    const floatingBar = document.createElement("div");
    floatingBar.className = "gmc-floating-bar";
    floatingBar.setAttribute?.("role", "region");
    floatingBar.setAttribute?.("aria-label", "Barre d'outils Watch Clipboard");
    /** Crée une rangée interne de la barre flottante. */
    const mkRow = (cls) => Object.assign(
      document.createElement("div"),
      { className: `gmc-floating-row ${cls}` }
    );
    const serviceRow = mkRow("gmc-floating-row-status");
    const projectRow = mkRow("gmc-floating-row-actions");
    const testsRow = mkRow("gmc-floating-row-tests");
    const domRow = mkRow("gmc-floating-row-dom");
    const els = FloatingBarUiHelper._createBarControls();
    serviceRow.append(
      els.statusPill, els.projectSelect, els.autoSyntaxBtn, els.autoTestBtn
    );
    projectRow.append(
      els.newChatBtn, els.todoBtn, els.exportBtn, els.nextChunkBtn,
      els.buildBtn, els.buildLogBtn, els.gitBtn, els.commitMsgBtn
    );
    testsRow.append(
      els.testsBtn, els.rerunFailedBtn, els.testLogBtn, els.coverageBtn
    );
    domRow.append(els.eventPill, els.purgeBtn);
    floatingBar.append(serviceRow, projectRow, testsRow, domRow);
    document.body?.appendChild?.(floatingBar);
    window.GmcPanelDragHelper?.attach?.(floatingBar, floatingBar, "floating_bar");
    return { floatingBar, projectRow, testsRow, domRow, els };
  }
  /** Attache les boutons rapides dans le groupe du compositeur. */
  static attachQuickButtons(composerUi, els) {
    if (!composerUi?.groupEl || !els) return;
    composerUi.groupEl.append(
      els.yesBtn, els.nextBtn, els.consignesBtn, els.excuseBtn, els.guidedBtn
    );
  }

  /** Met à jour les options du sélecteur de sous-projet actif. */
  static renderProjectOptions(selectEl, list, activeProj) {
    if (!selectEl) return;
    while (selectEl.firstChild) selectEl.removeChild(selectEl.firstChild);
    const rootOpt = document.createElement("option");
    rootOpt.value = "";
    rootOpt.textContent = "📁 . (Racine)";
    selectEl.appendChild(rootOpt);
    for (const proj of list || []) {
      const opt = document.createElement("option");
      opt.value = proj;
      opt.textContent = `📁 ${proj}`;
      selectEl.appendChild(opt);
    }
    selectEl.value = String(activeProj || "").trim();
  }

  /** Produit un libellé synthétique sécurisé pour la pastille d'événement. */
  static formatCleanEventPill(state) {
    const raw = String(state?.lastEvent || "").trim();
    if (state?.hasHeaderError || /^\[ENT[ÊE]TE CASS[ÉE]\]/i.test(raw)) {
      return { text: "⚠️ [ENTÊTE CASSÉ]", cls: "state-fail", isNonFunc: true };
    }
    if (state?.hasPathError || /^\[BLOQU[EÉ]\]/i.test(raw)) {
      return { text: "⛔ [BLOQUÉ]", cls: "state-fail", isNonFunc: true };
    }
    if (state?.hasSyntaxError || /^\[SYNTAXE\]/i.test(raw)) {
      return { text: "⚠️ [SYNTAXE]", cls: "state-fail", isNonFunc: true };
    }
    if (/^\[TRUNC\]/i.test(raw)) {
      return { text: "✂️ [TRUNC]", cls: "state-fail", isNonFunc: true };
    }
    if (/^\[TAILLE\]/i.test(raw)) {
      return { text: "📏 [TAILLE]", cls: "state-warn", isNonFunc: true };
    }
    if (state?.hasPendingParts || /^\[ATTENTE\]/i.test(raw)) {
      return { text: "⏳ [EN ATTENTE]", cls: "state-warn", isNonFunc: true };
    }
    if (/^\[VERROUILL[EÉ]\]/i.test(raw)) {
      return { text: "🔒 [VERROUILLÉ]", cls: "", isNonFunc: false };
    }
    if (/^\[D[ÉE]VERROUILL[EÉ]\]/i.test(raw)) {
      return { text: "🔓 [DÉVERROUILLÉ]", cls: "", isNonFunc: false };
    }
    if (/^\[SUPPRIM[EÉ]\]/i.test(raw)) {
      return { text: "🗑️ [SUPPRIMÉ]", cls: "", isNonFunc: false };
    }
    if (/^\[COMPLET\]/i.test(raw)) {
      return { text: "✅ [COMPLET]", cls: "state-pass", isNonFunc: false };
    }
    if (/^\[OK\]/i.test(raw)) {
      return { text: "✅ [OK]", cls: "state-pass", isNonFunc: false };
    }
    return { text: "ℹ️ Prêt", cls: "", isNonFunc: false };
  }

  /** Affiche ou masque un bouton selon la condition donnée. */
  static _toggleElDisplay(el, cond, displayMode = "inline-flex") {
    if (el?.style) el.style.display = cond ? displayMode : "none";
  }

  /** Synchronise la visibilité et l'état de tous les contrôles de la barre. */
  static syncBarVisibility(ctx) {
    const {
      floatingBar, els, watcherState: st,
      isStartingWatcher, setBtnState
    } = ctx;
    FloatingBarUiHelper.ensureBarAttached(floatingBar);
    const on = Boolean(st?.running);
    floatingBar.classList?.toggle("gmc-offline-bar", !on);
    if (!on) {
      window.GmcPanelDragHelper?.resetToDefaultCorner?.(
        floatingBar, "floating_bar"
      );
    }
    els.statusPill.classList?.toggle("online", on);
    els.statusPill.classList?.toggle("offline", !on);
    if (!isStartingWatcher) {
      els.statusPill.textContent = on ? "🟢 Watcher actif" : "🔴 Watcher OFF";
    }
    const showIf = FloatingBarUiHelper._toggleElDisplay;
    showIf(els.projectSelect, on, "inline-block");
    showIf(els.autoSyntaxBtn, on);
    showIf(els.autoTestBtn, on);
    showIf(els.newChatBtn, on);
    showIf(els.todoBtn, on && Boolean(st?.hasTodo));
    showIf(els.exportBtn, on && Boolean(st?.hasExporter));
    showIf(els.buildBtn, on && Boolean(st?.hasBuildPackage));
    const hasBuildLog = Boolean(ctx.eventsCtrl?.buildRunner?.panel?.fullReport);
    showIf(els.buildLogBtn, on && hasBuildLog);
    showIf(els.gitBtn, on && Boolean(st?.hasGit));
    const canCommit = Boolean(st?.hasGit && ctx.canRequestCommitMsg);
    showIf(els.commitMsgBtn, on && canCommit);
    showIf(els.testsBtn, on && Boolean(st?.hasRunTestsClip));
    const hasTestLog = Boolean(ctx.testActions?.panel?.fullReport);
    showIf(els.testLogBtn, on && hasTestLog);
    showIf(els.eventPill, on);
    showIf(els.purgeBtn, on);
    if (on) {
      const pill = FloatingBarUiHelper.formatCleanEventPill(st);
      setBtnState?.(els.eventPill, pill.cls || null, pill.text);
      els.eventPill.title = st?.lastEvent
        ? `${st.lastEvent} (cliquer pour le suivi)`
        : "Suivi d'assemblage";
      ctx.eventsCtrl?.syncToggleButtons?.();
      ctx.testActions?.renderCoverageIndicator?.();
      ctx.eventHistoryPanel?.refresh?.(st);
    } else {
      ctx.todoPanel?.close?.();
      ctx.eventHistoryPanel?.close?.();
    }
  }

  /** Délègue le rendu du panneau d'export au module dédié. */
  static renderExportMenuPanel(...args) {
    return globalThis.GmcExportMenuHelper?.renderExportMenuPanel?.(...args) || null;
  }

  /** Délègue le rendu du panneau TODO.md au module dédié. */
  static renderTodoPanel(...args) {
    return globalThis.GmcExportMenuHelper?.renderTodoPanel?.(...args) || null;
  }

  /** Délègue le rendu du menu de consignes rapides au module dédié. */
  static renderConsignesMenu(...args) {
    return globalThis.GmcExportMenuHelper?.renderConsignesMenu?.(...args) || null;
  }
}

globalThis.GmcFloatingBarUiHelper = FloatingBarUiHelper;
if (typeof window !== "undefined") {
  window.GmcFloatingBarUiHelper = FloatingBarUiHelper;
}

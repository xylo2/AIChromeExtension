// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Gestionnaires d'état, barre minimale de repli et scan DOM pour content.js.
 */
class ContentRuntimeHandlersHelper {
  /** Crée une barre minimale de repli si uiHelper et startDlg sont absents. */
  static createMinimalBar() {
    /** Instancie un élément DOM masqué muni de sa classe CSS. */
    const mk = (tag, cls) => Object.assign(
      document.createElement(tag),
      { className: cls, style: { display: "none" } }
    );
    const els = { projectSelect: mk("select", "gmc-project-select") };
    const defs = [
      ["statusPill", "gmc-global-status-pill"],
      ["budgetPill", "gmc-budget-pill"],
      ["autoSyntaxBtn", "gmc-auto-syntax-btn"],
      ["autoTestBtn", "gmc-auto-test-btn"],
      ["newChatBtn", "gmc-new-chat-btn"],
      ["todoBtn", "gmc-todo-btn"],
      ["exportBtn", "gmc-export-btn"],
      ["buildBtn", "gmc-build-btn"],
      ["buildLogBtn", "gmc-build-log-btn"],
      ["gitBtn", "gmc-git-btn"],
      ["commitMsgBtn", "gmc-commit-msg-btn"],
      ["testsBtn", "gmc-tests-btn"],
      ["rerunFailedBtn", "gmc-rerun-failed-btn"],
      ["testLogBtn", "gmc-test-log-btn"],
      ["coverageBtn", "gmc-coverage-btn"],
      ["eventPill", "gmc-global-event-pill"],
      ["purgeBtn", "gmc-purge-all-btn"],
      ["guidedBtn", "gmc-guided-btn"],
      ["nextChunkBtn", "gmc-next-chunk-btn"],
      ["yesBtn", "gmc-yes-btn"],
      ["nextBtn", "gmc-next-btn"],
      ["consignesBtn", "gmc-composer-consignes"],
      ["excuseBtn", "gmc-composer-excuse"]
    ];
    for (const [k, cls] of defs) {
      els[k] = mk("button", cls);
    }
    return {
      floatingBar: mk("div", "gmc-floating-bar"),
      projectRow: mk("div", "gmc-floating-row"),
      testsRow: mk("div", "gmc-floating-row"),
      domRow: mk("div", "gmc-floating-row"),
      els
    };
  }
  /** Synchronise la visibilité principale de la barre flottante. */
  static syncBarState(cfg, st, running) {
    if (cfg.uiHelper) {
      cfg.uiHelper.syncBarVisibility({
        floatingBar: cfg.floatingBar,
        projectRow: cfg.projectRow,
        testsRow: cfg.testsRow,
        domRow: cfg.domRow,
        els: cfg.els,
        watcherState: st,
        isStartingWatcher: cfg.isStarting(),
        tokenBudget: cfg.tokenBudget,
        setBtnState: cfg.setBtnState,
        blockManager: cfg.blockManager,
        canRequestCommitMsg: cfg.canRequestCommitMsg(),
        todoPanel: cfg.todoPanel,
        testActions: cfg.testActions,
        eventsCtrl: cfg.eventsCtrl,
        eventHistoryPanel: cfg.eventHistoryPanel
      });
      return;
    }
    cfg.floatingBar.classList.toggle("gmc-offline-bar", !running);
    cfg.els.statusPill.textContent = running
      ? "🟢 Watcher actif"
      : "🔴 Watcher OFF";
    cfg.els.todoBtn.style.display = running && st.hasTodo
      ? "inline-flex"
      : "none";
  }

  /** Met à jour les modules dépendants de l'état actif ou hors ligne. */
  static syncDependentWidgets(cfg, st, running, curProj, budgetLvl) {
    cfg.syncWorkspaceProjects(false);
    if (running) {
      if (cfg.promptTemplates?.templates.length === 0) {
        cfg.promptTemplates.syncFromServer(curProj);
      }
      cfg.composerUi.mount(cfg.els.budgetPill, budgetLvl());
      cfg.chunkSender?.checkPendingFreshExport();
      cfg.chunkSender?.checkAutoNextChunk();
    } else {
      cfg.promptTemplates?.closeMenu?.();
      cfg.fileRequestDetector?.resetCache?.();
      cfg.composerUi.groupEl.remove?.();
      cfg.els.budgetPill?.remove?.();
    }
    const next = running ? cfg.chunkSender?.peekNextChunk() : null;
    cfg.els.nextChunkBtn.style.display = next ? "inline-flex" : "none";
    const guided = running
      ? cfg.composerUi.resolveGuidedAction({
        watcherState: st,
        canCommitMsg: cfg.canRequestCommitMsg()
      })
      : null;
    cfg.setGuidedActionId(guided ? guided.id : "");
    cfg.els.guidedBtn.style.display = guided ? "inline-flex" : "none";
  }
  /** Déclenche le scan initial et la synchronisation projets au démarrage. */
  static scanIfNeeded(cfg, wasOff) {
    const cur = cfg.getWatcherState();
    if (cur?.running && (wasOff || !cfg.getHasInitialScanDone())) {
      cfg.setHasInitialScanDone(true);
      cfg.syncWorkspaceProjects(true);
      cfg.promptTemplates?.syncFromServer?.(cur.activeProject);
      cfg.scanAll(true);
      setTimeout(() => cfg.scanAll(true), 800);
    }
  }

  /** Mémorise les capacités d'un projet pour éviter tout clignotement. */
  static rememberProjectCaps(cfg, st) {
    if (!st?.running) return;
    const key = String(st.activeProject || "").trim();
    if (!cfg._projectCapsCache) cfg._projectCapsCache = new Map();
    cfg._projectCapsCache.set(key, {
      hasGit: Boolean(st.hasGit),
      hasTodo: Boolean(st.hasTodo),
      hasRunTestsClip: Boolean(st.hasRunTestsClip),
      hasBuildPackage: Boolean(st.hasBuildPackage),
      hasExporter: Boolean(st.hasExporter),
      testRunnerPath: st.testRunnerPath || null
    });
  }

  /** Fusionne un état global en préservant les capacités du projet épinglé. */
  static mergePinnedProjectState(prev, incoming, pinned, capsCache = null) {
    const keepFlags = Boolean(prev?.running && incoming?.running);
    if (!keepFlags) {
      const saved = capsCache?.get(pinned) || prev || {};
      return {
        ...prev,
        ...incoming,
        activeProject: pinned,
        hasGit: Boolean(saved.hasGit),
        hasTodo: Boolean(saved.hasTodo),
        hasRunTestsClip: Boolean(saved.hasRunTestsClip),
        hasBuildPackage: Boolean(saved.hasBuildPackage),
        hasExporter: Boolean(saved.hasExporter),
        testRunnerPath: saved.testRunnerPath ?? prev?.testRunnerPath ?? null
      };
    }
    const saved = capsCache?.get(pinned) || prev;
    return {
      ...prev,
      ...incoming,
      activeProject: pinned,
      hasGit: Boolean(saved.hasGit),
      hasTodo: Boolean(saved.hasTodo),
      hasRunTestsClip: Boolean(saved.hasRunTestsClip),
      hasBuildPackage: Boolean(saved.hasBuildPackage),
      hasExporter: Boolean(saved.hasExporter),
      testRunnerPath: saved.testRunnerPath ?? prev.testRunnerPath
    };
  }
  /** Installe updateIndicators, scanAll et applyStateScopedToTab. */
  static attachRuntimeHandlers(cfg) {
    /** Retourne le niveau de couleur courant de la pastille budget. */
    const budgetLvl = () => (
      cfg.tokenBudget ? cfg.tokenBudget.formatBadgeState().level : "pass"
    );
    /** Actualise les indicateurs visuels selon l'état courant du watcher. */
    const updateIndicators = () => {
      const st = cfg.getWatcherState();
      const running = Boolean(st?.running);
      const curProj = String(st?.activeProject || "").trim();
      if (curProj !== cfg.getLastDetectorProject()) {
        cfg.setLastDetectorProject(curProj);
        cfg.fileRequestDetector?.resetCache?.();
      }
      if (running) {
        cfg.setStarting(false);
        cfg.testActions.invalidateOnNewFiles();
      }
      ContentRuntimeHandlersHelper.syncBarState(cfg, st, running);
      ContentRuntimeHandlersHelper.syncDependentWidgets(
        cfg, st, running, curProj, budgetLvl
      );
    };
    cfg.updateIndicators = updateIndicators;
    cfg.setUpdateIndicators?.(updateIndicators);
    cfg.scanAll = (preExisting = false) => {
      if (!cfg.isAlive() || !cfg.getWatcherState()?.running) {
        updateIndicators();
        return;
      }
      cfg.composerUi.mount(cfg.els.budgetPill, budgetLvl());
      cfg.gitManager.scanCommitBlocks();
      cfg.blockManager.scan(preExisting);
      cfg.svgPreview?.scanStandaloneBlocks?.();
      cfg.fileRequestDetector?.scanLastTurn(true);
      if (!preExisting) cfg.eventsCtrl?.processScannedBlocks?.();
      updateIndicators();
    };
    cfg.applyStateScopedToTab = (incoming) => {
      if (!incoming) return;
      const prev = cfg.getWatcherState();
      const wasOff = !prev?.running;
      if (!incoming.running) cfg._lastPinnedSyncKey = "";
      const pinned = cfg.readTabProject();
      const domSel = String(cfg.els?.projectSelect?.value || "").trim();
      const effectivePinned = pinned !== null
        ? pinned
        : (domSel || String(prev?.activeProject || "").trim() || null);
      const incProj = String(incoming.activeProject || "").trim();
      if (effectivePinned !== null && incProj !== effectivePinned) {
        if (pinned === null && effectivePinned) {
          cfg.writeTabProject(effectivePinned);
        }
        const merged = ContentRuntimeHandlersHelper.mergePinnedProjectState(
          prev, incoming, effectivePinned, cfg._projectCapsCache
        );
        cfg.setWatcherState(merged);
        ContentRuntimeHandlersHelper.scanIfNeeded(cfg, wasOff);
        const syncKey = `${effectivePinned}|${incoming.running ? 1 : 0}`;
        if (incoming.running && cfg._lastPinnedSyncKey !== syncKey) {
          cfg._lastPinnedSyncKey = syncKey;
          cfg.getRefreshState?.()?.();
        }
        return;
      }
      cfg._lastPinnedSyncKey = "";
      if (pinned === null && typeof incoming.activeProject === "string" && incProj) {
        cfg.writeTabProject(incProj);
      }
      ContentRuntimeHandlersHelper.rememberProjectCaps(cfg, incoming);
      cfg.setWatcherState(incoming);
      ContentRuntimeHandlersHelper.scanIfNeeded(cfg, wasOff);
    };
  }
}
window.GmcContentRuntimeHandlersHelper = ContentRuntimeHandlersHelper;

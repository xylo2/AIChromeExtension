// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Utilitaires d'amorçage et de réveil sur onglet IA pour content.js.
 */
class ContentBootstrapHelper {
  /** Indique si le nom d'hôte courant est pris en charge. */
  static isSupportedHost(hostname) {
    const host = String(hostname || "");
    const dsRoot = ["deepseek", "com"].join(".");
    return host.includes("google.")
      || host === dsRoot
      || host.endsWith("." + dsRoot);
  }

  /** Vérifie que le contexte runtime Chrome est encore actif. */
  static isRuntimeAlive() {
    try {
      return Boolean(
        typeof chrome !== "undefined" && chrome.runtime?.id
      );
    } catch (_err) {
      return false;
    }
  }

  /** Purge les minuteurs, observateurs et nœuds DOM résiduels. */
  static resetPreviousRuntime(nextRuntimeId) {
    if (typeof window.__gmcStopPreviousInstance === "function") {
      try {
        window.__gmcStopPreviousInstance();
      } catch (_err) {}
    }
    window.__gmcInitialized = true;
    window.__gmcRuntimeId = nextRuntimeId || null;
    if (window.__gmcObserver) {
      try {
        window.__gmcObserver.disconnect();
      } catch (_err) {}
    }
    clearInterval(window.__gmcStatusTimer);
    clearInterval(window.__gmcStreamTimer);
    clearInterval(window.__gmcBuildStreamTimer);
    const staleSel = [
      ".gmc-composer-quick-group", ".gmc-budget-pill",
      ".gmc-quick-yes-btn", ".gmc-quick-next-btn",
      ".gmc-quick-excuse-btn", ".gmc-quick-commit-btn",
      ".gmc-quick-guided-btn", ".gmc-global-copypurge-btn",
      ".gmc-consignes-menu", ".gmc-file-req-bar"
    ].join(", ");
    document.querySelectorAll(staleSel).forEach((el) => el.remove());
  }

  /** Envoie un message au service worker avec garde runtime. */
  static sendRuntimeMessage(payload, onDone = () => {}) {
    if (!ContentBootstrapHelper.isRuntimeAlive()) {
      onDone({ ok: false, error: "Contexte extension invalidé." });
      return;
    }
    try {
      chrome.runtime.sendMessage(payload, (res) => {
        const dead = !ContentBootstrapHelper.isRuntimeAlive();
        if (dead || chrome.runtime?.lastError) {
          const msg = chrome.runtime?.lastError?.message
            || "Invalidé.";
          onDone({ ok: false, error: msg });
          return;
        }
        onDone(res || { ok: false });
      });
    } catch (err) {
      onDone({
        ok: false,
        error: err?.message || "Erreur extension."
      });
    }
  }

  /** Applique la classe d'état et le libellé d'un bouton. */
  static setBtnState(btn, stateClass, labelText = null) {
    if (!btn) return;
    btn.classList?.remove("state-running", "state-pass", "state-fail");
    if (stateClass) btn.classList?.add("state-" + stateClass);
    if (labelText !== null) btn.textContent = labelText;
  }

  /** Met à jour la liste des options du sélecteur de projet. */
  static setSelectValue(uiHelper, selectEl, list, activeProj) {
    if (uiHelper) {
      uiHelper.renderProjectOptions(selectEl, list, activeProj);
      return;
    }
    while (selectEl.firstChild) {
      selectEl.removeChild(selectEl.firstChild);
    }
    for (const value of ["", ...(list || [])]) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = value || ".";
      selectEl.appendChild(opt);
    }
    selectEl.value = String(activeProj || "").trim();
  }
  /** Initialise les gestionnaires par défaut si l'assistant est absent. */
  static ensureRuntimeHandlers(cfg) {
    if (window.GmcContentRuntimeHandlersHelper) {
      window.GmcContentRuntimeHandlersHelper.attachRuntimeHandlers(cfg);
      return;
    }
    if (!cfg.updateIndicators) {
      cfg.updateIndicators = () => {
        const st = cfg.getWatcherState();
        const enabled = st?.extensionEnabled !== false;
        cfg.floatingBar.style.display = enabled ? "flex" : "none";
      };
      cfg.setUpdateIndicators?.(cfg.updateIndicators);
    }
    if (!cfg.scanAll) cfg.scanAll = () => cfg.updateIndicators();
    if (!cfg.applyStateScopedToTab) {
      cfg.applyStateScopedToTab = (inc) => {
        if (inc) cfg.setWatcherState(inc);
      };
    }
  }

  /** Démarre le contrôleur d'événements et la fonction d'arrêt. */
  static startContentRuntime(cfg) {
    ContentBootstrapHelper.ensureRuntimeHandlers(cfg);
    const eventsCtrl = new window.GmcContentEventsController({
      els: cfg.els, blockManager: cfg.blockManager,
      chatInjector: cfg.chatInjector, gitManager: cfg.gitManager,
      exportMenu: cfg.exportMenu, todoPanel: cfg.todoPanel,
      testActions: cfg.testActions, composerUi: cfg.composerUi,
      eventHistoryPanel: cfg.eventHistoryPanel,
      tokenBudget: cfg.tokenBudget,
      promptTemplates: cfg.promptTemplates,
      sendBgMessage: cfg.sendBgMessage, setBtnState: cfg.setBtnState,
      triggerProjectExport: (m, s, e) => cfg.chunkSender
        ?.triggerProjectExport(m, s, e),
      updateIndicators: cfg.updateIndicators,
      getWatcherState: cfg.getWatcherState,
      setWatcherState: cfg.applyStateScopedToTab,
      persistTabProject: cfg.writeTabProject,
      isStarting: cfg.isStarting, setStarting: cfg.setStarting,
      canRequestCommitMsg: cfg.canRequestCommitMsg,
      clearCommitMsgFlag: () => {
        cfg.setCommitMsgFlag?.(false);
        cfg.updateIndicators?.();
      },
      getGuidedActionId: cfg.getGuidedActionId
    });
    cfg.eventsCtrl = eventsCtrl;
    cfg.setEventsCtrl(eventsCtrl);
    eventsCtrl.bindAll();
    ContentBootstrapHelper.wireInstanceLifecycle(cfg);
  }

  /** Installe la fonction d'arrêt d'instance et le réveil au focus. */
  static wireInstanceLifecycle(cfg) {
    const unbindSend = cfg.startDlg?.bindClearFileReqOnSend
      ? cfg.startDlg.bindClearFileReqOnSend(
        cfg.chatInjector, cfg.fileRequestDetector
      )
      : () => {};
    let scanTimer = null;
    let settleTimer = null;
    let observer = null;
    let disposed = false;
    /** Écoute les notifications d'état diffusées par le service worker. */
    const onRuntimeMsg = (msg) => {
      if (disposed || !cfg.isAlive()) {
        stopPrev();
        return;
      }
      if (msg?.type === "WATCHER_STATE_CHANGED" && msg.state) {
        cfg.eventsCtrl?.handleStateUpdate(msg.state);
      }
    };
    /** Réveille le service et synchronise l'état au focus de l'onglet. */
    const wakeupAndRefresh = () => {
      if (disposed || !cfg.isAlive()) {
        stopPrev();
        return;
      }
      chrome.storage?.local?.get?.(["gmcExtensionEnabled"], (prefs) => {
        if (disposed || !cfg.isAlive()) return;
        const enabled = prefs?.gmcExtensionEnabled !== false;
        if (!enabled) {
          cfg.eventsCtrl?.handleStateUpdate({
            ...cfg.getWatcherState(),
            running: false,
            extensionEnabled: false,
          });
          return;
        }
        const pinned = cfg.readTabProject();
        const msg = pinned !== null
          ? { type: "WAKEUP_WATCHER", project: pinned }
          : { type: "WAKEUP_WATCHER" };
        chrome.runtime.sendMessage(msg, (reply) => {
          const ok = !disposed && cfg.isAlive() && !chrome.runtime?.lastError && reply?.state;
          if (ok) {
            cfg.eventsCtrl?.handleStateUpdate(reply.state);
          }
        });
      });
    };
    /** Déclenche le réveil dès que l'onglet IA redevient visible ou actif. */
    const onTabFocus = () => {
      if (!document.hidden) wakeupAndRefresh();
    };
    /** Nettoie l'instance active lorsque le runtime est invalidé. */
    const stopPrev = () => {
      if (disposed) return;
      disposed = true;
      if (window.__gmcStopPreviousInstance === stopPrev) {
        window.__gmcStopPreviousInstance = null;
      }
      try {
        chrome.runtime?.onMessage?.removeListener?.(onRuntimeMsg);
      } catch (_err) {}
      document.removeEventListener?.("visibilitychange", onTabFocus);
      window.removeEventListener?.("focus", onTabFocus);
      cfg.chunkSender?.dispose();
      clearTimeout(scanTimer);
      clearTimeout(settleTimer);
      cfg.fileRequestDetector?.resetCache?.();
      unbindSend();
      try { observer?.disconnect(); } catch (_err) {}
      window.__gmcRuntimeId = null;
      if (cfg.uiHelper) cfg.uiHelper.cleanupExtensionDom(cfg.blockManager);
      else window.__gmcInitialized = false;
    };
    window.__gmcStopPreviousInstance = stopPrev;
    cfg.floatingBar.setAttribute("data-gmc-live", "true");
    cfg.setRefreshState(wakeupAndRefresh);
    observer = new MutationObserver((records) => {
      if (disposed || !cfg.isAlive()) {
        stopPrev();
        return;
      }
      const ext = cfg.uiHelper
        ? cfg.uiHelper.isExternalMutation(records)
        : true;
      const enabled = cfg.getWatcherState()?.extensionEnabled !== false;
      if (!enabled || !ext) return;
      clearTimeout(scanTimer);
      scanTimer = setTimeout(() => cfg.scanAll(false), 300);
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => cfg.scanAll(true), 1200);
    });
    window.__gmcObserver = observer;
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener?.("visibilitychange", onTabFocus);
    window.addEventListener?.("focus", onTabFocus);
    cfg.updateIndicators();
    wakeupAndRefresh();
    chrome.runtime?.onMessage?.addListener(onRuntimeMsg);
  }
}
window.GmcContentBootstrapHelper = ContentBootstrapHelper;

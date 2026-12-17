// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { FloatingBarUiHelper } from "../ui/floating_bar_ui";
import { ContentEventsController } from "./content_events";
import type { ContentRuntimeConfig } from "./content_runtime_handlers";
import { ContentRuntimeHandlersHelper } from "./content_runtime_handlers";
import { WatcherStartDialogHelper } from "./watcher_start_dialog";

/**
 * Utilitaires d'amorçage et de réveil sur onglet IA pour content.ts.
 */
export class ContentBootstrapHelper {
  /** Indique si le nom d'hôte courant est pris en charge. */
  static isSupportedHost(hostname: string): boolean {
    const host = String(hostname || "");
    const dsRoot = ["deepseek", "com"].join(".");
    return host.includes("google.")
      || host === dsRoot
      || host.endsWith("." + dsRoot);
  }

  /** Vérifie que le contexte runtime Chrome est encore actif. */
  static isRuntimeAlive(): boolean {
    try {
      return Boolean(typeof chrome !== "undefined" && chrome.runtime?.id);
    } catch {
      return false;
    }
  }

  /** Purge les minuteurs, observateurs et nœuds DOM résiduels. */
  static resetPreviousRuntime(nextRuntimeId: string): void {
    const win = window as unknown as {
      __gmcStopPreviousInstance?: (() => void) | null;
      __gmcInitialized?: boolean;
      __gmcRuntimeId?: string | null;
      __gmcObserver?: MutationObserver | null;
      __gmcStatusTimer?: ReturnType<typeof setInterval>;
      __gmcStreamTimer?: ReturnType<typeof setInterval>;
      __gmcBuildStreamTimer?: ReturnType<typeof setInterval>;
    };
    if (typeof win.__gmcStopPreviousInstance === "function") {
      try {
        win.__gmcStopPreviousInstance();
      } catch {}
    }
    win.__gmcInitialized = true;
    win.__gmcRuntimeId = nextRuntimeId || null;
    if (win.__gmcObserver) {
      try {
        win.__gmcObserver.disconnect();
      } catch {}
    }
    clearInterval(win.__gmcStatusTimer);
    clearInterval(win.__gmcStreamTimer);
    clearInterval(win.__gmcBuildStreamTimer);
    const staleSel = [
      ".gmc-composer-quick-group",
      ".gmc-budget-pill",
      ".gmc-quick-yes-btn",
      ".gmc-quick-next-btn",
      ".gmc-quick-excuse-btn",
      ".gmc-quick-commit-btn",
      ".gmc-quick-guided-btn",
      ".gmc-global-copypurge-btn",
      ".gmc-consignes-menu",
      ".gmc-file-req-bar",
    ].join(", ");
    document.querySelectorAll(staleSel).forEach((el) => el.remove());
  }

  /** Envoie un message au service worker avec garde runtime. */
  static sendRuntimeMessage(
    payload: Record<string, unknown>,
    onDone: (res: Record<string, unknown>) => void = () => {}
  ): void {
    if (!ContentBootstrapHelper.isRuntimeAlive()) {
      onDone({ ok: false, error: "Contexte extension invalidé." });
      return;
    }
    try {
      chrome.runtime.sendMessage(payload, (res) => {
        const dead = !ContentBootstrapHelper.isRuntimeAlive();
        if (dead || chrome.runtime?.lastError) {
          const msg = chrome.runtime?.lastError?.message || "Invalidé.";
          onDone({ ok: false, error: msg });
          return;
        }
        onDone((res as Record<string, unknown>) || { ok: false });
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erreur extension.";
      onDone({ ok: false, error: msg });
    }
  }

  /** Applique la classe d'état et le libellé d'un bouton. */
  static setBtnState(
    btn: HTMLButtonElement | null,
    stateClass: string | null,
    labelText: string | null = null
  ): void {
    if (!btn) return;
    btn.classList?.remove("state-running", "state-pass", "state-fail");
    if (stateClass) btn.classList?.add("state-" + stateClass);
    if (labelText !== null) btn.textContent = labelText;
  }

  /** Met à jour la liste des options du sélecteur de projet. */
  static setSelectValue(
    selectEl: HTMLSelectElement | null,
    list: string[],
    activeProj: string
  ): void {
    FloatingBarUiHelper.renderProjectOptions(selectEl, list, activeProj);
  }
  /** Démarre le contrôleur d'événements et la fonction d'arrêt. */
  static startContentRuntime(cfg: ContentRuntimeConfig): void {
    ContentRuntimeHandlersHelper.attachRuntimeHandlers(cfg);
    const eventsCtrl = new ContentEventsController({
      els: cfg.els,
      blockManager: cfg.blockManager,
      chatInjector: cfg.chatInjector as never,
      gitManager: cfg.gitManager as never,
      exportMenu: cfg.exportMenu as never,
      todoPanel: cfg.todoPanel as never,
      testActions: cfg.testActions as never,
      composerUi: cfg.composerUi as never,
      eventHistoryPanel: cfg.eventHistoryPanel as never,
      tokenBudget: cfg.tokenBudget as never,
      promptTemplates: cfg.promptTemplates as never,
      fileRequestDetector: cfg.fileRequestDetector,
      sendBgMessage: cfg.sendBgMessage,
      setBtnState: cfg.setBtnState,
      triggerProjectExport: (m, s, e) => cfg.chunkSender?.triggerProjectExport(m, s, e),
      updateIndicators: cfg.updateIndicators,
      getWatcherState: cfg.getWatcherState,
      setWatcherState: cfg.applyStateScopedToTab!,
      persistTabProject: cfg.writeTabProject,
      isStarting: cfg.isStarting,
      setStarting: cfg.setStarting,
      canRequestCommitMsg: cfg.canRequestCommitMsg,
      clearCommitMsgFlag: () => {
        cfg.setCommitMsgFlag?.(false);
        cfg.updateIndicators?.();
      },
      getGuidedActionId: cfg.getGuidedActionId,
    });
    cfg.eventsCtrl = eventsCtrl;
    cfg.setEventsCtrl(eventsCtrl);
    eventsCtrl.bindAll();
    ContentBootstrapHelper.wireInstanceLifecycle(cfg);
  }

  /** Installe la fonction d'arrêt d'instance et le réveil au focus. */
  static wireInstanceLifecycle(cfg: ContentRuntimeConfig): void {
    const win = window as unknown as {
      __gmcStopPreviousInstance?: (() => void) | null;
      __gmcObserver?: MutationObserver | null;
      __gmcRuntimeId?: string | null;
      __gmcInitialized?: boolean;
    };
    const unbindSend = WatcherStartDialogHelper.bindClearFileReqOnSend(
      cfg.chatInjector as never,
      cfg.fileRequestDetector || null
    );
    let scanTimer: ReturnType<typeof setTimeout> | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let observer: MutationObserver | null = null;
    let disposed = false;

    /** Écoute les notifications d'état diffusées par le service worker. */
    const onRuntimeMsg = (msg: { type?: string; state?: Record<string, unknown> }) => {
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
        chrome.runtime.sendMessage(msg, (reply?: { state?: Record<string, unknown> }) => {
          const ok = !disposed && cfg.isAlive() && !chrome.runtime?.lastError && Boolean(reply?.state);
          if (ok && reply?.state) {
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
      if (win.__gmcStopPreviousInstance === stopPrev) {
        win.__gmcStopPreviousInstance = null;
      }
      try {
        chrome.runtime?.onMessage?.removeListener?.(onRuntimeMsg);
      } catch {}
      document.removeEventListener?.("visibilitychange", onTabFocus);
      window.removeEventListener?.("focus", onTabFocus);
      cfg.chunkSender?.dispose();
      if (scanTimer) clearTimeout(scanTimer);
      if (settleTimer) clearTimeout(settleTimer);
      cfg.fileRequestDetector?.resetCache?.();
      unbindSend();
      try {
        observer?.disconnect();
      } catch {}
      win.__gmcRuntimeId = null;
      FloatingBarUiHelper.cleanupExtensionDom(cfg.blockManager);
      win.__gmcInitialized = false;
    };

    win.__gmcStopPreviousInstance = stopPrev;
    cfg.floatingBar.setAttribute("data-gmc-live", "true");
    cfg.setRefreshState(wakeupAndRefresh);
    observer = new MutationObserver((records) => {
      if (disposed || !cfg.isAlive()) {
        stopPrev();
        return;
      }
      const ext = FloatingBarUiHelper.isExternalMutation(records);
      const enabled = cfg.getWatcherState()?.extensionEnabled !== false;
      if (!enabled || !ext) return;
      if (scanTimer) clearTimeout(scanTimer);
      scanTimer = setTimeout(() => cfg.scanAll?.(false), 300);
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => cfg.scanAll?.(true), 1200);
    });
    win.__gmcObserver = observer;
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener?.("visibilitychange", onTabFocus);
    window.addEventListener?.("focus", onTabFocus);
    cfg.updateIndicators?.();
    wakeupAndRefresh();
    chrome.runtime?.onMessage?.addListener(onRuntimeMsg);
  }
}

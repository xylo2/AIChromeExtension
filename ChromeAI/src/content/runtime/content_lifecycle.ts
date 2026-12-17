// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { FloatingBarUiHelper } from "../ui/floating_bar_ui";
import type { ContentRuntimeConfig } from "./content_runtime_handlers";
import { WatcherStartDialogHelper } from "./watcher_start_dialog";

/** Gestion du cycle de vie, de l'observateur DOM et du réveil au focus. */
export class ContentLifecycleHelper {
  static readonly FOCUS_DEDUP_MS = 150;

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
    let lastFocusAt = 0;
    let observer: MutationObserver | null = null;
    let disposed = false;

    const onRuntimeMsg = (msg: { type?: string; state?: Record<string, unknown> }) => {
      if (disposed || !cfg.isAlive()) { stopPrev(); return; }
      if (msg?.type === "WATCHER_STATE_CHANGED" && msg.state) {
        cfg.eventsCtrl?.handleStateUpdate(msg.state);
      }
    };

    const wakeupAndRefresh = () => {
      if (disposed || !cfg.isAlive()) { stopPrev(); return; }
      chrome.storage?.local?.get?.(["gmcExtensionEnabled"], (prefs) => {
        if (disposed || !cfg.isAlive()) return;
        const enabled = prefs?.gmcExtensionEnabled !== false;
        if (!enabled) {
          cfg.eventsCtrl?.handleStateUpdate({ ...cfg.getWatcherState(), running: false, extensionEnabled: false });
          return;
        }
        const pinned = cfg.readTabProject();
        const msg = pinned !== null ? { type: "WAKEUP_WATCHER", project: pinned } : { type: "WAKEUP_WATCHER" };
        chrome.runtime.sendMessage(msg, (reply?: { state?: Record<string, unknown> }) => {
          const ok = !disposed && cfg.isAlive() && !chrome.runtime?.lastError && Boolean(reply?.state);
          if (ok && reply?.state) cfg.eventsCtrl?.handleStateUpdate(reply.state);
        });
      });
    };
    const onTabFocus = () => {
      if (document.hidden) return;
      const now = Date.now();
      if ((now - lastFocusAt) < ContentLifecycleHelper.FOCUS_DEDUP_MS) return;
      lastFocusAt = now;
      wakeupAndRefresh();
    };

    const stopPrev = () => {
      if (disposed) return;
      disposed = true;
      if (win.__gmcStopPreviousInstance === stopPrev) win.__gmcStopPreviousInstance = null;
      try { chrome.runtime?.onMessage?.removeListener?.(onRuntimeMsg); } catch {}
      document.removeEventListener?.("visibilitychange", onTabFocus);
      window.removeEventListener?.("focus", onTabFocus);
      cfg.chunkSender?.dispose();
      if (scanTimer) clearTimeout(scanTimer);
      if (settleTimer) clearTimeout(settleTimer);
      cfg.fileRequestDetector?.resetCache?.();
      unbindSend();
      try { observer?.disconnect(); } catch {}
      win.__gmcRuntimeId = null;
      FloatingBarUiHelper.cleanupExtensionDom(cfg.blockManager);
      win.__gmcInitialized = false;
    };

    win.__gmcStopPreviousInstance = stopPrev;
    cfg.floatingBar.setAttribute("data-gmc-live", "true");
    cfg.setRefreshState(wakeupAndRefresh);
    observer = new MutationObserver((records) => {
      if (disposed || !cfg.isAlive()) { stopPrev(); return; }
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

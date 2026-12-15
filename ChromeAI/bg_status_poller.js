// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Orchestration de la vérification /status et persistance de l'état. */
class GmcBgStatusPoller {
  /** Construit l'état initial et interroge /status sur le serveur local. */
  static async fetchCurrentState(svc, runner, project, token) {
    const h = globalThis.GmcBgStatusHelper;
    const fallback = {
      running: false,
      targetDir: null,
      activeProject: project,
      checkedAt: new Date().toLocaleTimeString(),
    };
    const state = h
      ? h.createDefaultState(project, runner, svc.DEFAULT_TEST_RUNNER)
      : fallback;
    await svc.fetchRemoteStatus(state, runner, project, token);
    return state;
  }

  /** Synchronise le port de cycle de vie, le stockage et les onglets. */
  static async syncLifecycleAndStorage(svc, state, explicitProject) {
    if (state.running && !svc.isStopping) {
      svc.nativeHelper?.ensureLifecyclePort?.();
    } else {
      svc.nativeHelper?.closeLifecyclePort?.();
    }
    const h = globalThis.GmcBgStatusHelper;
    const sig = h ? h.computeSignature(state) : String(state.running);
    if (explicitProject === null) {
      await chrome.storage.local.set({ watchClipboardState: state });
      svc.updateBadge(state.running);
      if (svc.lastKnownSignature !== sig) {
        svc.lastKnownSignature = sig;
        await svc.broadcastStateToTabs(state);
      }
    }
  }
  /** Exécute le cycle complet de vérification /status sans clignotement. */
  static async checkStatus(
    svc, forceBroadcast = false, explicitProject = null, softRefresh = false
  ) {
    if (svc.isChecking && explicitProject === null) {
      if (svc.lastOnlineState) {
        return { ...svc.lastOnlineState };
      }
      const saved = await chrome.storage.local.get("watchClipboardState");
      return saved.watchClipboardState || { running: false };
    }
    if (explicitProject === null) {
      svc.isChecking = true;
    }
    try {
      const keys = [
        "savedTestRunner",
        "watcherApiToken",
        "activeWorkspaceProject",
      ];
      const prefs = await chrome.storage.local.get(keys);
      const runner = (prefs.savedTestRunner || "").trim();
      const project = typeof explicitProject === "string"
        ? explicitProject.trim()
        : (prefs.activeWorkspaceProject || "").trim();
      const rawState = await GmcBgStatusPoller.fetchCurrentState(
        svc, runner, project, prefs.watcherApiToken || ""
      );
      const keepOnline = Boolean(
        softRefresh && svc.lastOnlineState && !rawState.running && !svc.isStopping
      );
      const state = keepOnline
        ? { ...svc.lastOnlineState, activeProject: project }
        : svc.resolveGracefulStatus(rawState, project);
      if (forceBroadcast && !keepOnline) {
        svc.lastKnownSignature = "";
      }
      await GmcBgStatusPoller.syncLifecycleAndStorage(
        svc, state, explicitProject
      );
      return state;
    } finally {
      if (explicitProject === null) {
        svc.isChecking = false;
      }
    }
  }

  /** Attend que le watcher atteigne l'état attendu. */
  static async waitForExpectedState(svc, expectedRunning, maxWaitMs = 8500) {
    const deadline = Date.now() + maxWaitMs;
    let state = await svc.checkStatus(true);
    while (state.running !== expectedRunning && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      state = await svc.checkStatus(true);
    }
    return state;
  }
}

globalThis.GmcBgStatusPoller = GmcBgStatusPoller;

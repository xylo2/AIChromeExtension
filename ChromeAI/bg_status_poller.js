// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Résolution séquentielle de port, wakeup à la demande et vérification /status. */
class GmcBgStatusPoller {
  /** Lit le port de base configuré (défaut 18765) dans chrome.storage.local. */
  static async getBasePort(svc) {
    const fallback = Number(svc?.DEFAULT_PORT || 18765);
    try {
      const saved = await chrome.storage?.local?.get?.(["watcherPort", "activeWatcherPort"]);
      const active = Number(saved?.activeWatcherPort);
      if (Number.isInteger(active) && active >= 1024 && active <= 65535) {
        return active;
      }
      const cfg = Number(saved?.watcherPort);
      if (Number.isInteger(cfg) && cfg >= 1024 && cfg <= 65535) {
        return cfg;
      }
    } catch (_err) {}
    return fallback;
  }

  /** Sonde GET /wakeup sur un port donné ; retourne 'ok', 'free' ou 'conflict'. */
  static async probeWakeupPort(svc, port, token) {
    const baseUrl = `http://${svc.HOST_LOOPBACK}:${port}`;
    try {
      const res = await svc.fetchWithTokenFallback(
        baseUrl + "/wakeup",
        { signal: AbortSignal.timeout(1500), cache: "no-store" },
        token
      );
      if (!res) return "free";
      if (res.status === 401) return "ok";
      if (!res.ok) return "conflict";
      const data = await res.json().catch(() => null);
      if (!data || typeof data !== "object") return "conflict";
      if (typeof data.service === "string" && data.service !== "watch_clipboard") {
        return "conflict";
      }
      const isOurs = data.service === "watch_clipboard"
        || data.status === "running";
      return isOurs ? "ok" : "conflict";
    } catch (_err) {
      return "free";
    }
  }

  /** Trouve le port occupé par watch_clipboard ou le premier port libre (base..base+5). */
  static async resolveAvailablePort(svc, token = "") {
    const saved = await chrome.storage?.local?.get?.(["watcherPort"]);
    const rawBase = Number(saved?.watcherPort);
    const basePort = Number.isInteger(rawBase) && rawBase >= 1024 && rawBase <= 65530
      ? rawBase
      : Number(svc?.DEFAULT_PORT || 18765);
    let firstFreePort = null;
    for (let offset = 0; offset < 6; offset += 1) {
      const candPort = basePort + offset;
      const verdict = await GmcBgStatusPoller.probeWakeupPort(svc, candPort, token);
      if (verdict === "ok") {
        svc.activePort = candPort;
        svc.BASE_URL = `http://${svc.HOST_LOOPBACK}:${candPort}`;
        await chrome.storage?.local?.set?.({ activeWatcherPort: candPort });
        return { port: candPort, state: "running" };
      }
      if (verdict === "free" && firstFreePort === null) {
        firstFreePort = candPort;
      }
    }
    const chosen = firstFreePort ?? basePort;
    svc.activePort = chosen;
    svc.BASE_URL = `http://${svc.HOST_LOOPBACK}:${chosen}`;
    await chrome.storage?.local?.set?.({ activeWatcherPort: chosen });
    return { port: chosen, state: firstFreePort !== null ? "free" : "conflict" };
  }

  /** Garantit que watch_clipboard est réveillé avant une action ou au focus. */
  static async ensureWatcherReady(svc, autoStart = true) {
    if (svc.isStopping) {
      return { ok: false, error: "Arrêt du service en cours." };
    }
    if (svc.ensureReadyPromise) {
      return svc.ensureReadyPromise;
    }
    svc.ensureReadyPromise = (async () => {
      const token = await svc.getApiToken();
      const probed = await GmcBgStatusPoller.resolveAvailablePort(svc, token);
      if (probed.state === "running") {
        return { ok: true, port: probed.port, wokeUp: false };
      }
      if (probed.state === "conflict") {
        return {
          ok: false,
          error: `Aucun port libre détecté autour de ${probed.port}.`
        };
      }
      if (!autoStart) {
        return { ok: false, port: probed.port, error: "Service en veille." };
      }
      const cfg = await chrome.storage?.local?.get?.([
        "customRootDir", "savedRootDir", "savedExtraArgs"
      ]);
      const targetDir = (cfg?.customRootDir || cfg?.savedRootDir || ".").trim() || ".";
      const baseExtra = (cfg?.savedExtraArgs || "").trim();
      const portArg = `--port ${probed.port}`;
      const extraArgs = baseExtra.includes("--port")
        ? baseExtra
        : `${baseExtra} ${portArg}`.trim();
      const started = await svc.startWatcher(targetDir, extraArgs, 0);
      if (!started?.ok) {
        return {
          ok: false,
          port: probed.port,
          error: started?.error || "Impossible de réveiller watch_clipboard.",
          missingHost: Boolean(started?.missingHost),
          installCommand: started?.installCommand || ""
        };
      }
      return { ok: true, port: probed.port, wokeUp: true };
    })().finally(() => {
      svc.ensureReadyPromise = null;
    });
    return svc.ensureReadyPromise;
  }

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
    await GmcBgStatusPoller.resolveAvailablePort(svc, token);
    await svc.fetchRemoteStatus(state, runner, project, token);
    return state;
  }

  /** Synchronise le stockage, le badge et les onglets sur changement réel. */
  static async syncLifecycleAndStorage(svc, state, explicitProject) {
    svc.nativeHelper?.closeLifecyclePort?.();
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

  /** Vérifie ponctuellement /status (sans polling permanent). */
  static async checkStatus(
    svc, forceBroadcast = false, explicitProject = null, _softRefresh = false
  ) {
    if (svc.isChecking && explicitProject === null) {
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
        "gmcExtensionEnabled",
      ];
      const prefs = await chrome.storage.local.get(keys);
      const runner = (prefs.savedTestRunner || "").trim();
      const project = typeof explicitProject === "string"
        ? explicitProject.trim()
        : (prefs.activeWorkspaceProject || "").trim();
      const state = await GmcBgStatusPoller.fetchCurrentState(
        svc, runner, project, prefs.watcherApiToken || ""
      );
      state.extensionEnabled = prefs.gmcExtensionEnabled !== false;
      state.port = svc.activePort || svc.DEFAULT_PORT || 18765;
      if (forceBroadcast) {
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

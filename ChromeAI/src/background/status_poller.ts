// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { WatcherActionReply } from "../shared/messages";
import type { WatcherState } from "../shared/storage";
import { getStorage, setStorage } from "../shared/storage";

/** Interface minimale du service de fond piloté par StatusPoller. */
export interface StatusServiceTarget {
  HOST_LOOPBACK: string;
  DEFAULT_PORT: number;
  DEFAULT_TEST_RUNNER: string;
  activePort: number;
  BASE_URL: string;
  lastAliveAt?: number;
  setAlive?(alive: boolean): void;
  lastKnownSignature: string;
  isChecking: boolean;
  activeCheckPromise?: Promise<WatcherState> | null;
  isStopping: boolean;
  ensureReadyPromise: Promise<WatcherActionReply> | null;
  getApiToken(): Promise<string>;
  fetchWithTokenFallback(url: string, options: RequestInit, apiToken: string): Promise<Response>;
  fetchRemoteStatus(state: WatcherState, runner: string, project: string, token: string): Promise<void>;
  updateBadge(isRunning: boolean): void;
  broadcastStateToTabs(state: WatcherState): Promise<void>;
  startWatcher(targetDir?: string, extraArgs?: string, timeoutSec?: number): Promise<WatcherActionReply>;
  checkStatus(forceBroadcast?: boolean, explicitProject?: string | null, skipPortProbe?: boolean): Promise<WatcherState>;
}

/** Construction d'état /status, résolution de port (base..base+5) et réveil à la demande. */
export class StatusPoller {
  static readonly ALIVE_CACHE_MS = 2500;

  /** Déduit la racine du workspace depuis le chemin cible actif. */
  static extractWorkspaceRoot(fullPath: string | null, runnerPath = ""): string | null {
    if (!fullPath || typeof fullPath !== "string") return null;
    const normalized = fullPath.replace(/[\\/]+$/, "");
    const parts = normalized.split(/[\\/]/).filter(Boolean);
    if (parts.length <= 1) return normalized || null;
    const runnerClean = String(runnerPath || "").replace(/\\/g, "/");
    const subMatch = runnerClean.match(/^([^/]+)\/run_tests_clip\.py$/i);
    const tailName = parts.at(-1) || "";
    const matchName = subMatch ? subMatch[1].toLowerCase() : "";
    if (subMatch && tailName.toLowerCase() === matchName) {
      const idx = normalized.lastIndexOf(tailName);
      if (idx > 0) return normalized.slice(0, idx).replace(/[\\/]+$/, "") || null;
    }
    return normalized || null;
  }

  /** Construit l'objet d'état par défaut avant appel à /status. */
  static createDefaultState(activeProject: string, customRunner: string, defaultRunner: string): WatcherState {
    return {
      running: false,
      targetDir: null,
      activeProject,
      pid: null,
      command: null,
      hasRunTestsClip: false,
      hasExporter: false,
      hasBuildPackage: false,
      hasGit: false,
      hasTodo: false,
      hasSyntaxError: false,
      hasPathError: false,
      hasHeaderError: false,
      testRunnerPath: null,
      lastEvent: null,
      recentEvents: [],
      eventTimestamps: {},
      prevFiles: [],
      lockedFiles: [],
      stagedFiles: [],
      processedHeaders: [],
      processedHeaderCounts: {},
      processedSeq: 0,
      configuredTestRunner: customRunner || defaultRunner,
      checkedAt: new Date().toLocaleTimeString(),
    };
  }
  /** Applique les données reçues depuis /status à l'état local. */
  static async applyRemoteStatusData(state: WatcherState, data: Record<string, unknown>, activeProject: string): Promise<void> {
    const toList = (val: unknown): string[] => (Array.isArray(val) ? (val as string[]) : []);
    Object.assign(state, {
      running: true,
      targetDir: String(data.target_dir || ""),
      activeProject: (data.active_project as string) ?? activeProject,
      pid: (data.pid as number) || null,
      command: (data.command as string) || null,
      hasRunTestsClip: Boolean(data.has_run_tests_clip),
      hasExporter: Boolean(data.has_exporter),
      hasBuildPackage: Boolean(data.has_build_package),
      hasGit: Boolean(data.has_git),
      hasTodo: Boolean(data.has_todo),
      hasSyntaxError: Boolean(data.has_syntax_error),
      hasPathError: Boolean(data.has_path_error),
      hasHeaderError: Boolean(data.has_header_error),
      testRunnerPath: (data.test_runner_path as string) || null,
      lastEvent: (data.last_event as string) || null,
      recentEvents: toList(data.recent_events),
      eventTimestamps: (data.event_timestamps as Record<string, string>) || {},
      prevFiles: toList(data.prev_files),
      lockedFiles: toList(data.locked_files),
      stagedFiles: toList(data.staged_files),
      processedHeaders: toList(data.processed_headers),
      processedHeaderCounts: (data.processed_header_counts as Record<string, number>) || {},
      processedSeq: Number(data.processed_seq || 0),
    });
    if (typeof data.configured_test_runner === "string" && data.configured_test_runner) {
      state.configuredTestRunner = data.configured_test_runner;
    }
    const root = StatusPoller.extractWorkspaceRoot(state.targetDir, state.testRunnerPath || state.configuredTestRunner);
    if (root) await setStorage({ savedRootDir: root });
  }

  /** Sonde GET /wakeup sur un port donné ; retourne 'ok', 'free' ou 'conflict'. */
  static async probeWakeupPort(svc: StatusServiceTarget, port: number, token: string): Promise<"ok" | "free" | "conflict"> {
    const baseUrl = `http://${svc.HOST_LOOPBACK}:${port}`;
    try {
      const headers: Record<string, string> = { Connection: "close" };
      if (token) headers["X-Watcher-Token"] = token;
      const signal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(450) : undefined;
      const res = await fetch(`${baseUrl}/wakeup`, { signal, cache: "no-store", headers });
      if (!res || res.status === 503) return "free";
      if (res.status === 401) return "ok";
      if (!res.ok) return "conflict";
      const data = await res.json().catch(() => null);
      if (!data || typeof data !== "object") return "conflict";
      if (typeof data.service === "string" && data.service !== "watch_clipboard") return "conflict";
      const validStatus = data.status === "running" || data.status === "awake" || data.status === "ok";
      return data.service === "watch_clipboard" || validStatus ? "ok" : "conflict";
    } catch {
      return "free";
    }
  }

  /** Trouve en parallèle le port occupé ou le premier libre (base..base+5). */
  static async resolveAvailablePort(svc: StatusServiceTarget, token = ""): Promise<{ port: number; state: "running" | "free" | "conflict" }> {
    const saved = await getStorage(["watcherPort"]);
    const rawBase = Number(saved.watcherPort);
    const basePort = Number.isInteger(rawBase) && rawBase >= 1024 && rawBase <= 65530 ? rawBase : Number(svc.DEFAULT_PORT || 18765);
    const ports = [0, 1, 2, 3, 4, 5].map((off) => basePort + off);
    const verdicts = await Promise.all(ports.map((p) => StatusPoller.probeWakeupPort(svc, p, token)));
    const runIdx = verdicts.indexOf("ok");
    const freeIdx = verdicts.indexOf("free");
    const chosen = runIdx >= 0 ? ports[runIdx] : (freeIdx >= 0 ? ports[freeIdx] : basePort);
    const state = runIdx >= 0 ? "running" : (freeIdx >= 0 ? "free" : "conflict");
    svc.activePort = chosen;
    svc.BASE_URL = `http://${svc.HOST_LOOPBACK}:${chosen}`;
    await setStorage({ activeWatcherPort: chosen });
    return { port: chosen, state };
  }
  /** Garantit que watch_clipboard est réveillé avant une action ou au focus. */
  static async ensureWatcherReady(svc: StatusServiceTarget, autoStart = true): Promise<WatcherActionReply> {
    if (svc.isStopping) return { ok: false, error: "Arrêt du service en cours." };
    const aliveAt = Number(svc.lastAliveAt || 0);
    if (aliveAt > 0 && (Date.now() - aliveAt) < StatusPoller.ALIVE_CACHE_MS && svc.activePort > 0) {
      return { ok: true, port: svc.activePort, wokeUp: false };
    }
    if (svc.ensureReadyPromise) return svc.ensureReadyPromise;
    svc.ensureReadyPromise = StatusPoller.runEnsureWatcherFlow(svc, autoStart).finally(() => {
      svc.ensureReadyPromise = null;
    });
    return svc.ensureReadyPromise;
  }

  /** Exécute la sonde de port et démarre le démon si nécessaire. */
  static async runEnsureWatcherFlow(svc: StatusServiceTarget, autoStart: boolean): Promise<WatcherActionReply> {
    const token = await svc.getApiToken();
    const probed = await StatusPoller.resolveAvailablePort(svc, token);
    if (probed.state === "running") {
      svc.setAlive?.(true);
      return { ok: true, port: probed.port, wokeUp: false };
    }
    if (probed.state === "conflict") return { ok: false, error: `Aucun port libre détecté autour de ${probed.port}.` };
    if (!autoStart) return { ok: false, port: probed.port, error: "Service en veille." };
    const cfg = await getStorage(["customRootDir", "savedRootDir", "savedExtraArgs"]);
    const targetDir = (cfg.customRootDir || cfg.savedRootDir || ".").trim() || ".";
    const baseExtra = (cfg.savedExtraArgs || "").trim();
    const extraArgs = baseExtra.includes("--port") ? baseExtra : `${baseExtra} --port ${probed.port}`.trim();
    const started = await svc.startWatcher(targetDir, extraArgs, 0);
    if (!started?.ok) {
      svc.setAlive?.(false);
      return { ok: false, port: probed.port, error: started?.error || "Impossible de réveiller watch_clipboard.", missingHost: Boolean(started?.missingHost), installCommand: started?.installCommand || "" };
    }
    svc.setAlive?.(true);
    return { ok: true, port: probed.port, wokeUp: true, state: started.state };
  }

  /** Exécute la lecture distante de /status et diffuse les changements. */
  static async runStatusCheck(svc: StatusServiceTarget, forceBroadcast: boolean, explicitProject: string | null, skipPortProbe: boolean): Promise<WatcherState> {
    const prefs = await getStorage(["savedTestRunner", "watcherApiToken", "activeWorkspaceProject", "gmcExtensionEnabled"]);
    const runner = (prefs.savedTestRunner || "").trim();
    const project = typeof explicitProject === "string" ? explicitProject.trim() : (prefs.activeWorkspaceProject || "").trim();
    const state = StatusPoller.createDefaultState(project, runner, svc.DEFAULT_TEST_RUNNER);
    const token = prefs.watcherApiToken || "";
    if (!skipPortProbe) await StatusPoller.resolveAvailablePort(svc, token);
    await svc.fetchRemoteStatus(state, runner, project, token);
    state.extensionEnabled = prefs.gmcExtensionEnabled !== false;
    state.port = svc.activePort || svc.DEFAULT_PORT || 18765;
    if (forceBroadcast) svc.lastKnownSignature = "";
    if (explicitProject === null) {
      await setStorage({ watchClipboardState: state });
      svc.updateBadge(state.running);
    }
    const sig = JSON.stringify([state.running, state.targetDir, state.activeProject, state.pid, state.hasRunTestsClip, state.hasExporter, state.hasBuildPackage, state.hasGit, state.hasTodo, state.hasSyntaxError, state.hasPathError, state.hasHeaderError, state.lastEvent, state.recentEvents, state.eventTimestamps, state.prevFiles, state.lockedFiles, state.stagedFiles, state.processedSeq]);
    if (forceBroadcast || (explicitProject === null && svc.lastKnownSignature !== sig)) {
      if (explicitProject === null) svc.lastKnownSignature = sig;
      await svc.broadcastStateToTabs(state);
    }
    return state;
  }

  /** Vérifie ponctuellement /status en mutualisant les appels concurrents. */
  static checkStatus(svc: StatusServiceTarget, forceBroadcast = false, explicitProject: string | null = null, skipPortProbe = false): Promise<WatcherState> {
    if (explicitProject === null && svc.activeCheckPromise && !forceBroadcast) {
      return svc.activeCheckPromise;
    }
    const run = StatusPoller.runStatusCheck(svc, forceBroadcast, explicitProject, skipPortProbe);
    if (explicitProject !== null) return run;
    svc.isChecking = true;
    const tracked = run.finally(() => {
      svc.isChecking = false;
      if (svc.activeCheckPromise === tracked) svc.activeCheckPromise = null;
    });
    svc.activeCheckPromise = tracked;
    return tracked;
  }

  /** Attend que le watcher atteigne l'état attendu. */
  static async waitForExpectedState(svc: StatusServiceTarget, expectedRunning: boolean, maxWaitMs = 8500): Promise<WatcherState> {
    const deadline = Date.now() + maxWaitMs;
    let state = await svc.checkStatus(true);
    while (state.running !== expectedRunning && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      state = await svc.checkStatus(true);
    }
    return state;
  }
}

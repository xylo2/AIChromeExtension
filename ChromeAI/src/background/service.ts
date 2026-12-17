// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { BaseReply, ExtensionMessage, WatcherActionReply } from "../shared/messages";
import type { WatcherState } from "../shared/storage";
import { getStorage, setStorage } from "../shared/storage";
import { MessageRouter } from "./message_router";
import { NativeHostClient } from "./native_host";
import { StatusPoller } from "./status_poller";
import { TabProjectStore } from "./tab_project_store";

/** Service Worker Manifest V3 pilotant watch_clipboard. */
export class WatcherBackgroundService {
  readonly HOST_LOOPBACK = ["127", "0", "0", "1"].join(".");
  readonly DEFAULT_PORT = 18765;
  readonly ALARM_NAME = "pollWatchClipboardStatus";
  readonly NATIVE_HOST_NAME = "com.watch_clipboard.host";
  readonly DEFAULT_ROOT_DIR = "C:\\git";
  readonly DEFAULT_TEST_RUNNER = "tools/run_tests_clip.py";

  activePort = 18765;
  BASE_URL = "";
  lastAliveAt = 0;
  readonly nativeHelper: NativeHostClient;
  readonly router: MessageRouter;
  readonly tabProjects = new TabProjectStore();
  lastKnownSignature = "";
  isChecking = false;
  activeCheckPromise: Promise<WatcherState> | null = null;
  isStopping = false;
  ensureReadyPromise: Promise<WatcherActionReply> | null = null;

  constructor() {
    this.BASE_URL = `http://${this.HOST_LOOPBACK}:${this.DEFAULT_PORT}`;
    this.nativeHelper = new NativeHostClient(this.NATIVE_HOST_NAME, this.DEFAULT_ROOT_DIR);
    this.router = new MessageRouter(this);
  }

  /** Met à jour l'horodatage de disponibilité confirmée du démon. */
  setAlive(alive: boolean): void {
    this.lastAliveAt = alive ? Date.now() : 0;
  }

  /** Lit le jeton d'authentification HTTP stocké localement. */
  async getApiToken(): Promise<string> {
    const saved = await getStorage(["watcherApiToken"]);
    return saved.watcherApiToken || "";
  }
  /** Lit le sous-dossier projet actif (explicite, par onglet ou global). */
  async getActiveProject(
    explicitProject: string | null = null,
    tabId: number | null = null
  ): Promise<string> {
    if (typeof explicitProject === "string") return explicitProject.trim();
    const tabProj = await this.tabProjects.getTabProject(tabId);
    if (tabProj !== null) return tabProj;
    const saved = await getStorage(["activeWorkspaceProject"]);
    return (saved.activeWorkspaceProject || "").trim();
  }

  /** Ajoute le paramètre ?project=... à une URL locale. */
  appendProjectQuery(endpoint: string, project: string): string {
    const clean = (project || "").trim();
    if (!clean) return endpoint;
    const sep = endpoint.includes("?") ? "&" : "?";
    return `${endpoint}${sep}project=${encodeURIComponent(clean)}`;
  }

  /** Diffuse à chaque onglet IA son état scopé sur son projet actif. */
  async broadcastStateToTabs(state: WatcherState): Promise<void> {
    try {
      const proto = "*:/" + "/";
      const gCom = ["google", "com"].join(".");
      const gFr = ["google", "fr"].join(".");
      const dsRoot = ["deepseek", "com"].join(".");
      const urls = [`${proto}*.${gCom}/*`, `${proto}*.${gFr}/*`, `${proto}${dsRoot}/*`, `${proto}*.${dsRoot}/*`];
      const tabs = await chrome.tabs.query({ url: urls });
      const tabMap = await this.tabProjects.getAll();
      for (const tab of tabs) {
        if (!tab.id) continue;
        const key = String(tab.id);
        const hasPin = Object.prototype.hasOwnProperty.call(tabMap, key);
        const scopedState = hasPin ? { ...state, activeProject: tabMap[key] } : state;
        chrome.tabs.sendMessage(tab.id, { type: "WATCHER_STATE_CHANGED", state: scopedState }).catch(() => {});
      }
    } catch {}
  }

  /** Délègue l'appel HTTP avec resynchronisation du jeton. */
  async fetchWithTokenFallback(url: string, options: RequestInit, apiToken: string): Promise<Response> {
    return this.router.fetchWithTokenFallback(url, options, apiToken);
  }

  /** Met à jour le texte (ON/OFF) et la couleur du badge. */
  updateBadge(isRunning: boolean): void {
    const color = isRunning ? "#16a34a" : "#64748b";
    chrome.action?.setBadgeText?.({ text: isRunning ? "ON" : "" });
    chrome.action?.setBadgeBackgroundColor?.({ color });
  }
  /** Réinitialise l'état persistant au démarrage. */
  async resetColdStartState(): Promise<void> {
    const saved = await getStorage(["gmcExtensionEnabled", "watcherPort"]);
    const port = Number(saved.watcherPort) || this.DEFAULT_PORT;
    this.activePort = port;
    this.BASE_URL = `http://${this.HOST_LOOPBACK}:${port}`;
    this.setAlive(false);
    const cold: WatcherState = {
      running: false,
      extensionEnabled: saved.gmcExtensionEnabled !== false,
      port,
      targetDir: null,
      activeProject: "",
      pid: null,
      checkedAt: "",
    };
    this.lastKnownSignature = "";
    this.updateBadge(false);
    await setStorage({ watchClipboardState: cold });
    await this.broadcastStateToTabs(cold);
  }

  /** Interroge /status sur le serveur local authentifié. */
  async fetchRemoteStatus(state: WatcherState, runner: string, project: string, token: string): Promise<void> {
    const params = [
      runner && `test_runner=${encodeURIComponent(runner)}`,
      project && `project=${encodeURIComponent(project)}`,
    ].filter(Boolean);
    const query = params.length > 0 ? `?${params.join("&")}` : "";
    const opts: RequestInit = { signal: AbortSignal.timeout(4000), cache: "no-store" };
    try {
      const res = await this.fetchWithTokenFallback(`${this.BASE_URL}/status${query}`, opts, token);
      const data = res.ok ? await res.json() : null;
      if (data?.status === "running") {
        this.setAlive(true);
        await StatusPoller.applyRemoteStatusData(state, data, project);
      } else {
        this.setAlive(false);
      }
    } catch {
      this.setAlive(false);
      state.running = false;
    }
  }

  /** Garantit que watch_clipboard est réveillé avant une action. */
  ensureWatcherReady(autoStart = true): Promise<WatcherActionReply> {
    return StatusPoller.ensureWatcherReady(this, autoStart);
  }
  /** Vérifie ponctuellement /status et notifie les onglets si modifié. */
  checkStatus(forceBroadcast = false, explicitProject: string | null = null, skipPortProbe = false): Promise<WatcherState> {
    return StatusPoller.checkStatus(this, forceBroadcast, explicitProject, skipPortProbe);
  }

  /** Attend que le watcher atteigne l'état attendu. */
  waitForExpectedState(expectedRunning: boolean, maxWaitMs = 8500): Promise<WatcherState> {
    return StatusPoller.waitForExpectedState(this, expectedRunning, maxWaitMs);
  }

  /** Démarre watch_clipboard via Native Messaging. */
  startWatcher(targetDir?: string, extraArgs?: string, browserCloseTimeoutSec = 0): Promise<WatcherActionReply> {
    return this.nativeHelper.startWatcherFlow(this, targetDir, extraArgs, browserCloseTimeoutSec);
  }

  /** Arrête le serveur local via POST /shutdown. */
  stopWatcher(): Promise<WatcherActionReply> {
    this.setAlive(false);
    return this.nativeHelper.stopWatcherFlow(this);
  }

  /** Délègue le routage des messages au routeur dédié. */
  handleMessage(
    message: ExtensionMessage,
    sendResponse: (reply: BaseReply) => void,
    tabId: number | null = null
  ): boolean {
    return this.router.handleMessage(message, sendResponse, tabId);
  }

  /** Démarre les écouteurs événementiels du service worker. */
  start(): void {
    const boot = (reinject = false) => {
      this.resetColdStartState();
      chrome.alarms?.clear?.(this.ALARM_NAME);
      if (reinject) this.nativeHelper.reinjectContentScripts();
    };
    chrome.alarms?.clear?.(this.ALARM_NAME);
    chrome.tabs?.onRemoved?.addListener?.((tabId) => {
      void this.tabProjects.removeTab(tabId);
    });
    chrome.runtime.onConnect?.addListener((port) => {
      if (port?.name === "gmc-keepalive") {
        port.onDisconnect?.addListener?.(() => void chrome.runtime?.lastError);
      }
    });
    chrome.runtime.onInstalled.addListener(() => boot(true));
    chrome.runtime.onStartup.addListener(() => boot(false));
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      const tabId = typeof sender?.tab?.id === "number" ? sender.tab.id : null;
      return this.handleMessage(msg as ExtensionMessage, sendResponse, tabId);
    });
  }
}

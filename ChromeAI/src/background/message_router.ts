// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type {
  BaseReply,
  ExtensionMessage,
  WatcherActionReply,
} from "../shared/messages";
import type { WatcherState } from "../shared/storage";
import { getStorage, setStorage } from "../shared/storage";
import type { NativeHostClient } from "./native_host";
import type { TabProjectStore } from "./tab_project_store";

/** Entrée du journal d'activité local du Service Worker. */
export interface LocalActivityEntry {
  ts: string;
  source: string;
  tag: string;
  message: string;
  line: string;
}

/** Contrat attendu du service parent pour le routage HTTP. */
export interface RouterServiceTarget {
  HOST_LOOPBACK: string;
  activePort: number;
  BASE_URL: string;
  setAlive?(alive: boolean): void;
  nativeHelper: NativeHostClient | null;
  tabProjects?: TabProjectStore;
  getApiToken(): Promise<string>;
  getActiveProject(
    explicitProject?: string | null,
    tabId?: number | null
  ): Promise<string>;
  appendProjectQuery(endpoint: string, project: string): string;
  ensureWatcherReady(autoStart?: boolean): Promise<WatcherActionReply>;
  checkStatus(
    forceBroadcast?: boolean,
    explicitProject?: string | null,
    skipPortProbe?: boolean
  ): Promise<WatcherState>;
  broadcastStateToTabs(state: WatcherState): Promise<void>;
  startWatcher(
    targetDir?: string,
    extraArgs?: string,
    timeoutSec?: number
  ): Promise<WatcherActionReply>;
  stopWatcher(): Promise<WatcherActionReply>;
}

/** Routeur HTTP authentifié avec resynchronisation sur HTTP 401. */
export class MessageRouter {
  readonly svc: RouterServiceTarget;
  bgLog: LocalActivityEntry[] = [];

  constructor(service: RouterServiceTarget) {
    this.svc = service;
  }
  /** Ajoute un événement de diagnostic interne (max 80 entrées). */
  pushLocalEvent(tag: string, message: string): void {
    const now = new Date().toTimeString().slice(0, 8);
    const cleanTag = String(tag || "EXT");
    const cleanMsg = String(message || "").trim();
    const line = `${now} [${cleanTag}] ${cleanMsg}`.trim();
    this.bgLog.unshift({
      ts: now,
      source: "extension",
      tag: cleanTag,
      message: cleanMsg,
      line,
    });
    if (this.bgLog.length > 80) this.bgLog.length = 80;
  }

  /** Exécute fetch avec délai maximal sans exception non gérée. */
  async safeFetch(
    url: string,
    options: RequestInit,
    timeoutMs: number
  ): Promise<Response> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      ctrl.abort(new DOMException("Timeout HTTP", "TimeoutError"));
    }, timeoutMs);
    try {
      return await fetch(url, { ...options, signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  /** Indique si l'erreur résulte d'une annulation ou d'un timeout. */
  isAbortLikeError(err: unknown): boolean {
    if (!err || typeof err !== "object") return false;
    const name = String((err as { name?: string }).name || "");
    return name === "AbortError" || name === "TimeoutError";
  }

  /** Resynchronise le jeton API depuis l'hôte natif sur décalage. */
  async resyncApiToken(currentToken: string): Promise<string | null> {
    if (!this.svc.nativeHelper) return null;
    const freshToken = await this.svc.nativeHelper.fetchSessionToken();
    if (freshToken === null) {
      await chrome.storage?.local?.remove?.("watcherApiToken");
      return "";
    }
    if (!freshToken || freshToken === currentToken) return null;
    await setStorage({ watcherApiToken: freshToken });
    return freshToken;
  }
  /** Relaye une requête HTTP en rafraîchissant le jeton sur 401. */
  async fetchWithTokenFallback(
    url: string,
    options: RequestInit,
    apiToken: string,
    timeoutMs = 15000
  ): Promise<Response> {
    const baseHeaders = options?.headers as Record<string, string>;
    const auth: Record<string, string> = apiToken ? { "X-Watcher-Token": apiToken } : {};
    const res = await this.safeFetch(
      url,
      { ...options, headers: { ...baseHeaders, ...auth } },
      timeoutMs
    );
    if (res.status !== 401) return res;
    const nextToken = await this.resyncApiToken(apiToken);
    if (nextToken === null || nextToken === apiToken) return res;
    const retryAuth: Record<string, string> = nextToken
      ? { "X-Watcher-Token": nextToken }
      : {};
    return this.safeFetch(
      url,
      { ...options, headers: { ...baseHeaders, ...retryAuth } },
      timeoutMs
    );
  }

  /** Exécute une requête POST JSON authentifiée après wakeup. */
  async postJson(
    endpoint: string,
    bodyObj: Record<string, unknown>,
    timeoutMs = 15000,
    errFallback = "Erreur serveur."
  ): Promise<WatcherActionReply> {
    const ready = await this.svc.ensureWatcherReady(true);
    if (!ready?.ok) return { ok: false, error: ready?.error || errFallback };
    try {
      const tok = await this.svc.getApiToken();
      const opts: RequestInit = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyObj),
      };
      const res = await this.fetchWithTokenFallback(
        `${this.svc.BASE_URL}${endpoint}`,
        opts,
        tok,
        timeoutMs
      );
      this.svc.setAlive?.(res.ok);
      const data = await res.json();
      return res.ok ? data : { ok: false, error: data.error || errFallback };
    } catch (err) {
      const isAbort = this.isAbortLikeError(err);
      if (!isAbort) this.svc.setAlive?.(false);
      const msg = isAbort
        ? "Délai dépassé."
        : (err instanceof Error ? err.message : errFallback);
      if (!isAbort) this.pushLocalEvent("HTTP_ERR", `${endpoint} : ${msg}`);
      return { ok: false, error: msg };
    }
  }
  /** Exécute une requête GET JSON authentifiée. */
  async getJson(
    endpoint: string,
    timeoutMs = 10000,
    errFallback = "Erreur lecture.",
    wakeUp = true
  ): Promise<WatcherActionReply> {
    const ready = wakeUp ? await this.svc.ensureWatcherReady(true) : { ok: true };
    if (!ready?.ok) return { ok: false, error: ready?.error || errFallback };
    try {
      const tok = await this.svc.getApiToken();
      const res = await this.fetchWithTokenFallback(
        `${this.svc.BASE_URL}${endpoint}`,
        { cache: "no-store" },
        tok,
        timeoutMs
      );
      if (wakeUp) this.svc.setAlive?.(res.ok);
      else if (!res.ok) this.svc.setAlive?.(false);
      const data = await res.json();
      return res.ok ? data : { ok: false, error: data.error || errFallback };
    } catch (err) {
      const isAbort = this.isAbortLikeError(err);
      if (!isAbort) this.svc.setAlive?.(false);
      const msg = isAbort
        ? "Délai dépassé."
        : (err instanceof Error ? err.message : errFallback);
      if (wakeUp && !isAbort) this.pushLocalEvent("HTTP_ERR", `${endpoint} : ${msg}`);
      return { ok: false, error: msg };
    }
  }

  /** Exécute GET JSON en ajoutant le sous-dossier projet actif. */
  async getWithProject(
    endpoint: string,
    explicitProject: string | null = null,
    timeoutMs = 10000,
    tabId: number | null = null
  ): Promise<WatcherActionReply> {
    const proj = await this.svc.getActiveProject(explicitProject, tabId);
    return this.getJson(this.svc.appendProjectQuery(endpoint, proj), timeoutMs);
  }

  /** Exécute POST JSON en injectant le sous-dossier projet actif. */
  async postWithProject(
    endpoint: string,
    bodyObj: Record<string, unknown>,
    timeoutMs = 15000,
    errFallback = "Erreur serveur.",
    explicitProject: string | null = null,
    tabId: number | null = null
  ): Promise<WatcherActionReply> {
    const proj = await this.svc.getActiveProject(explicitProject, tabId);
    const merged = { ...bodyObj };
    if (proj && !merged.project) merged.project = proj;
    return this.postJson(
      this.svc.appendProjectQuery(endpoint, proj),
      merged,
      timeoutMs,
      errFallback
    );
  }
  /** Route un message entrant vers le gestionnaire approprié. */
  handleMessage(
    message: ExtensionMessage,
    sendResponse: (reply: BaseReply) => void,
    tabId: number | null = null
  ): boolean {
    if (!message || typeof message.type !== "string") return false;
    this.dispatch(message, tabId).then(sendResponse);
    return true;
  }

  /** Exécute la logique asynchrone correspondant au type du message. */
  async dispatch(msg: ExtensionMessage, tabId: number | null = null): Promise<WatcherActionReply> {
    const enc = encodeURIComponent;
    const hasExplicit = "project" in msg && typeof msg.project === "string";
    const explicitProj = hasExplicit ? String(msg.project || "").trim() : null;
    if (msg.type === "WAKEUP_WATCHER") {
      if (tabId !== null && explicitProj !== null) {
        await this.svc.tabProjects?.setTabProject(tabId, explicitProj);
      }
      const effProj = await this.svc.getActiveProject(explicitProj, tabId);
      const res = await this.svc.ensureWatcherReady(msg.autoStart !== false);
      const nextState = res.ok
        ? (res.state?.running ? res.state : await this.svc.checkStatus(true, effProj, true))
        : null;
      if (nextState) {
        const cfg = await getStorage(["gmcExtensionEnabled"]);
        nextState.extensionEnabled = cfg.gmcExtensionEnabled !== false;
      }
      return { ...res, state: nextState };
    }
    if (msg.type === "SET_EXTENSION_ENABLED") {
      const enabled = msg.enabled !== false;
      const effProj = await this.svc.getActiveProject(explicitProj, tabId);
      await setStorage({ gmcExtensionEnabled: enabled });
      if (enabled) this.svc.ensureWatcherReady(true).catch(() => {});
      const state = await this.svc.checkStatus(true, effProj);
      if (state) state.extensionEnabled = enabled;
      const cold = { running: false, targetDir: null, activeProject: "", extensionEnabled: enabled };
      await this.svc.broadcastStateToTabs(state || cold);
      return { ok: true, enabled, state };
    }
    if (msg.type === "GET_STATUS") {
      const effProj = await this.svc.getActiveProject(explicitProj, tabId);
      return { ok: true, ...(await this.svc.checkStatus(false, effProj)) };
    }
    if (msg.type === "REFRESH_STATUS") {
      if (tabId !== null && explicitProj !== null) {
        await this.svc.tabProjects?.setTabProject(tabId, explicitProj);
      }
      const effProj = tabId !== null
        ? await this.svc.getActiveProject(explicitProj, tabId)
        : explicitProj;
      const force = msg.forceBroadcast !== false;
      return { ok: true, ...(await this.svc.checkStatus(force, effProj, Boolean(msg.softRefresh))) };
    }
    if (msg.type === "SET_ACTIVE_PROJECT" || msg.type === "SET_PROJECT") {
      const p = String(msg.project || "").trim();
      if (tabId !== null) await this.svc.tabProjects?.setTabProject(tabId, p);
      else await setStorage({ activeWorkspaceProject: p });
      const state = await this.svc.checkStatus(true, p);
      return { ok: true, activeProject: state?.activeProject || p, state };
    }
    if (msg.type === "START_WATCHER") {
      this.pushLocalEvent("START", "Réveil du service demandé");
      return this.svc.startWatcher(msg.targetDir || ".", msg.extraArgs, 0);
    }
    if (msg.type === "STOP_WATCHER") {
      this.pushLocalEvent("STOP", "Arrêt du service demandé");
      return this.svc.stopWatcher();
    }
    if (msg.type === "LOG_LOCAL_EVENT") {
      this.pushLocalEvent(msg.category || "ERR", msg.message || "");
      return { ok: true };
    }
    return this.dispatchSystemOrProject(msg, explicitProj, enc, tabId);
  }
  /** Délègue les routes système et métier projet. */
  async dispatchSystemOrProject(
    msg: ExtensionMessage,
    proj: string | null,
    enc: (v: string) => string,
    tabId: number | null = null
  ): Promise<WatcherActionReply> {
    if (msg.type === "GET_ACTIVITY_LOG") {
      if (msg.clear) {
        this.bgLog = [];
        await this.getJson("/activity-log?clear=1", 5000, "Erreur lecture.", false).catch(() => {});
        return { ok: true, entries: [] };
      }
      const url = msg.systemOnly ? "/activity-log?system_only=1" : "/activity-log";
      const res = await this.getJson(url, 5000, "Erreur lecture.", false);
      const srv = Array.isArray(res.entries) ? (res.entries as LocalActivityEntry[]) : [];
      const merged = [...srv, ...this.bgLog]
        .sort((a, b) => String(a.ts).localeCompare(String(b.ts)))
        .slice(-100);
      return { ok: true, entries: merged };
    }
    if (msg.type === "SAVE_DIAG_CONFIG") {
      const cleanRoot = String(msg.savedRootDir || msg.rootDir || "").trim();
      const rootValue = cleanRoot === "." ? "" : cleanRoot;
      const rawPort = Number(msg.watcherPort);
      const portVal = Number.isInteger(rawPort) && rawPort >= 1024 && rawPort <= 65530 ? rawPort : 18765;
      await setStorage({
        savedTestRunner: String(msg.testRunner || "").trim(),
        savedExtraArgs: String(msg.extraArgs || "").trim(),
        watcherPort: portVal,
        activeWatcherPort: portVal,
        ...(cleanRoot ? { savedRootDir: rootValue, customRootDir: rootValue } : {}),
      });
      this.svc.activePort = portVal;
      this.svc.BASE_URL = `http://${this.svc.HOST_LOOPBACK}:${portVal}`;
      this.svc.setAlive?.(false);
      return { ok: true, state: await this.svc.checkStatus(true) };
    }
    if (msg.type === "LIST_WORKSPACE_PROJECTS") return this.getWithProject("/workspace-projects", proj, 10000, tabId);
    if (msg.type === "READ_SAVED_FILE") return this.getJson(`/read-file?header=${enc(msg.header || "")}`, 5000);
    if (msg.type === "GET_SYNTAX_ERROR") return this.getJson("/last-syntax-error", 5000);
    if (msg.type === "GET_PATH_ERROR") return this.getJson("/last-path-error", 5000);
    if (msg.type === "GET_HEADER_ERROR") return this.getJson("/last-header-error", 5000);
    if (msg.type === "PROCESS_CLIPBOARD_DIRECT") {
      const res = await this.postJson("/process-clipboard", { text: String(msg.text || "") }, 15000, "Erreur écriture directe.");
      if (res?.ok) await this.svc.checkStatus(true, await this.svc.getActiveProject(proj, tabId));
      return res;
    }
    if (msg.type === "RESOLVE_REQUESTED_FILES") {
      const body = { paths: msg.paths || [], include_tests: Boolean(msg.includeTests) };
      return this.postWithProject("/resolve-requested-files", body, 20000, "Erreur récupération fichiers.", proj, tabId);
    }
    if (msg.type === "GET_PROMPT_TEMPLATES") return this.getWithProject("/prompt-templates", proj, 10000, tabId);
    if (msg.type === "GET_FILE_PREV_DIFF") return this.getJson(`/diff-file-prev?file=${enc(msg.file || "")}`, 5000);
    if (msg.type === "RESTORE_FILE_PREV") return this.postJson("/restore-file-prev", { file: msg.file || "" }, 8000, "Restauration KO.");
    if (msg.type === "TOGGLE_FILE_LOCK") return this.postJson("/toggle-file-lock", { file: msg.file || "" }, 8000, "Verrouillage KO.");
    if (msg.type === "RESET_FILE_EVENT") return this.postJson("/reset-file-event", { subject: msg.subject || "" }, 8000, "Reset KO.");
    if (msg.type === "IGNORE_FILE_EVENT") return this.postJson("/ignore-file-event", { subject: msg.subject || "" }, 8000, "Ignorer KO.");
    if (msg.type === "GET_TODO_FILE") return this.getWithProject(msg.file ? `/todo-file?file=${enc(msg.file)}` : "/todo-file", proj, 10000, tabId);
    if (msg.type === "SAVE_TODO_FILE") return this.postWithProject("/todo-file", { content: msg.content || "", file: msg.file || "" }, 10000, "Erreur sauvegarde TODO.", proj, tabId);
    if (msg.type === "BUILD_PACKAGE") return this.postWithProject("/build-package", {}, 185000, "Erreur build_package.py", proj, tabId);
    if (msg.type === "START_BUILD_PACKAGE") return this.postWithProject("/build-package-start", {}, 10000, "Démarrage build KO.", proj, tabId);
    if (msg.type === "POLL_BUILD_STREAM") return this.getJson(this.svc.appendProjectQuery(`/build-stream?offset=${Number(msg.offset || 0)}`, await this.svc.getActiveProject(proj, tabId)), 5000, "Flux KO.");
    if (msg.type === "STOP_BUILD_PACKAGE") return this.postWithProject("/build-package-stop", {}, 8000, "Arrêt build KO.", proj, tabId);
    if (msg.type === "EXPORT_FOLDERS") return this.getWithProject("/export-folders", proj, 10000, tabId);
    if (msg.type === "EXPORT_PREVIEW") {
      const sub = Array.isArray(msg.subpaths) ? msg.subpaths : [];
      const q = [sub.length && `subpaths=${enc(sub.join(","))}`, Array.isArray(msg.extras) && `extras=${enc(msg.extras.join(","))}`].filter(Boolean);
      return this.getWithProject(`/export-preview${q.length ? `?${q.join("&")}` : ""}`, proj, 10000, tabId);
    }
    if (msg.type === "EXPORT_PROJECT") {
      const body = { mode: msg.mode || "full", subpaths: msg.subpaths || [], ...(Array.isArray(msg.extras) ? { extras: msg.extras } : {}) };
      return this.postWithProject("/export-project", body, 65000, "Erreur export.", proj, tabId);
    }
    if (msg.type === "GET_TEST_RUNNER_ARGS") {
      const s = await getStorage(["savedTestRunner"]);
      const r = String(s.savedTestRunner || "").trim();
      return this.getWithProject(`/test-runner-args${r ? `?test_runner=${enc(r)}` : ""}`, proj, 10000, tabId);
    }
    if (msg.type === "GIT_STATUS") return this.getWithProject("/git-status", proj, 10000, tabId);
    if (msg.type === "GIT_DIFF_SELECTED") return this.postWithProject("/git-diff", { files: msg.files || [] }, 25000, "Erreur diff.", proj, tabId);
    if (msg.type === "GIT_COMMIT_CONTEXT") return this.postWithProject("/git-commit-context", { files: msg.files || [] }, 25000, "Erreur contexte commit.", proj, tabId);
    if (msg.type === "GIT_REPAIR_AND_READ") return this.postWithProject("/git-repair-and-read", { files: msg.files || [] }, 20000, "Erreur réparation URLs.", proj, tabId);
    if (msg.type === "GIT_COMMIT") return this.postWithProject("/git-commit", { action: "commit", message: msg.message || "", files: msg.files || [] }, 30000, "Erreur commit.", proj, tabId);
    if (msg.type === "POLL_TEST_STREAM") return this.getJson(this.svc.appendProjectQuery(`/test-stream?offset=${Number(msg.offset || 0)}`, await this.svc.getActiveProject(proj, tabId)), 5000, "Flux KO.");
    if (msg.type === "STOP_PROJECT_TESTS") return this.postWithProject("/run-tests-stop", {}, 8000, "Arrêt tests KO.", proj, tabId);
    if (msg.type === "RUN_PROJECT_TESTS" || msg.type === "START_PROJECT_TESTS") {
      const s = await getStorage(["savedTestRunner", "savedExtraArgs"]);
      const body = { project: await this.svc.getActiveProject(proj, tabId), test_runner: String(s.savedTestRunner || "").trim(), extra_args: msg.extraArgs || [], failed_tests: msg.failedTests || [], saved_extra_args: String(s.savedExtraArgs || "").trim() };
      const ep = msg.type === "START_PROJECT_TESTS" ? "/run-tests-start" : "/run-tests";
      return this.postWithProject(ep, body, msg.type === "START_PROJECT_TESTS" ? 15000 : 120000, "Échec exécution tests.", proj, tabId);
    }
    if (msg.type === "GIT_PUSH") return this.postWithProject("/git-push", { remote: msg.remote || "origin", branch: msg.branch || "HEAD" }, 65000, "Erreur git push.", proj, tabId);
    if (msg.type === "JOURNAL_ENTRY") return this.postWithProject("/journal-entry", { entry: msg.entry || "" }, 15000, "Erreur insertion journal.", proj, tabId);
    return { ok: false, error: "Route inconnue." };
  }
}

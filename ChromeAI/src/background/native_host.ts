// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { WatcherActionReply } from "../shared/messages";
import type { WatcherState } from "../shared/storage";
import { getStorage, setStorage } from "../shared/storage";
import { TabReinjector } from "./tab_reinjector";

/** Contrat minimal attendu du service de fond pour le réveil/arrêt. */
export interface WatcherLifecycleTarget {
  HOST_LOOPBACK?: string;
  activePort?: number;
  BASE_URL: string;
  setAlive?(alive: boolean): void;
  isStopping: boolean;
  getApiToken(): Promise<string>;
  checkStatus(forceBroadcast?: boolean): Promise<WatcherState>;
  waitForExpectedState(
    expectedRunning: boolean,
    maxWaitMs?: number
  ): Promise<WatcherState>;
  fetchWithTokenFallback(
    url: string,
    options: RequestInit,
    apiToken: string
  ): Promise<Response>;
}

/** Client Native Messaging gérant le réveil, l'arrêt et le jeton de session. */
export class NativeHostClient {
  readonly NATIVE_HOST_NAME: string;
  readonly DEFAULT_ROOT_DIR: string;
  private activeStartPromise: Promise<WatcherActionReply> | null = null;

  constructor(nativeHostName: string, defaultRootDir: string) {
    this.NATIVE_HOST_NAME = nativeHostName;
    this.DEFAULT_ROOT_DIR = defaultRootDir;
  }

  /** Détecte les erreurs indiquant que le manifeste hôte n'est pas enregistré. */
  isMissingHostError(errorMessage: string): boolean {
    const lower = (errorMessage || "").toLowerCase();
    return [
      "native messaging host not found",
      "forbidden",
      "host has exited",
      "communicating with the native messaging host",
    ].some((k) => lower.includes(k));
  }

  /** Génère un jeton aléatoire de 48 caractères hexadécimaux. */
  generateSessionToken(): string {
    const bytes = new Uint8Array(24);
    if (globalThis.crypto?.getRandomValues) {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  /** Construit la commande PowerShell d'enregistrement de l'hôte natif. */
  buildInstallCommand(rawRootDir?: string): string {
    const cleanRoot = String(rawRootDir || this.DEFAULT_ROOT_DIR)
      .trim()
      .replace(/[\\/]+$/, "")
      .replace(/[\\/]tools$/i, "");
    const baseRoot = cleanRoot || this.DEFAULT_ROOT_DIR;
    const script = `${baseRoot}\\tools\\watch_clipboard\\install_native_host.py`;
    return `python "${script}" ${chrome.runtime.id}`;
  }

  /** Récupère le jeton de session actif auprès de l'hôte natif local. */
  fetchSessionToken(): Promise<string | null> {
    return new Promise((resolve) => {
      if (typeof chrome?.runtime?.sendNativeMessage !== "function") {
        resolve(null);
        return;
      }
      try {
        chrome.runtime.sendNativeMessage(
          this.NATIVE_HOST_NAME,
          { action: "get_token" },
          (response: { ok?: boolean; api_token?: string } | undefined) => {
            if (chrome.runtime.lastError || !response?.ok) {
              resolve(null);
              return;
            }
            const tok = typeof response.api_token === "string"
              ? response.api_token.trim()
              : "";
            resolve(tok);
          }
        );
      } catch {
        resolve(null);
      }
    });
  }

  /** Envoie la commande de démarrage de watch_clipboard à l'hôte natif. */
  sendStartNativeMessage(
    targetDir: string,
    extraArgs: string,
    apiToken: string,
    browserCloseTimeoutSec: number | null = null
  ): Promise<WatcherActionReply> {
    return new Promise((resolve) => {
      if (typeof chrome?.runtime?.sendNativeMessage !== "function") {
        resolve({
          ok: false,
          error: "API Native Messaging indisponible.",
          missingHost: true,
          installCommand: this.buildInstallCommand(this.DEFAULT_ROOT_DIR),
        });
        return;
      }
      const payload: Record<string, unknown> = {
        action: "start",
        target_dir: targetDir || ".",
        extra_args: extraArgs || "",
        api_token: apiToken,
        allowed_origin: `chrome-extension://${chrome.runtime.id}`,
      };
      if (Number.isFinite(Number(browserCloseTimeoutSec))) {
        payload.browser_close_timeout_sec = Number(browserCloseTimeoutSec);
      }
      chrome.runtime.sendNativeMessage(
        this.NATIVE_HOST_NAME,
        payload,
        async (response: { ok?: boolean; stderr?: string } | undefined) => {
          if (chrome.runtime.lastError) {
            const errMsg =
              chrome.runtime.lastError.message || "Erreur Native Messaging";
            const stored = await getStorage(["savedRootDir"]);
            resolve({
              ok: false,
              error: errMsg,
              missingHost: this.isMissingHostError(errMsg),
              installCommand: this.buildInstallCommand(stored.savedRootDir),
            });
            return;
          }
          resolve({ ok: Boolean(response?.ok), response });
        }
      );
    });
  }
  /** Démarre watch_clipboard via Native Messaging et attend son ouverture. */
  startWatcherFlow(
    svc: WatcherLifecycleTarget,
    targetDir?: string,
    extraArgs?: string,
    explicitTimeoutSec: number | null = null
  ): Promise<WatcherActionReply> {
    if (this.activeStartPromise) return this.activeStartPromise;
    const cleanTarget = String(targetDir || "").trim() || ".";
    this.activeStartPromise = (async (): Promise<WatcherActionReply> => {
      const current = await svc.checkStatus(false);
      if (current?.running) {
        return { ok: true, alreadyRunning: true, state: current };
      }
      const apiToken = this.generateSessionToken();
      await setStorage({ watcherApiToken: apiToken });
      const res = await this.sendStartNativeMessage(
        cleanTarget,
        extraArgs || "",
        apiToken,
        explicitTimeoutSec ?? 0
      );
      if (!res.ok) {
        await chrome.storage?.local?.remove?.("watcherApiToken");
        return res;
      }
      const finalState = await svc.waitForExpectedState(true, 8500);
      if (finalState?.running) {
        await setStorage({ watcherApiToken: apiToken });
        return { ok: true, response: res.response, state: finalState };
      }
      const respObj = res.response as { stderr?: string } | undefined;
      const stderrHint = String(respObj?.stderr || "").trim();
      return {
        ok: false,
        error: stderrHint
          ? `Échec réveil watcher : ${stderrHint}`
          : "Le démon a démarré mais le serveur HTTP local ne répond pas.",
        response: res.response,
        state: finalState,
      };
    })().finally(() => {
      this.activeStartPromise = null;
    });
    return this.activeStartPromise;
  }
  /** Arrête le serveur local watch_clipboard via POST /shutdown. */
  async stopWatcherFlow(
    svc: WatcherLifecycleTarget
  ): Promise<WatcherActionReply> {
    svc.isStopping = true;
    svc.setAlive?.(false);
    let stopError = "";
    try {
      const tok = await svc.getApiToken();
      const stored = await getStorage(["activeWatcherPort", "watcherPort"]);
      const port = Number(svc.activePort || stored.activeWatcherPort || stored.watcherPort) || 18765;
      const host = svc.HOST_LOOPBACK || ["127", "0", "0", "1"].join(".");
      const baseUrl = svc.BASE_URL || `http://${host}:${port}`;
      const res = await svc.fetchWithTokenFallback(
        `${baseUrl}/shutdown`,
        { method: "POST" },
        tok
      );
      if (res && !res.ok && res.status !== 404) {
        stopError = `HTTP ${res.status} lors de l'arrêt.`;
      }
    } catch (err) {
      stopError = err instanceof Error ? err.message : "Serveur local injoignable.";
    }
    await chrome.storage?.local?.remove?.("watcherApiToken");
    const finalState = await svc.waitForExpectedState(false, 4500);
    svc.setAlive?.(false);
    svc.isStopping = false;
    if (finalState?.running) {
      return {
        ...finalState,
        ok: false,
        error: stopError || "Le processus watch_clipboard est toujours actif.",
      };
    }
    return { ...finalState, ok: true };
  }

  /** Réinjecte le bundle sur tous les onglets IA ouverts. */
  async reinjectContentScripts(): Promise<void> {
    await TabReinjector.reinjectAll();
  }
}

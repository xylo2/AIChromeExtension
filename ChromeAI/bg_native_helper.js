// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Assistant Native Messaging, démarrage/arrêt du watcher et port cycle de vie.
 */
class BgNativeHelper {
  /** Initialise le nom de l'hôte natif, la racine et le port persistant. */
  constructor(nativeHostName, defaultRootDir) {
    this.NATIVE_HOST_NAME = nativeHostName;
    this.DEFAULT_ROOT_DIR = defaultRootDir;
    this.lifecyclePort = null;
    this.shouldKeepLifecyclePort = false;
    this.lifecycleReconnectTimer = null;
    this.activeStartPromise = null;
  }

  /** Détecte les erreurs indiquant que le manifeste n'est pas enregistré. */
  isMissingHostError(errorMessage) {
    const lower = (errorMessage || "").toLowerCase();
    const markers = [
      "native messaging host not found",
      "forbidden",
      "host has exited",
      "communicating with the native messaging host"
    ];
    return markers.some((k) => lower.includes(k));
  }

  /** Génère un jeton aléatoire cryptographique de 48 caractères hex. */
  generateSessionToken() {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  /** Ouvre un port Native Messaging persistant tant que le watcher est actif. */
  ensureLifecyclePort() {
    this.shouldKeepLifecyclePort = true;
    if (this.lifecyclePort || !chrome.runtime?.connectNative) return;
    try {
      const port = chrome.runtime.connectNative(this.NATIVE_HOST_NAME);
      this.lifecyclePort = port;
      port.onDisconnect?.addListener(() => {
        const lastErr = chrome.runtime?.lastError?.message || "";
        if (this.lifecyclePort === port) this.lifecyclePort = null;
        if (this.isMissingHostError(lastErr)) {
          this.shouldKeepLifecyclePort = false;
          return;
        }
        if (!this.shouldKeepLifecyclePort || this.lifecycleReconnectTimer) {
          return;
        }
        this.lifecycleReconnectTimer = setTimeout(() => {
          this.lifecycleReconnectTimer = null;
          if (this.shouldKeepLifecyclePort && !this.lifecyclePort) {
            this.ensureLifecyclePort();
          }
        }, 4500);
      });
      port.postMessage?.({
        action: "watch_lifecycle",
        port: 18765,
        grace_sec: 5.0
      });
    } catch (_err) {
      this.lifecyclePort = null;
    }
  }
  /** Ferme proprement le port persistant de cycle de vie. */
  closeLifecyclePort() {
    this.shouldKeepLifecyclePort = false;
    if (this.lifecycleReconnectTimer) {
      clearTimeout(this.lifecycleReconnectTimer);
      this.lifecycleReconnectTimer = null;
    }
    if (this.lifecyclePort) {
      try {
        this.lifecyclePort.disconnect();
      } catch (_err) {}
      this.lifecyclePort = null;
    }
  }

  /** Récupère le jeton de session actif auprès de l'hôte natif local. */
  fetchSessionToken() {
    return new Promise((resolve) => {
      if (!chrome.runtime?.sendNativeMessage) {
        resolve(null);
        return;
      }
      try {
        const msg = { action: "get_token" };
        chrome.runtime.sendNativeMessage(
          this.NATIVE_HOST_NAME,
          msg,
          (response) => {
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
      } catch (_err) {
        resolve(null);
      }
    });
  }

  /** Liste les sous-dossiers projets présents sous rootDir via Native Messaging. */
  listWorkspaceFolders(rootDir) {
    return new Promise((resolve) => {
      if (!chrome.runtime?.sendNativeMessage) {
        resolve({
          ok: false,
          folders: [],
          error: "API Native Messaging indisponible."
        });
        return;
      }
      try {
        const msg = { action: "list_folders", root_dir: rootDir || "" };
        chrome.runtime.sendNativeMessage(
          this.NATIVE_HOST_NAME,
          msg,
          (response) => {
            if (chrome.runtime.lastError) {
              const errMsg = chrome.runtime.lastError.message
                || "Erreur Native Messaging";
              resolve({
                ok: false,
                folders: [],
                error: errMsg,
                missingHost: this.isMissingHostError(errMsg)
              });
              return;
            }
            resolve({
              ok: Boolean(response?.ok),
              folders: Array.isArray(response?.folders) ? response.folders : [],
              rootDir: response?.root_dir || rootDir || "",
              error: response?.error || ""
            });
          }
        );
      } catch (err) {
        resolve({
          ok: false,
          folders: [],
          error: err?.message || "Erreur lecture dossiers."
        });
      }
    });
  }
  /** Construit la commande PowerShell sans dupliquer le dossier tools. */
  buildInstallCommand(rawRootDir) {
    const cleanRoot = String(rawRootDir || this.DEFAULT_ROOT_DIR)
      .trim()
      .replace(/[\\/]+$/, "")
      .replace(/[\\/]tools$/i, "");
    const baseRoot = cleanRoot || this.DEFAULT_ROOT_DIR;
    const script = `${baseRoot}\\tools\\watch_clipboard\\install_native_host.py`;
    return `python "${script}" ${chrome.runtime.id}`;
  }

  /** Envoie la commande de démarrage de watch_clipboard à l'hôte natif. */
  sendStartNativeMessage(
    targetDir,
    extraArgs,
    apiToken,
    onDone,
    browserCloseTimeoutSec = null
  ) {
    const hasTimeout = Number.isFinite(Number(browserCloseTimeoutSec));
    const timeoutEntry = hasTimeout
      ? { browser_close_timeout_sec: Number(browserCloseTimeoutSec) }
      : {};
    const payload = {
      action: "start",
      target_dir: targetDir || ".",
      extra_args: extraArgs || "",
      api_token: apiToken,
      allowed_origin: `chrome-extension://${chrome.runtime.id}`,
      ...timeoutEntry
    };
    chrome.runtime.sendNativeMessage(
      this.NATIVE_HOST_NAME,
      payload,
      async (response) => {
        if (chrome.runtime.lastError) {
          const errMsg = chrome.runtime.lastError.message
            || "Erreur Native Messaging";
          const stored = await chrome.storage.local.get("savedRootDir");
          onDone({
            ok: false,
            error: errMsg,
            missingHost: this.isMissingHostError(errMsg),
            installCommand: this.buildInstallCommand(stored.savedRootDir)
          });
          return;
        }
        onDone({ ok: Boolean(response?.ok), response });
      }
    );
  }

  /** Démarre watch_clipboard via Native Messaging et attend son ouverture. */
  startWatcherFlow(svc, targetDir, extraArgs, explicitTimeoutSec = null) {
    if (this.activeStartPromise) return this.activeStartPromise;
    const cleanTarget = String(targetDir || "").trim() || ".";
    this.activeStartPromise = (async () => {
      try {
        const current = await svc.checkStatus(false);
        if (current?.running) {
          return { ok: true, alreadyRunning: true, state: current };
        }
        const stored = await chrome.storage.local.get("browserCloseTimeoutSec");
        const timeoutSec = explicitTimeoutSec
          ?? Number(stored?.browserCloseTimeoutSec ?? 60);
        const apiToken = this.generateSessionToken();
        await chrome.storage.local.set({ watcherApiToken: apiToken });
        return await new Promise((resolve) => {
          this.sendStartNativeMessage(
            cleanTarget,
            extraArgs,
            apiToken,
            async (res) => {
              if (!res.ok) {
                await chrome.storage.local.remove("watcherApiToken");
                resolve(res);
                return;
              }
              const finalState = await svc.waitForExpectedState(true, 8500);
              if (finalState?.running) {
                await chrome.storage.local.set({ watcherApiToken: apiToken });
                resolve({ ok: true, response: res.response, state: finalState });
                return;
              }
              const stderrHint = String(res.response?.stderr || "").trim();
              const errMsg = stderrHint
                ? `Échec démarrage watcher : ${stderrHint}`
                : "Le démon a démarré mais le serveur HTTP "
                  + "127.0.0.1:18765 ne répond pas.";
              resolve({
                ok: false,
                error: errMsg,
                response: res.response,
                state: finalState
              });
            },
            timeoutSec
          );
        });
      } finally {
        this.activeStartPromise = null;
      }
    })();
    return this.activeStartPromise;
  }

  /** Arrête le serveur local watch_clipboard via POST /shutdown. */
  async stopWatcherFlow(svc) {
    svc.isStopping = true;
    this.closeLifecyclePort();
    let stopError = "";
    try {
      const tok = await svc.getApiToken();
      const res = await svc.fetchWithTokenFallback(
        svc.BASE_URL + "/shutdown",
        { method: "POST", signal: AbortSignal.timeout(2500) },
        tok
      );
      if (res && !res.ok && res.status !== 404) {
        stopError = "HTTP " + res.status + " lors de l'arrêt.";
      }
    } catch (err) {
      stopError = err?.message || "Serveur local injoignable.";
    }
    svc.consecutiveStatusFailures = svc.MAX_CONSECUTIVE_STATUS_FAILURES;
    svc.lastOnlineState = null;
    await chrome.storage.local.remove("watcherApiToken");
    const finalState = await svc.waitForExpectedState(false, 2500);
    svc.isStopping = false;
    return finalState?.running
      ? {
        ...finalState,
        ok: false,
        error: stopError || "Le processus watch_clipboard est toujours actif."
      }
      : { ...finalState, ok: true };
  }

  /** Délègue la réinjection des content scripts à GmcBgTabReinjector. */
  async reinjectContentScripts() {
    if (globalThis.GmcBgTabReinjector) {
      await globalThis.GmcBgTabReinjector.reinjectAll();
    }
  }
}
globalThis.GmcBgNativeHelper = BgNativeHelper;

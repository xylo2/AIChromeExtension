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
      "communicating with the native messaging host",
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
    if (this.lifecyclePort || !chrome.runtime?.connectNative) {
      return;
    }
    try {
      const port = chrome.runtime.connectNative(this.NATIVE_HOST_NAME);
      this.lifecyclePort = port;
      port.onDisconnect?.addListener(() => {
        const lastErr = chrome.runtime?.lastError?.message || "";
        if (this.lifecyclePort === port) {
          this.lifecyclePort = null;
        }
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
        grace_sec: 5.0,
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
        chrome.runtime.sendNativeMessage(
          this.NATIVE_HOST_NAME,
          { action: "get_token" },
          (response) => {
            if (chrome.runtime.lastError || !response?.ok) {
              resolve(null);
              return;
            }
            const tok =
              typeof response.api_token === "string"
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
          error: "API Native Messaging indisponible.",
        });
        return;
      }
      try {
        chrome.runtime.sendNativeMessage(
          this.NATIVE_HOST_NAME,
          { action: "list_folders", root_dir: rootDir || "" },
          (response) => {
            if (chrome.runtime.lastError) {
              const errMsg =
                chrome.runtime.lastError.message || "Erreur Native Messaging";
              resolve({
                ok: false,
                folders: [],
                error: errMsg,
                missingHost: this.isMissingHostError(errMsg),
              });
              return;
            }
            resolve({
              ok: Boolean(response?.ok),
              folders: Array.isArray(response?.folders) ? response.folders : [],
              rootDir: response?.root_dir || rootDir || "",
              error: response?.error || "",
            });
          }
        );
      } catch (err) {
        resolve({
          ok: false,
          folders: [],
          error: err?.message || "Erreur lecture dossiers.",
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
    const payload = {
      action: "start",
      target_dir: targetDir || ".",
      extra_args: extraArgs || "",
      api_token: apiToken,
      allowed_origin: `chrome-extension://${chrome.runtime.id}`,
    };
    if (hasTimeout) {
      payload.browser_close_timeout_sec = Number(browserCloseTimeoutSec);
    }
    chrome.runtime.sendNativeMessage(
      this.NATIVE_HOST_NAME,
      payload,
      async (response) => {
        if (chrome.runtime.lastError) {
          const errMsg =
            chrome.runtime.lastError.message || "Erreur Native Messaging";
          const stored = await chrome.storage.local.get("savedRootDir");
          onDone({
            ok: false,
            error: errMsg,
            missingHost: this.isMissingHostError(errMsg),
            installCommand: this.buildInstallCommand(stored.savedRootDir),
          });
          return;
        }
        onDone({ ok: Boolean(response?.ok), response });
      }
    );
  }

  /** Démarre watch_clipboard via Native Messaging et attend son ouverture. */
  startWatcherFlow(svc, targetDir, extraArgs, explicitTimeoutSec = null) {
    if (this.activeStartPromise) {
      return this.activeStartPromise;
    }
    const cleanTarget = String(targetDir || "").trim() || ".";
    if (globalThis.GmcBgNativeFlow) {
      this.activeStartPromise = globalThis.GmcBgNativeFlow.executeStartSequence(
        this, svc, cleanTarget, extraArgs, explicitTimeoutSec
      ).finally(() => {
        this.activeStartPromise = null;
      });
      return this.activeStartPromise;
    }
    const tok = this.generateSessionToken();
    return new Promise((resolve) => {
      this.sendStartNativeMessage(cleanTarget, extraArgs, tok, resolve, explicitTimeoutSec);
    });
  }

  /** Arrête le serveur local watch_clipboard via POST /shutdown. */
  async stopWatcherFlow(svc) {
    if (globalThis.GmcBgNativeFlow) {
      return globalThis.GmcBgNativeFlow.stopWatcherFlow(this, svc);
    }
    this.closeLifecyclePort();
    await chrome.storage.local.remove("watcherApiToken");
    return svc.waitForExpectedState(false, 2500);
  }

  /** Délègue la réinjection des content scripts à GmcBgTabReinjector. */
  async reinjectContentScripts() {
    if (globalThis.GmcBgTabReinjector) {
      await globalThis.GmcBgTabReinjector.reinjectAll();
    }
  }
}

globalThis.GmcBgNativeHelper = BgNativeHelper;

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Assistant Native Messaging, démarrage/arrêt du watcher, cycle de vie
 * et réinjection contrôlée des content scripts.
 */
class BgNativeHelper {
  /** Initialise le nom de l'hôte natif, le répertoire racine et l'état du port persistant. */
  constructor(nativeHostName, defaultRootDir) {
    this.NATIVE_HOST_NAME = nativeHostName;
    this.DEFAULT_ROOT_DIR = defaultRootDir;
    this.lifecyclePort = null;
    this.shouldKeepLifecyclePort = false;
    this.lifecycleReconnectTimer = null;
    this.activeStartPromise = null;
  }

  /** Détecte les erreurs indiquant que le manifeste Native Messaging n'est pas enregistré. */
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

  /** Génère un jeton aléatoire cryptographique de 48 caractères hexadécimaux. */
  generateSessionToken() {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  /** Ouvre un port Native Messaging persistant pour signaler l'état de l'extension. */
  ensureLifecyclePort() {
    this.shouldKeepLifecyclePort = true;
    if (this.lifecyclePort || !chrome.runtime?.connectNative) return;
    try {
      const port = chrome.runtime.connectNative(this.NATIVE_HOST_NAME);
      this.lifecyclePort = port;
      port.onDisconnect?.addListener(() => {
        if (this.lifecyclePort === port) this.lifecyclePort = null;
        if (!this.shouldKeepLifecyclePort) return;
        if (this.lifecycleReconnectTimer) clearTimeout(this.lifecycleReconnectTimer);
        this.lifecycleReconnectTimer = setTimeout(() => {
          this.lifecycleReconnectTimer = null;
          if (this.shouldKeepLifecyclePort) this.ensureLifecyclePort();
        }, 1200);
      });
      port.postMessage?.({ action: "watch_lifecycle", port: 18765, grace_sec: 5.0 });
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
      } catch (_err) {
        // Port déjà déconnecté
      }
      this.lifecyclePort = null;
    }
  }

  /** Récupère le jeton de session actif auprès de l'hôte natif local. */
  fetchSessionToken() {
    return new Promise((resolve) => {
      if (!chrome.runtime?.sendNativeMessage) { resolve(null); return; }
      try {
        chrome.runtime.sendNativeMessage(this.NATIVE_HOST_NAME, { action: "get_token" }, (response) => {
          if (chrome.runtime.lastError || !response?.ok) { resolve(null); return; }
          resolve(typeof response.api_token === "string" ? response.api_token.trim() : "");
        });
      } catch (_err) {
        resolve(null);
      }
    });
  }

  /** Liste les sous-dossiers projets présents sous rootDir via Native Messaging. */
  listWorkspaceFolders(rootDir) {
    return new Promise((resolve) => {
      if (!chrome.runtime?.sendNativeMessage) {
        resolve({ ok: false, folders: [], error: "API Native Messaging indisponible." });
        return;
      }
      try {
        chrome.runtime.sendNativeMessage(
          this.NATIVE_HOST_NAME,
          { action: "list_folders", root_dir: rootDir || "" },
          (response) => {
            if (chrome.runtime.lastError) {
              const errMsg = chrome.runtime.lastError.message || "Erreur Native Messaging";
              resolve({ ok: false, folders: [], error: errMsg, missingHost: this.isMissingHostError(errMsg) });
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
        resolve({ ok: false, folders: [], error: err?.message || "Erreur lecture dossiers." });
      }
    });
  }

  /** Envoie la commande de démarrage de watch_clipboard à l'hôte natif. */
  sendStartNativeMessage(targetDir, extraArgs, apiToken, onDone, browserCloseTimeoutSec = null) {
    const payload = {
      action: "start",
      target_dir: targetDir || ".",
      extra_args: extraArgs || "",
      api_token: apiToken,
      allowed_origin: `chrome-extension://${chrome.runtime.id}`,
      ...(Number.isFinite(Number(browserCloseTimeoutSec)) ? { browser_close_timeout_sec: Number(browserCloseTimeoutSec) } : {})
    };
    chrome.runtime.sendNativeMessage(this.NATIVE_HOST_NAME, payload, async (response) => {
      if (chrome.runtime.lastError) {
        const errMsg = chrome.runtime.lastError.message || "Erreur Native Messaging";
        const stored = await chrome.storage.local.get("savedRootDir");
        const rootDir = (stored.savedRootDir || this.DEFAULT_ROOT_DIR).replace(/[\\/]+$/, "");
        onDone({
          ok: false,
          error: errMsg,
          missingHost: this.isMissingHostError(errMsg),
          installCommand: `python "${rootDir}\\tools\\watch_clipboard\\install_native_host.py" ${chrome.runtime.id}`
        });
        return;
      }
      onDone({ ok: Boolean(response?.ok), response });
    });
  }

  /** Démarre watch_clipboard via Native Messaging et attend son ouverture HTTP. */
  startWatcherFlow(svc, targetDir, extraArgs, explicitTimeoutSec = null) {
    if (this.activeStartPromise) return this.activeStartPromise;
    const cleanTarget = String(targetDir || "").trim() || ".";
    this.activeStartPromise = (async () => {
      try {
        const current = await svc.checkStatus(false);
        if (current?.running) return { ok: true, alreadyRunning: true, state: current };
        const stored = await chrome.storage.local.get("browserCloseTimeoutSec");
        const timeoutSec = explicitTimeoutSec !== null && explicitTimeoutSec !== undefined
          ? Number(explicitTimeoutSec)
          : Number(stored?.browserCloseTimeoutSec ?? 60);
        const apiToken = this.generateSessionToken();
        await chrome.storage.local.set({ watcherApiToken: apiToken });
        return await new Promise((resolve) => {
          this.sendStartNativeMessage(cleanTarget, extraArgs, apiToken, async (res) => {
            if (!res.ok) { await chrome.storage.local.remove("watcherApiToken"); resolve(res); return; }
            const finalState = await svc.waitForExpectedState(true, 8500);
            if (finalState?.running) { await chrome.storage.local.set({ watcherApiToken: apiToken }); resolve({ ok: true, response: res.response, state: finalState }); return; }
            const stderrHint = String(res.response?.stderr || "").trim();
            const errMsg = stderrHint ? `Échec démarrage watcher : ${stderrHint}` : "Le démon a démarré mais le serveur HTTP 127.0.0.1:18765 ne répond pas.";
            resolve({ ok: false, error: errMsg, response: res.response, state: finalState });
          }, timeoutSec);
        });
      } finally { this.activeStartPromise = null; }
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
      if (res && !res.ok && res.status !== 404) stopError = "HTTP " + res.status + " lors de l'arrêt.";
    } catch (err) {
      stopError = err?.message || "Serveur local injoignable.";
    }
    svc.consecutiveStatusFailures = svc.MAX_CONSECUTIVE_STATUS_FAILURES;
    svc.lastOnlineState = null;
    await chrome.storage.local.remove("watcherApiToken");
    const finalState = await svc.waitForExpectedState(false, 2500);
    svc.isStopping = false;
    return finalState?.running
      ? { ...finalState, ok: false, error: stopError || "Le processus watch_clipboard est toujours actif." }
      : { ...finalState, ok: true };
  }

  /** Réinjecte les content scripts sur un onglet IA précis si son runtimeId diffère. */
  async injectTabIfNeeded(tabId, scripts) {
    const runtimeId = typeof chrome !== "undefined" ? String(chrome.runtime?.id || "") : "";
    const probe = await chrome.scripting.executeScript({
      target: { tabId },
      args: [runtimeId],
      func: (expectedId) => {
        const sameLive = window.__gmcInitialized === true
          && Boolean(expectedId)
          && window.__gmcRuntimeId === expectedId;
        if (sameLive) return true;
        window.__gmcInitialized = false;
        window.__gmcRuntimeId = null;
        document.querySelectorAll(".gmc-floating-bar, .gmc-composer-quick-group, .gmc-budget-pill, .gmc-file-req-bar").forEach((n) => n.remove());
        return false;
      }
    });
    if (probe?.[0]?.result) return;
    await chrome.scripting.insertCSS({ target: { tabId }, files: ["styles.css"] });
    await chrome.scripting.executeScript({ target: { tabId }, files: scripts });
  }

  /** Réinjecte les content scripts sur les onglets IA non encore liés à cette instance. */
  async reinjectContentScripts() {
    if (!chrome.scripting) return;
    const dsApex = ["*://deepseek", "com/*"].join(".");
    const dsSub = ["*://*", "deepseek", "com/*"].join(".");
    const urls = [...["com/*", "fr/*"].map((tld) => `*://*.google.${tld}`), dsApex, dsSub];
    const scripts = [
      "spill_heuristics.js", "spill_detector.js", "prompt_queue_ui.js", "file_attacher.js",
      "chat_injector.js", "token_budget_storage.js", "token_budget.js", "panel_drag_helper.js",
      "prompt_templates.js", "composer_ui.js", "composer_buttons.js", "export_prompt_helper.js",
      "export_menu.js", "export_chunk_sender.js", "git_commit_ui.js", "git_panel.js",
      "event_history_panel.js", "todo_panel.js", "test_panel.js", "test_args_menu.js",
      "test_actions_helper.js", "test_actions.js", "build_package_runner.js", "svg_sanitizer.js",
      "svg_preview.js", "suite_banner.js", "suite_prompt_detector.js", "block_verifier.js",
      "block_header_helper.js", "block_controls_ui.js", "turn_compactor.js", "turn_grouper.js",
      "block_ack_helper.js", "block_manager.js", "file_request_detector.js", "floating_bar_ui.js",
      "cycle_directives.js", "cycle_automation.js", "content_automation.js", "content_events.js", "content.js"
    ];
    try {
      for (const tab of await chrome.tabs.query({ url: urls })) {
        if (!tab.id) continue;
        try { await this.injectTabIfNeeded(tab.id, scripts); } catch (_tabErr) {}
      }
    } catch (_err) {}
  }
}
globalThis.GmcBgNativeHelper = BgNativeHelper;

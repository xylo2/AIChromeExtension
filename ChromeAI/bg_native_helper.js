// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Assistant Native Messaging, suivi de cycle de vie et réinjection des content scripts.
 */
class BgNativeHelper {
  /** Initialise le nom de l'hôte natif, le répertoire racine et l'état du port persistant. */
  constructor(nativeHostName, defaultRootDir) {
    this.NATIVE_HOST_NAME = nativeHostName;
    this.DEFAULT_ROOT_DIR = defaultRootDir;
    this.lifecyclePort = null;
    this.shouldKeepLifecyclePort = false;
    this.lifecycleReconnectTimer = null;
  }

  /** Détecte les erreurs indiquant que le manifeste Native Messaging n'est pas enregistré. */
  isMissingHostError(errorMessage) {
    const lower = (errorMessage || "").toLowerCase();
    return ["native messaging host not found", "forbidden", "host has exited", "communicating with the native messaging host"].some((k) => lower.includes(k));
  }

  /** Génère un jeton aléatoire cryptographique de 48 caractères hexadécimaux. */
  generateSessionToken() {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  /** Ouvre un port Native Messaging persistant pour arrêter le watcher à la fermeture. */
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
      try { this.lifecyclePort.disconnect(); } catch (_err) {}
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
      } catch (_err) { resolve(null); }
    });
  }

  /** Liste les sous-dossiers projets présents sous rootDir via Native Messaging. */
  listWorkspaceFolders(rootDir) {
    return new Promise((resolve) => {
      if (!chrome.runtime?.sendNativeMessage) { resolve({ ok: false, folders: [], error: "API Native Messaging indisponible." }); return; }
      try {
        chrome.runtime.sendNativeMessage(this.NATIVE_HOST_NAME, { action: "list_folders", root_dir: rootDir || "" }, (response) => {
          if (chrome.runtime.lastError) {
            const errMsg = chrome.runtime.lastError.message || "Erreur Native Messaging";
            resolve({ ok: false, folders: [], error: errMsg, missingHost: this.isMissingHostError(errMsg) });
            return;
          }
          resolve({ ok: Boolean(response?.ok), folders: Array.isArray(response?.folders) ? response.folders : [], rootDir: response?.root_dir || rootDir || "", error: response?.error || "" });
        });
      } catch (err) { resolve({ ok: false, folders: [], error: err?.message || "Erreur lecture dossiers." }); }
    });
  }

  /** Envoie la commande de démarrage de watch_clipboard à l'hôte natif. */
  sendStartNativeMessage(targetDir, extraArgs, apiToken, onDone) {
    chrome.runtime.sendNativeMessage(
      this.NATIVE_HOST_NAME,
      { action: "start", target_dir: targetDir || ".", extra_args: extraArgs || "", api_token: apiToken, allowed_origin: `chrome-extension://${chrome.runtime.id}` },
      async (response) => {
        if (chrome.runtime.lastError) {
          const errMsg = chrome.runtime.lastError.message || "Erreur Native Messaging";
          const stored = await chrome.storage.local.get("savedRootDir");
          const rootDir = (stored.savedRootDir || this.DEFAULT_ROOT_DIR).replace(/[\\/]+$/, "");
          onDone({ ok: false, error: errMsg, missingHost: this.isMissingHostError(errMsg), installCommand: `python "${rootDir}\\tools\\watch_clipboard\\install_native_host.py" ${chrome.runtime.id}` });
          return;
        }
        onDone({ ok: Boolean(response?.ok), response });
      }
    );
  }

  /** Retourne une fonction autonome sérialisable pour nettoyer le DOM avant réinjection. */
  buildTabResetFunction() {
    return () => {
      window.__gmcInitialized = false;
      document.querySelectorAll(".gmc-floating-bar, .gmc-composer-quick-group, .gmc-budget-pill, .gmc-placeholder, .gmc-purge-btn, .gmc-git-panel, .gmc-commit-action-bar, .gmc-svg-preview-tooltip, .gmc-autosuite-banner, .gmc-prompt-queue-pill, .gmc-consignes-menu, .gmc-file-req-bar").forEach((n) => n.remove());
      document.querySelectorAll("[data-gmc-processed], [data-gmc-commit-processed], [data-gmc-svg-bound]").forEach((el) => {
        el.removeAttribute("data-gmc-processed");
        el.removeAttribute("data-gmc-commit-processed");
        el.removeAttribute("data-gmc-svg-bound");
        el.classList.remove("gmc-collapsed-code");
      });
      document.querySelectorAll("[data-gmc-has-purge], [data-gmc-copy-watched]").forEach((el) => {
        el.removeAttribute("data-gmc-has-purge");
        el.removeAttribute("data-gmc-copy-watched");
      });
    };
  }

  /** Injecte les scripts uniquement sur les onglets vierges (évite Identifier already declared). */
  async reinjectContentScripts() {
    if (!chrome.scripting) return;
    const dsApex = ["*://deepseek", "com/*"].join(".");
    const dsSub = ["*://*", "deepseek", "com/*"].join(".");
    const urls = [...["com/*", "fr/*"].map((tld) => `*://*.google.${tld}`), dsApex, dsSub];
    const scripts = [
      "spill_heuristics.js", "spill_detector.js", "prompt_queue_ui.js", "file_attacher.js", "chat_injector.js",
      "token_budget_storage.js", "token_budget.js", "panel_drag_helper.js", "prompt_templates.js",
      "composer_ui.js", "composer_buttons.js", "export_prompt_helper.js", "export_menu.js",
      "export_chunk_sender.js", "git_commit_ui.js", "git_panel.js", "event_history_panel.js",
      "todo_panel.js", "test_panel.js", "test_args_menu.js", "test_actions_helper.js", "test_actions.js",
      "build_package_runner.js", "svg_sanitizer.js", "svg_preview.js", "suite_banner.js",
      "suite_prompt_detector.js", "block_verifier.js", "block_controls_ui.js",
      "turn_compactor.js", "turn_grouper.js", "block_ack_helper.js", "block_manager.js",
      "file_request_detector.js", "floating_bar_ui.js", "cycle_directives.js", "cycle_automation.js",
      "content_automation.js", "content_events.js", "content.js"
    ];
    try {
      for (const tab of await chrome.tabs.query({ url: urls })) {
        if (!tab.id) continue;
        try {
          const probe = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => Boolean(window.GmcCodeBlockManager || window.__gmcInitialized)
          });
          if (probe?.[0]?.result) continue;
          await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ["styles.css"] });
          await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: scripts });
        } catch (_tabErr) {}
      }
    } catch (_err) {}
  }
}
globalThis.GmcBgNativeHelper = BgNativeHelper;

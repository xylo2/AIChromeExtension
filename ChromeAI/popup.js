// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Contrôleur de la popup Watch Clipboard : état, démarrage/arrêt, logs et config.
 */
class WatcherPopupController {
  /** Initialise la vue, le minuteur et l'état interne de chargement. */
  constructor() {
    this.configLoaded = false;
    this.pollTimer = null;
    this.view = window.GmcPopupView
      ? new window.GmcPopupView([
        "rootDirInput",
        "testRunner",
        "extraArgsInput",
        "browserCloseTimeoutInput"
      ])
      : null;
  }

  /** Retourne un élément DOM par son identifiant. */
  el(id) {
    return typeof document !== "undefined" ? document.getElementById(id) : null;
  }

  /** Envoie un message au service worker en consommant lastError. */
  sendMsg(payload, onDone = () => {}) {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
    try {
      chrome.runtime.sendMessage(payload, (res) => {
        const err = chrome.runtime?.lastError;
        if (err) {
          onDone({ ok: false, error: err.message || "Erreur extension." });
          return;
        }
        onDone(res);
      });
    } catch (e) {
      onDone({ ok: false, error: e?.message || "Erreur extension." });
    }
  }

  /** Retourne le répertoire racine saisi dans le champ (défaut '.'). */
  getConfiguredRootDir() {
    return (this.el("rootDirInput")?.value || "").trim() || ".";
  }

  /** Retourne le délai d'arrêt navigateur saisi en secondes (défaut 60). */
  getConfiguredBrowserCloseTimeout() {
    const raw = this.el("browserCloseTimeoutInput")?.value;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 60;
  }

  /** Met à jour l'aperçu de commande CLI si présent dans le DOM. */
  updatePreviewCommand() {
    const prevEl = this.el("previewCommand");
    if (!prevEl) return;
    const target = this.getConfiguredRootDir();
    const quoted = /\s/.test(target) ? `"${target}"` : target;
    const extra = (this.el("extraArgsInput")?.value || "").trim();
    const suffix = extra ? " " + extra : "";
    prevEl.textContent = `python tools\\watch_clipboard\\watch_clipboard.py ${quoted}${suffix}`;
  }
  /** Affiche les erreurs techniques et logs système dans la zone dédiée. */
  renderActivityLog(entries) {
    const box = this.el("activityLogBox");
    if (!box) return;
    if (!Array.isArray(entries) || entries.length === 0) {
      box.textContent = "Aucune erreur technique enregistrée.";
      return;
    }
    box.innerHTML = "";
    for (const item of entries) {
      const line = document.createElement("div");
      line.className = "log-line";
      const tsSpan = document.createElement("span");
      tsSpan.className = "log-ts";
      tsSpan.textContent = `[${item.ts || "--:--:--"}] `;
      const catSpan = document.createElement("span");
      catSpan.className = "log-err";
      catSpan.textContent = `${String(item.category || "ERR")} `;
      line.append(
        tsSpan,
        catSpan,
        document.createTextNode(String(item.message || ""))
      );
      box.appendChild(line);
    }
    box.scrollTop = box.scrollHeight;
  }

  /** Demande au service worker de rafraîchir les logs système. */
  refreshActivityLog(clear = false) {
    this.sendMsg({ type: "GET_ACTIVITY_LOG", clear, systemOnly: true }, (res) => {
      if (res?.ok) this.renderActivityLog(res.entries);
    });
  }

  /** Charge une seule fois les valeurs enregistrées depuis storage. */
  loadStoredConfig(state) {
    if (this.configLoaded) return;
    this.configLoaded = true;
    const keys = [
      "customRootDir",
      "savedTestRunner",
      "savedExtraArgs",
      "browserCloseTimeoutSec"
    ];
    chrome.storage?.local?.get?.(keys, (cfg) => {
      if (this.el("rootDirInput")) {
        this.el("rootDirInput").value = cfg?.customRootDir || "";
      }
      if (this.el("testRunner")) {
        this.el("testRunner").value = cfg?.savedTestRunner
          || state.configuredTestRunner
          || "";
      }
      if (this.el("extraArgsInput")) {
        this.el("extraArgsInput").value = cfg?.savedExtraArgs || "";
      }
      if (this.el("browserCloseTimeoutInput")) {
        this.el("browserCloseTimeoutInput").value = String(
          cfg?.browserCloseTimeoutSec ?? 60
        );
      }
      this.updatePreviewCommand();
    });
  }
  /** Synchronise les badges, boutons et détails d'assemblage. */
  render(state) {
    if (!state) return;
    this.view?.renderState?.(state);
    const running = Boolean(state.running);
    const badge = this.el("badge");
    const startBtn = this.el("startBtn");
    const stopBtn = this.el("stopBtn");
    if (badge) {
      badge.textContent = running ? `Actif (PID ${state.pid || "?"})` : "Arrêté";
      badge.className = running
        ? "status-badge status-on"
        : "status-badge status-off";
    }
    if (startBtn) startBtn.disabled = running;
    if (stopBtn) stopBtn.disabled = !running;
    if (this.el("dirText")) {
      this.el("dirText").textContent = `Dossier : ${state.targetDir || state.rootDir || "—"}`;
    }
    if (this.el("lastText")) {
      this.el("lastText").textContent = state.lastEvent
        ? `Dernier : ${state.lastEvent}`
        : "Dernier assemblage : —";
    }
    if (this.el("errText") && state.lastError !== undefined) {
      this.el("errText").textContent = state.lastError || "";
    }
    this.loadStoredConfig(state);
  }

  /** Déclenche le démarrage ou l'arrêt du watcher depuis la popup. */
  bindLifecycleButtons() {
    this.el("startBtn")?.addEventListener("click", () => {
      const startBtn = this.el("startBtn");
      const errText = this.el("errText");
      if (startBtn) startBtn.disabled = true;
      if (errText) errText.textContent = "Démarrage en cours...";
      const targetDir = this.getConfiguredRootDir();
      const browserCloseTimeoutSec = this.getConfiguredBrowserCloseTimeout();
      chrome.storage?.local?.set?.({
        customRootDir: targetDir === "." ? "" : targetDir,
        browserCloseTimeoutSec
      });
      const extraArgs = (this.el("extraArgsInput")?.value || "").trim();
      const msg = {
        type: "START_WATCHER",
        targetDir,
        extraArgs,
        browserCloseTimeoutSec
      };
      this.sendMsg(msg, (res) => {
        if (res?.state) this.render(res.state);
        else if (startBtn) startBtn.disabled = false;
        if (errText) {
          errText.textContent = res?.ok
            ? ""
            : (res?.error || "Échec du démarrage.");
        }
        this.view?.showInstallHelp?.(res?.installCommand || null);
        this.refreshActivityLog(false);
      });
    });
    this.el("stopBtn")?.addEventListener("click", () => {
      const stopBtn = this.el("stopBtn");
      const errText = this.el("errText");
      if (stopBtn) stopBtn.disabled = true;
      this.sendMsg({ type: "STOP_WATCHER" }, (res) => {
        const nextState = res?.state
          || (typeof res?.running === "boolean" ? res : null);
        if (nextState) this.render(nextState);
        else if (stopBtn) stopBtn.disabled = res?.ok !== false;
        if (errText) {
          errText.textContent = res?.ok === false
            ? (res.error || "Échec de l'arrêt.")
            : "";
        }
        this.refreshActivityLog(false);
      });
    });
  }

  /** Enregistre les réglages de la popup dans storage et le service worker. */
  saveConfig(silent = false) {
    const btn = this.el("saveDiagBtn");
    const errText = this.el("errText");
    if (btn && !silent) btn.disabled = true;
    const targetDir = this.getConfiguredRootDir();
    const browserCloseTimeoutSec = this.getConfiguredBrowserCloseTimeout();
    chrome.storage?.local?.set?.({
      customRootDir: targetDir === "." ? "" : targetDir,
      browserCloseTimeoutSec
    });
    const msg = {
      type: "SAVE_DIAG_CONFIG",
      savedRootDir: targetDir,
      testRunner: this.el("testRunner")?.value || "",
      extraArgs: this.el("extraArgsInput")?.value || "",
      browserCloseTimeoutSec
    };
    this.sendMsg(msg, (res) => {
      if (btn) btn.disabled = false;
      if (res?.state) this.render(res.state);
      if (errText && !silent) {
        errText.style.color = "#81c995";
        errText.textContent = "Configuration enregistrée.";
        setTimeout(() => {
          errText.style.color = "#f28b82";
          errText.textContent = "";
        }, 1500);
      }
    });
  }
  /** Attache les écouteurs sur les logs système et le formulaire. */
  bindEvents() {
    this.bindLifecycleButtons();
    const fieldIds = [
      "rootDirInput",
      "testRunner",
      "extraArgsInput",
      "browserCloseTimeoutInput"
    ];
    for (const id of fieldIds) {
      this.el(id)?.addEventListener("change", () => {
        this.saveConfig(true);
      });
    }
    this.el("rootDirInput")?.addEventListener("input", () => {
      this.updatePreviewCommand();
    });
    this.el("extraArgsInput")?.addEventListener("input", () => {
      this.updatePreviewCommand();
    });
    this.el("refreshLogBtn")?.addEventListener("click", () => {
      this.refreshActivityLog(false);
    });
    this.el("clearLogBtn")?.addEventListener("click", () => {
      this.refreshActivityLog(true);
    });
    this.el("saveDiagBtn")?.addEventListener("click", () => {
      this.saveConfig(false);
    });
  }

  /** Initialise l'interface et démarre le rafraîchissement périodique. */
  init() {
    this.updatePreviewCommand();
    this.bindEvents();
    this.sendMsg({ type: "REFRESH_STATUS" }, (st) => this.render(st));
    this.refreshActivityLog(false);
    this.pollTimer = setInterval(() => {
      this.sendMsg({ type: "REFRESH_STATUS" }, (st) => this.render(st));
      this.refreshActivityLog(false);
    }, 2500);
    /** Arrête la scrutation périodique à la fermeture de la popup. */
    const stopPoll = () => {
      if (this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
    };
    window.addEventListener?.("pagehide", stopPoll);
    window.addEventListener?.("unload", stopPoll);
  }
}
window.GmcPopupController = WatcherPopupController;
if (typeof document !== "undefined" && document.getElementById("startBtn")) {
  new WatcherPopupController().init();
}

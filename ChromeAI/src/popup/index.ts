// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { BaseReply, ExtensionMessage, WatcherActionReply } from "../shared/messages";
import { sendRuntimeMessage } from "../shared/messages";
import type { WatcherState } from "../shared/storage";
import { getStorage, setStorage } from "../shared/storage";

/** Contrôleur TypeScript de la popup d'administration Watch Clipboard. */
export class WatcherPopupController {
  private configLoaded = false;
  private extensionEnabled = true;
  private readonly CONFIG_IDS = ["rootDirInput", "testRunner", "extraArgsInput", "watcherPortInput"] as const;

  private el<T extends HTMLElement = HTMLElement>(id: string): T | null {
    return typeof document !== "undefined" ? (document.getElementById(id) as T | null) : null;
  }

  private send<T extends BaseReply = WatcherActionReply>(msg: ExtensionMessage): Promise<T> {
    return sendRuntimeMessage<T>(msg);
  }

  private extractState(res: WatcherActionReply | null | undefined): WatcherState | null {
    if (!res) return null;
    if (res.state) return res.state;
    const cand = res as unknown as WatcherState;
    return typeof cand.running === "boolean" ? cand : null;
  }

  private getConfiguredRootDir(): string {
    return (this.el<HTMLInputElement>("rootDirInput")?.value || "").trim() || ".";
  }

  private getConfiguredWatcherPort(): number {
    const raw = Number(this.el<HTMLInputElement>("watcherPortInput")?.value);
    return Number.isInteger(raw) && raw >= 1024 && raw <= 65530 ? raw : 18765;
  }

  private updatePreviewCommand(): void {
    const prevEl = this.el("previewCommand");
    if (!prevEl) return;
    const target = this.getConfiguredRootDir();
    const quoted = /\s/.test(target) ? `"${target}"` : target;
    const extra = (this.el<HTMLInputElement>("extraArgsInput")?.value || "").trim();
    prevEl.textContent = `python tools\\watch_clipboard\\watch_clipboard.py ${quoted}${extra ? ` ${extra}` : ""}`;
  }

  private showInstallHelp(cmd: string | null): void {
    const box = this.el("installHelpBox");
    if (!box) return;
    box.style.display = cmd ? "block" : "none";
    const cmdEl = this.el("installCommandText");
    if (cmd && cmdEl) cmdEl.textContent = cmd;
  }

  private renderActivityLog(entries: Array<{ ts?: string; category?: string; message?: string }>): void {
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
      const ts = Object.assign(document.createElement("span"), { className: "log-ts", textContent: `[${item.ts || "--:--:--"}] ` });
      const cat = Object.assign(document.createElement("span"), { className: "log-err", textContent: `${String(item.category || "ERR")} ` });
      line.append(ts, cat, document.createTextNode(String(item.message || "")));
      box.appendChild(line);
    }
    box.scrollTop = box.scrollHeight;
  }
  private async refreshActivityLog(clear = false): Promise<void> {
    const res = await this.send<WatcherActionReply & { entries?: unknown[] }>({ type: "GET_ACTIVITY_LOG", clear, systemOnly: true });
    if (res?.ok && Array.isArray(res.entries)) {
      this.renderActivityLog(res.entries as Array<{ ts?: string; category?: string; message?: string }>);
    }
  }

  private syncMasterToggleUi(): void {
    const btn = this.el("masterToggleBtn");
    if (!btn) return;
    btn.textContent = this.extensionEnabled ? "Extension activée" : "Extension désactivée";
    btn.className = this.extensionEnabled ? "status-badge status-on" : "status-badge status-off";
  }

  private async loadStoredConfig(state: WatcherState): Promise<void> {
    if (this.configLoaded) return;
    this.configLoaded = true;
    const cfg = await getStorage(["customRootDir", "savedTestRunner", "savedExtraArgs", "watcherPort", "gmcExtensionEnabled"]);
    this.extensionEnabled = cfg.gmcExtensionEnabled !== false;
    this.syncMasterToggleUi();
    const setVal = (id: string, v: string) => { const inp = this.el<HTMLInputElement>(id); if (inp) inp.value = v; };
    setVal("rootDirInput", cfg.customRootDir || "");
    setVal("testRunner", cfg.savedTestRunner || state.configuredTestRunner || "");
    setVal("extraArgsInput", cfg.savedExtraArgs || "");
    setVal("watcherPortInput", String(cfg.watcherPort ?? 18765));
    this.updatePreviewCommand();
  }

  render(state: WatcherState): void {
    if (!state) return;
    if (typeof state.extensionEnabled === "boolean") { this.extensionEnabled = state.extensionEnabled; this.syncMasterToggleUi(); }
    if (state.running) this.showInstallHelp(null);
    const portVal = state.port || this.getConfiguredWatcherPort();
    const portInfo = this.el("portInfoText");
    if (portInfo) portInfo.textContent = `Port : ${portVal} — ${state.running ? `actif (PID ${state.pid || "?"})` : "prêt au réveil"}`;
    const dirEl = this.el("dirText");
    if (dirEl) dirEl.textContent = `Dossier : ${state.targetDir || state.rootDir || "—"}`;
    const lastEl = this.el("lastText");
    if (lastEl) lastEl.textContent = state.lastEvent ? `Dernier : ${state.lastEvent}` : "Dernier assemblage : —";
    const errEl = this.el("errText");
    if (errEl && state.lastError !== undefined) errEl.textContent = state.lastError || "";
    void this.loadStoredConfig(state);
  }

  private async saveConfig(silent = false): Promise<void> {
    const btn = this.el<HTMLButtonElement>("saveDiagBtn");
    const errText = this.el("errText");
    if (btn && !silent) btn.disabled = true;
    const targetDir = this.getConfiguredRootDir();
    const watcherPort = this.getConfiguredWatcherPort();
    await setStorage({ customRootDir: targetDir === "." ? "" : targetDir, watcherPort, activeWatcherPort: watcherPort });
    const res = await this.send({ type: "SAVE_DIAG_CONFIG", savedRootDir: targetDir, testRunner: this.el<HTMLInputElement>("testRunner")?.value || "", extraArgs: this.el<HTMLInputElement>("extraArgsInput")?.value || "", watcherPort });
    if (btn) btn.disabled = false;
    const nextState = this.extractState(res);
    if (nextState) this.render(nextState);
    if (errText && !silent) { errText.style.color = "#81c995"; errText.textContent = "Configuration enregistrée."; setTimeout(() => { errText.style.color = "#f28b82"; errText.textContent = ""; }, 1500); }
  }

  init(): void {
    this.updatePreviewCommand();
    this.el("masterToggleBtn")?.addEventListener("click", async () => { this.extensionEnabled = !this.extensionEnabled; this.syncMasterToggleUi(); const res = await this.send({ type: "SET_EXTENSION_ENABLED", enabled: this.extensionEnabled }); const st = this.extractState(res); if (st) this.render(st); });
    this.el("startBtn")?.addEventListener("click", async () => { const b = this.el<HTMLButtonElement>("startBtn"); const e = this.el("errText"); if (b) b.disabled = true; if (e) e.textContent = "Réveil du service en cours..."; const res = await this.send({ type: "WAKEUP_WATCHER", autoStart: true }); if (b) b.disabled = false; const st = this.extractState(res); if (st) this.render(st); if (e) { e.style.color = res?.ok ? "#81c995" : "#f28b82"; e.textContent = res?.ok ? `Service prêt sur le port ${res.port || this.getConfiguredWatcherPort()}.` : (res?.error || "Échec du réveil."); } this.showInstallHelp(res?.installCommand || null); void this.refreshActivityLog(false); });
    this.el("stopBtn")?.addEventListener("click", async () => { const b = this.el<HTMLButtonElement>("stopBtn"); const e = this.el("errText"); if (b) b.disabled = true; const res = await this.send({ type: "STOP_WATCHER" }); if (b) b.disabled = false; const st = this.extractState(res); if (st) this.render(st); if (e) { e.style.color = res?.ok === false ? "#f28b82" : "#81c995"; e.textContent = res?.ok === false ? (res.error || "Échec de l'arrêt.") : "Service arrêté."; } void this.refreshActivityLog(false); });
    for (const id of this.CONFIG_IDS) this.el(id)?.addEventListener("change", () => void this.saveConfig(true));
    this.el("rootDirInput")?.addEventListener("input", () => this.updatePreviewCommand());
    this.el("extraArgsInput")?.addEventListener("input", () => this.updatePreviewCommand());
    this.el("refreshLogBtn")?.addEventListener("click", () => void this.refreshActivityLog(false));
    this.el("clearLogBtn")?.addEventListener("click", () => void this.refreshActivityLog(true));
    this.el("saveDiagBtn")?.addEventListener("click", () => void this.saveConfig(false));
    void this.send<WatcherState & BaseReply>({ type: "GET_STATUS" }).then((st) => this.render(st));
    void this.refreshActivityLog(false);
  }
}
if (typeof document !== "undefined" && document.getElementById("startBtn")) {
  new WatcherPopupController().init();
}

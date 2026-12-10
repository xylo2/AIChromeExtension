// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Contrôleur orienté objet de la fenêtre popup de l'extension ChromeAI.
 */
class WatcherPopupController {
  /** Initialise les valeurs par défaut et la vue DOM de la popup. */
  constructor() {
    this.DEFAULT_ROOT_DIR = "C:\\git";
    this.DEFAULT_TEST_RUNNER = "tools/run_tests_clip.py";
    this.CONFIG_INPUT_IDS = ["rootDirInput", "testRunnerInput", "extraArgsInput"];
    this.view = window.GmcPopupView ? new window.GmcPopupView(this.CONFIG_INPUT_IDS) : null;
    this.isWatcherRunning = false;
  }

  /** Raccourci retournant l'élément DOM correspondant à l'identifiant fourni. */
  getEl(id) { return document.getElementById(id); }

  /** Retourne le chemin nettoyé de la racine workspace saisie dans le champ. */
  getCleanRootDir() { return ((this.getEl("rootDirInput")?.value || "").trim() || this.DEFAULT_ROOT_DIR).replace(/[\\/]+$/, ""); }

  /** Génère la commande d'installation PowerShell de l'hôte Native Messaging. */
  buildInstallCommand(rootDir) {
    const cleanRoot = (rootDir || this.DEFAULT_ROOT_DIR).replace(/[\\/]+$/, "");
    return `python "${cleanRoot}\\tools\\watch_clipboard\\install_native_host.py" ${chrome.runtime.id}`;
  }

  /** Construit l'aperçu de la ligne de commande CLI équivalente sur la racine. */
  buildCommandPreview(extraArgs) {
    const parts = ["python", "tools\\watch_clipboard\\watch_clipboard.py", "."];
    const cleanExtra = (extraArgs || "").trim();
    if (cleanExtra) parts.push(cleanExtra);
    return parts.join(" ");
  }

  /** Met à jour l'aperçu de commande CLI, le pied de page et la commande d'installation. */
  updateCommandPreview() {
    const rootDir = this.getCleanRootDir();
    const extraVal = this.getEl("extraArgsInput")?.value || "";
    if (this.getEl("footerRootDir")) this.getEl("footerRootDir").textContent = rootDir;
    if (this.getEl("previewCommand")) this.getEl("previewCommand").textContent = this.buildCommandPreview(extraVal);
    if (this.getEl("installCommandText")) this.getEl("installCommandText").textContent = this.buildInstallCommand(rootDir);
  }

  /** Verrouille ou déverrouille les champs de configuration de la popup. */
  setConfigInputsLocked(locked) { this.isWatcherRunning = Boolean(locked); this.view?.setConfigInputsLocked(locked); }
  /** Attache un bouton de copie rapide vers le presse-papiers. */
  bindCopyButton(btnId, codeId) { this.view?.bindCopyButton(btnId, codeId); }
  /** Affiche un message d'erreur dans la popup. */
  showError(msg) { this.view?.showError(msg); }
  /** Affiche la commande d'installation de l'hôte natif. */
  showInstallHelp(installCommand) { this.view?.showInstallHelp(installCommand); }
  /** Désactive ou réactive les boutons d'action pendant une requête. */
  setButtonsBusy(busy) { this.view?.setButtonsBusy(busy); }
  /** Met à jour l'interface de la popup selon le statut retourné par le watcher. */
  renderState(state) {
    this.isWatcherRunning = Boolean(state && state.running);
    this.view?.renderState(state, () => this.updateCommandPreview());
  }

  /** Envoie un message au service worker en consommant chrome.runtime.lastError. */
  sendMsgSafe(payload, onDone) {
    try {
      chrome.runtime.sendMessage(payload, (res) => {
        if (chrome.runtime?.lastError) {
          onDone({ ok: false, error: chrome.runtime.lastError.message || "Erreur extension." });
          return;
        }
        onDone(res);
      });
    } catch (_err) {
      onDone({ ok: false, error: "Contexte extension indisponible." });
    }
  }

  /** Déclenche le démarrage natif de watch_clipboard depuis la popup. */
  handleStartClick() {
    if (this.isWatcherRunning) return;
    this.showError(""); this.showInstallHelp(null); this.setButtonsBusy(true);
    const rootDir = this.getCleanRootDir();
    const testRunner = (this.getEl("testRunnerInput")?.value || "").trim() || this.DEFAULT_TEST_RUNNER;
    const extraArgs = (this.getEl("extraArgsInput")?.value || "").trim();
    chrome.storage.local.set({ savedRootDir: rootDir, savedTargetDir: ".", savedTestRunner: testRunner, savedExtraArgs: extraArgs });
    this.sendMsgSafe({ type: "START_WATCHER", targetDir: ".", extraArgs }, (res) => {
      this.setButtonsBusy(false);
      if (!res || !res.ok) {
        const detail = (res && (res.error || res.response?.error)) || "Échec du lancement natif.";
        this.showError(`Erreur : ${detail}`);
        if (res?.missingHost) this.showInstallHelp(this.buildInstallCommand(rootDir));
      }
      if (res?.state) this.renderState(res.state);
    });
  }

  /** Enregistre les écouteurs d'événements sur les champs et boutons de la popup. */
  bindEvents() {
    const rootInput = this.getEl("rootDirInput"), testRunnerInput = this.getEl("testRunnerInput"), extraInput = this.getEl("extraArgsInput");
    rootInput?.addEventListener("input", () => { if (!this.isWatcherRunning) { chrome.storage.local.set({ savedRootDir: this.getCleanRootDir() }); this.updateCommandPreview(); } });
    testRunnerInput?.addEventListener("input", () => { if (!this.isWatcherRunning) chrome.storage.local.set({ savedTestRunner: testRunnerInput.value.trim() || this.DEFAULT_TEST_RUNNER }); });
    extraInput?.addEventListener("input", () => { if (!this.isWatcherRunning) this.updateCommandPreview(); });
    this.bindCopyButton("copyPreviewBtn", "previewCommand");
    this.bindCopyButton("copyInstallBtn", "installCommandText");
    this.getEl("startBtn")?.addEventListener("click", () => this.handleStartClick());
    this.getEl("stopBtn")?.addEventListener("click", () => { this.showError(""); this.showInstallHelp(null); this.setButtonsBusy(true); this.sendMsgSafe({ type: "STOP_WATCHER" }, (state) => { this.setButtonsBusy(false); if (state?.ok === false && state.error) this.showError(`Erreur : ${state.error}`); if (state) this.renderState(state); }); });
    this.getEl("refreshBtn")?.addEventListener("click", () => { this.showError(""); this.sendMsgSafe({ type: "REFRESH_STATUS" }, (state) => { if (state) this.renderState(state); }); });
  }

  /** Charge les préférences sauvegardées, interroge l'état et lance le rafraîchissement périodique. */
  init() {
    chrome.storage.local.get(["watchClipboardState", "savedRootDir", "savedTestRunner", "savedExtraArgs"], (res) => {
      if (this.getEl("rootDirInput")) this.getEl("rootDirInput").value = res.savedRootDir || this.DEFAULT_ROOT_DIR;
      if (this.getEl("testRunnerInput")) this.getEl("testRunnerInput").value = res.savedTestRunner || this.DEFAULT_TEST_RUNNER;
      if (this.getEl("extraArgsInput")) this.getEl("extraArgsInput").value = res.savedExtraArgs || "";
      this.updateCommandPreview();
      if (res.watchClipboardState) this.renderState(res.watchClipboardState);
    });
    this.sendMsgSafe({ type: "REFRESH_STATUS" }, (state) => { if (state && typeof state.running === "boolean") this.renderState(state); });
    const popupPoll = setInterval(() => this.sendMsgSafe({ type: "REFRESH_STATUS" }, (state) => { if (state && typeof state.running === "boolean") this.renderState(state); }), 1500);
    window.addEventListener("unload", () => clearInterval(popupPoll));
    this.bindEvents();
  }
}
window.GmcPopupController = WatcherPopupController;
if (typeof document !== "undefined") document.addEventListener("DOMContentLoaded", () => new WatcherPopupController().init());

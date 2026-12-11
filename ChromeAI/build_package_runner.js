// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Exécution en streaming et arrêt de tools/build_package.py par projet depuis la barre flottante.
 */
class BuildPackageRunner {
  /** Initialise les références au contexte d'extension et au sélecteur de projet. */
  constructor(ctx, getProjectFn) {
    this.ctx = ctx;
    this.getProject = getProjectFn;
    this.activeProject = "";
    this.panel = window.GmcTestOutputPanelManager
      ? new window.GmcTestOutputPanelManager(
        ctx.chatInjector,
        () => ctx.sendBgMessage({ type: "STOP_BUILD_PACKAGE", project: this.activeProject || this.getProject() }, () => {}),
        () => this.resetButton()
      )
      : null;
    if (this.ctx) this.ctx.buildPanel = this.panel;
  }

  /** Réinitialise l'état visuel du bouton Générer le package. */
  resetButton() {
    const btn = this.ctx?.els?.buildBtn;
    if (!btn) return;
    btn.disabled = false;
    this.ctx.setBtnState(btn, null, "🔨 Générer le package");
    btn.title = "Générer le package (tools/build_package.py)";
  }

  /** Retourne le panneau de sortie de build. */
  ensurePanel() { return this.panel; }

  /** Démarre build_package.py en streaming et surveille sa sortie jusqu'à la fin. */
  trigger() {
    const { els, sendBgMessage, setBtnState, updateIndicators } = this.ctx;
    const btn = els?.buildBtn;
    if (!btn || btn.disabled || this.panel?.isRunning) return;
    const proj = this.getProject();
    this.activeProject = proj;
    btn.disabled = true;
    setBtnState(btn, "running", "⏳ Build...");
    this.panel?.open("⏳ Génération du package en cours...", "", true, "Build package", proj);
    updateIndicators?.();
    sendBgMessage({ type: "START_BUILD_PACKAGE", project: proj }, (res) => {
      if (!res?.ok) { this.finalize(res); return; }
      this.pollStream(0, proj);
    });
  }
  /** Interroge périodiquement le flux de sortie de build_package.py pour le projet actif. */
  pollStream(initialOffset = 0, project = "") {
    let offset = initialOffset;
    const targetProj = String(project || this.activeProject || "");
    if (window.__gmcBuildStreamTimer) clearInterval(window.__gmcBuildStreamTimer);
    window.__gmcBuildStreamTimer = setInterval(() => {
      this.ctx.sendBgMessage({ type: "POLL_BUILD_STREAM", offset, project: targetProj }, (snap) => {
        if (!snap?.ok) return;
        if (snap.chunk) this.panel?.appendChunk(snap.chunk);
        offset = Number(snap.offset || offset);
        if (!snap.running) {
          clearInterval(window.__gmcBuildStreamTimer);
          window.__gmcBuildStreamTimer = null;
          this.finalize(snap);
        }
      });
    }, 300);
  }

  /** Clôture l'exécution du build et envoie l'erreur tronquée à l'IA en cas d'échec. */
  finalize(res) {
    const { els, chatInjector, blockManager, tokenBudget, setBtnState, updateIndicators } = this.ctx;
    const btn = els?.buildBtn;
    if (btn) btn.disabled = false;
    if (res?.stopped) {
      this.resetButton();
      this.panel?.finish(false, this.panel?.fullReport || "Génération interrompue.", true);
      updateIndicators?.();
      return;
    }
    const passed = Boolean(res?.ok && res?.passed !== false);
    const out = String(res?.output || this.panel?.fullReport || "").trim();
    const err = String(res?.error || "").trim();
    this.panel?.finish(passed, out || err || (passed ? "Package généré." : "Échec build_package.py."));
    if (passed) {
      if (btn) btn.title = out || "Package généré avec succès";
      setBtnState(btn, "pass", "✅ Package OK");
      setTimeout(() => this.resetButton(), 2500);
      updateIndicators?.();
      return;
    }
    const detail = [out, err].filter(Boolean).join("\n\n") || "Erreur inconnue.";
    if (btn) btn.title = detail;
    setBtnState(btn, "fail", "❌ Build KO");
    const trimmed = detail.length <= 3200 ? detail : detail.slice(0, 3200).trim() + "\n[... tronqué ...]";
    const bt = String.fromCharCode(96);
    const ticks = bt.repeat(3);
    const prompt = `Échec lors de l'exécution de ${bt}tools/build_package.py${bt} :\n${ticks}text\n${trimmed}\n${ticks}\nPeux-tu analyser et corriger ce problème ?`;
    blockManager?.resetAutoSuiteQuota?.();
    tokenBudget?.recordPayload?.(prompt);
    chatInjector?.insertPrompt?.(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
    updateIndicators?.();
  }
}
window.GmcBuildPackageRunner = BuildPackageRunner;

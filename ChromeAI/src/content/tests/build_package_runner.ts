// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import { TestOutputPanelManager } from "./test_panel";

/** Réponse retournée par START_BUILD_PACKAGE ou POLL_BUILD_STREAM. */
export interface BuildPackageReply {
  ok?: boolean;
  running?: boolean;
  passed?: boolean;
  stopped?: boolean;
  offset?: number;
  chunk?: string;
  output?: string;
  error?: string;
}

/** Contexte minimal attendu de l'extension pour exécuter build_package.py. */
export interface BuildPackageContext {
  els?: {
    buildBtn?: HTMLButtonElement | null;
  };
  buildPanel?: TestOutputPanelManager | null;
  chatInjector?: {
    insertPrompt?: (
      prompt: string,
      opts?: boolean | { minDelayMs?: number; maxWaitMs?: number }
    ) => boolean;
  } | null;
  blockManager?: {
    resetAutoSuiteQuota?: () => void;
  } | null;
  tokenBudget?: {
    recordPayload?: (text: string) => void;
  } | null;
  sendBgMessage: (
    msg: Record<string, unknown>,
    cb: (res?: BuildPackageReply) => void
  ) => void;
  setBtnState: (
    btn: HTMLButtonElement | null,
    state: string | null,
    label: string
  ) => void;
  updateIndicators?: () => void;
}

/**
 * Exécution en streaming et arrêt de tools/build_package.py par projet.
 */
export class BuildPackageRunner {
  readonly ctx: BuildPackageContext;
  readonly getProject: () => string;
  activeProject = "";
  readonly panel: TestOutputPanelManager;

  constructor(ctx: BuildPackageContext, getProjectFn: () => string) {
    this.ctx = ctx;
    this.getProject = getProjectFn;
    /** Demande l'arrêt du build en cours pour le projet actif. */
    const onStop = () => {
      const project = this.activeProject || this.getProject();
      ctx.sendBgMessage({ type: "STOP_BUILD_PACKAGE", project }, () => {});
    };
    /** Réinitialise le bouton à la fermeture ou envoi. */
    const onDone = () => this.resetButton();
    this.panel = new TestOutputPanelManager(
      (ctx.chatInjector || null) as never,
      onStop,
      onDone
    );
    if (this.ctx) this.ctx.buildPanel = this.panel;
  }

  /** Réinitialise l'état visuel du bouton Générer le package. */
  resetButton(): void {
    const btn = this.ctx?.els?.buildBtn;
    if (!btn) return;
    btn.disabled = false;
    this.ctx.setBtnState(btn, null, "🔨 Générer le package");
    btn.title = "Générer le package (tools/build_package.py)";
  }

  /** Retourne le panneau de sortie de build. */
  ensurePanel(): TestOutputPanelManager {
    return this.panel;
  }

  /** Démarre build_package.py en streaming et surveille sa sortie. */
  trigger(): void {
    const { els, sendBgMessage, setBtnState, updateIndicators } = this.ctx;
    const btn = els?.buildBtn;
    if (!btn || btn.disabled || this.panel?.isRunning) return;
    const proj = this.getProject();
    this.activeProject = proj;
    btn.disabled = true;
    setBtnState(btn, "running", "⏳ Build...");
    const title = "⏳ Génération du package en cours...";
    this.panel?.open(title, "", true, "Build package", proj);
    updateIndicators?.();
    sendBgMessage({ type: "START_BUILD_PACKAGE", project: proj }, (res) => {
      if (!res?.ok) {
        this.finalize(res);
        return;
      }
      this.pollStream(0, proj);
    });
  }
  /** Interroge périodiquement le flux de sortie de build_package.py. */
  pollStream(initialOffset = 0, project = ""): void {
    let offset = initialOffset;
    const targetProj = String(project || this.activeProject || "");
    const win = window as unknown as {
      __gmcBuildStreamTimer?: ReturnType<typeof setInterval> | null;
    };
    if (win.__gmcBuildStreamTimer) {
      clearInterval(win.__gmcBuildStreamTimer);
    }
    win.__gmcBuildStreamTimer = setInterval(() => {
      const msg = { type: "POLL_BUILD_STREAM", offset, project: targetProj };
      this.ctx.sendBgMessage(msg, (snap) => {
        if (!snap?.ok) return;
        if (snap.chunk) this.panel?.appendChunk(snap.chunk);
        offset = Number(snap.offset || offset);
        if (!snap.running) {
          if (win.__gmcBuildStreamTimer) clearInterval(win.__gmcBuildStreamTimer);
          win.__gmcBuildStreamTimer = null;
          this.finalize(snap);
        }
      });
    }, 300);
  }

  /** Clôture le build et transmet l'erreur tronquée à l'IA si KO. */
  finalize(res: BuildPackageReply | undefined): void {
    const {
      els,
      chatInjector,
      blockManager,
      tokenBudget,
      setBtnState,
      updateIndicators,
    } = this.ctx;
    const btn = els?.buildBtn;
    if (btn) btn.disabled = false;
    if (res?.stopped) {
      const stoppedTxt = this.panel?.fullReport || "Génération interrompue.";
      this.resetButton();
      this.panel?.finish(false, stoppedTxt, true);
      updateIndicators?.();
      return;
    }
    const passed = Boolean(res?.ok && res?.passed !== false);
    const out = String(res?.output || this.panel?.fullReport || "").trim();
    const err = String(res?.error || "").trim();
    const fallback = passed
      ? "Package généré."
      : "Échec build_package.py.";
    this.panel?.finish(passed, out || err || fallback);
    if (passed) {
      if (btn) btn.title = out || "Package généré avec succès";
      setBtnState(btn, "pass", "✅ Package OK");
      setTimeout(() => this.resetButton(), 2500);
      updateIndicators?.();
      return;
    }
    const detail = [out, err].filter(Boolean).join("\n\n")
      || "Erreur inconnue.";
    if (btn) btn.title = detail;
    setBtnState(btn, "fail", "❌ Build KO");
    const trimmed = detail.length <= 3200
      ? detail
      : detail.slice(0, 3200).trim() + "\n[... tronqué ...]";
    const bt = String.fromCharCode(96);
    const ticks = bt.repeat(3);
    const prompt = `Échec lors de l'exécution de `
      + `${bt}tools/build_package.py${bt} :\n`
      + `${ticks}text\n${trimmed}\n${ticks}\n`
      + "Peux-tu analyser et corriger ce problème ?";
    blockManager?.resetAutoSuiteQuota?.();
    tokenBudget?.recordPayload?.(prompt);
    chatInjector?.insertPrompt?.(prompt, { minDelayMs: 650, maxWaitMs: 5500 });
    updateIndicators?.();
  }
}

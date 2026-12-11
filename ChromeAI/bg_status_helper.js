// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Construction, fusion d'état /status et tolérance aux coupures transitoires
 * pour WatcherBackgroundService.
 */
class GmcBgStatusHelper {
  /** Déduit la racine du workspace parent à partir du chemin cible actif. */
  static extractWorkspaceRoot(fullPath, runnerPath = "") {
    if (!fullPath || typeof fullPath !== "string") return null;
    const normalized = fullPath.replace(/[\\/]+$/, "");
    const parts = normalized.split(/[\\/]/).filter(Boolean);
    if (parts.length <= 1) return normalized || null;
    const runnerClean = String(runnerPath || "").replace(/\\/g, "/");
    const subMatch = runnerClean.match(/^([^/]+)\/run_tests_clip\.py$/i);
    const tailName = parts.at(-1) || "";
    if (subMatch && tailName.toLowerCase() === subMatch.at(1).toLowerCase()) {
      const idx = normalized.lastIndexOf(tailName);
      if (idx > 0) return normalized.slice(0, idx).replace(/[\\/]+$/, "") || null;
    }
    return normalized || null;
  }

  /** Construit l'objet d'état par défaut avant interrogation de /status. */
  static createDefaultState(activeProject, customRunner, defaultRunner) {
    return {
      running: false,
      targetDir: null,
      activeProject,
      pid: null,
      command: null,
      hasRunTestsClip: false,
      hasExporter: false,
      hasBuildPackage: false,
      hasGit: false,
      hasTodo: false,
      hasSyntaxError: false,
      hasPathError: false,
      hasHeaderError: false,
      testRunnerPath: null,
      lastEvent: null,
      recentEvents: [],
      eventTimestamps: {},
      prevFiles: [],
      lockedFiles: [],
      stagedFiles: [],
      processedHeaders: [],
      processedHeaderCounts: {},
      processedSeq: 0,
      configuredTestRunner: customRunner || defaultRunner,
      checkedAt: new Date().toLocaleTimeString()
    };
  }
  /** Applique les données reçues depuis /status à l'objet d'état local. */
  static async applyRemoteStatusData(state, data, activeProject) {
    Object.assign(state, {
      running: true,
      targetDir: data.target_dir || "",
      activeProject: data.active_project ?? activeProject,
      pid: data.pid || null,
      command: data.command || null,
      hasRunTestsClip: Boolean(data.has_run_tests_clip),
      hasExporter: Boolean(data.has_exporter),
      hasBuildPackage: Boolean(data.has_build_package),
      hasGit: Boolean(data.has_git),
      hasTodo: Boolean(data.has_todo),
      hasSyntaxError: Boolean(data.has_syntax_error),
      hasPathError: Boolean(data.has_path_error),
      hasHeaderError: Boolean(data.has_header_error),
      testRunnerPath: data.test_runner_path || null,
      lastEvent: data.last_event || null,
      recentEvents: Array.isArray(data.recent_events) ? data.recent_events : [],
      eventTimestamps: data.event_timestamps && typeof data.event_timestamps === "object" ? data.event_timestamps : {},
      prevFiles: Array.isArray(data.prev_files) ? data.prev_files : [],
      lockedFiles: Array.isArray(data.locked_files) ? data.locked_files : [],
      stagedFiles: Array.isArray(data.staged_files) ? data.staged_files : [],
      processedHeaders: Array.isArray(data.processed_headers) ? data.processed_headers : [],
      processedHeaderCounts: data.processed_header_counts && typeof data.processed_header_counts === "object" ? data.processed_header_counts : {},
      processedSeq: Number(data.processed_seq || 0)
    });
    if (data.configured_test_runner) {
      state.configuredTestRunner = data.configured_test_runner;
    }
    const root = GmcBgStatusHelper.extractWorkspaceRoot(
      state.targetDir,
      state.testRunnerPath || state.configuredTestRunner
    );
    if (root && chrome?.storage?.local?.set) {
      await chrome.storage.local.set({ savedRootDir: root });
    }
  }

  /** Calcule une empreinte sérialisée des champs significatifs de l'état. */
  static computeSignature(state) {
    return JSON.stringify([
      state.running, state.targetDir, state.activeProject, state.pid,
      state.hasRunTestsClip, state.hasExporter, state.hasBuildPackage,
      state.hasGit, state.hasTodo, state.hasSyntaxError, state.hasPathError,
      state.hasHeaderError, state.lastEvent, state.recentEvents,
      state.eventTimestamps, state.prevFiles, state.lockedFiles,
      state.stagedFiles, state.processedSeq
    ]);
  }
}
globalThis.GmcBgStatusHelper = GmcBgStatusHelper;

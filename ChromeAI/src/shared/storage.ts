// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** État courant du serveur watch_clipboard diffusé aux onglets. */
export interface WatcherState {
  running: boolean;
  extensionEnabled?: boolean;
  port?: number;
  targetDir: string | null;
  activeProject: string;
  pid?: number | null;
  command?: string | null;
  hasRunTestsClip?: boolean;
  hasExporter?: boolean;
  hasBuildPackage?: boolean;
  hasGit?: boolean;
  hasTodo?: boolean;
  hasSyntaxError?: boolean;
  hasPathError?: boolean;
  hasHeaderError?: boolean;
  testRunnerPath?: string | null;
  lastEvent?: string | null;
  lastError?: string | null;
  recentEvents?: string[];
  eventTimestamps?: Record<string, string>;
  prevFiles?: string[];
  lockedFiles?: string[];
  stagedFiles?: string[];
  processedHeaders?: string[];
  processedHeaderCounts?: Record<string, number>;
  processedSeq?: number;
  configuredTestRunner?: string;
  checkedAt?: string;
  [key: string]: unknown;
}

/**
 * Schéma typé des clés persistées dans chrome.storage.local.
 */
export interface ExtensionStorageSchema {
  watcherPort?: number;
  activeWatcherPort?: number;
  watcherApiToken?: string;
  watchClipboardState?: WatcherState;
  activeWorkspaceProject?: string;
  savedRootDir?: string;
  customRootDir?: string;
  savedTestRunner?: string;
  savedExtraArgs?: string;
  savedGitSelectedFiles?: string[];
  gmcExtensionEnabled?: boolean;
  gmcAutoCycle?: boolean;
  gmcAutoFix?: boolean;
  gmcTokenBudgetsByConv?: Record<string, unknown>;
  gmcPendingExportTokens?: Record<string, unknown>;
  pendingFreshExportAt?: number;
  gmcCustomPrompts?: Record<string, string>;
}
/** Retourne l'erreur Chrome runtime éventuelle sans exception. */
export function getRuntimeLastError(): string | null {
  try {
    if (typeof chrome !== "undefined" && chrome.runtime?.lastError) {
      return chrome.runtime.lastError.message || "Erreur runtime";
    }
  } catch {
    return null;
  }
  return null;
}

/** Lit des clés typées depuis chrome.storage.local (callback ou Promise). */
export async function getStorage<K extends keyof ExtensionStorageSchema>(
  keys: K[]
): Promise<Pick<ExtensionStorageSchema, K>> {
  if (typeof chrome === "undefined" || !chrome.storage?.local?.get) {
    return {} as Pick<ExtensionStorageSchema, K>;
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (raw: unknown) => {
      if (settled) return;
      settled = true;
      if (getRuntimeLastError()) {
        resolve({} as Pick<ExtensionStorageSchema, K>);
        return;
      }
      resolve((raw || {}) as Pick<ExtensionStorageSchema, K>);
    };
    const maybePromise: unknown = chrome.storage.local.get(keys, finish);
    if (maybePromise && typeof (maybePromise as Promise<unknown>).then === "function") {
      (maybePromise as Promise<unknown>).then(finish).catch(() => finish({}));
    }
  });
}

/** Écrit des paires clé/valeur typées dans chrome.storage.local. */
export async function setStorage(
  items: Partial<ExtensionStorageSchema>
): Promise<boolean> {
  if (typeof chrome === "undefined" || !chrome.storage?.local?.set) {
    return false;
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(!getRuntimeLastError());
    };
    const maybePromise: unknown = chrome.storage.local.set(items, finish);
    if (maybePromise && typeof (maybePromise as Promise<unknown>).then === "function") {
      (maybePromise as Promise<unknown>).then(finish).catch(() => {
        if (!settled) { settled = true; resolve(false); }
      });
    }
  });
}

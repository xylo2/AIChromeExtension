// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { WatcherState } from "./storage";

/** Réponse générique standardisée des routes du Service Worker. */
export interface BaseReply {
  ok?: boolean;
  error?: string;
}

/** Union discriminée de tous les messages internes ChromeAI. */
export type ExtensionMessage =
  | { type: "WAKEUP_WATCHER"; autoStart?: boolean; project?: string }
  | { type: "SET_EXTENSION_ENABLED"; enabled: boolean; project?: string }
  | { type: "GET_STATUS"; project?: string }
  | { type: "REFRESH_STATUS"; forceBroadcast?: boolean; softRefresh?: boolean; project?: string }
  | { type: "SET_ACTIVE_PROJECT"; project: string }
  | { type: "SET_PROJECT"; project: string }
  | { type: "START_WATCHER"; targetDir?: string; extraArgs?: string; browserCloseTimeoutSec?: number }
  | { type: "STOP_WATCHER" }
  | { type: "LOG_LOCAL_EVENT"; category?: string; message?: string }
  | { type: "GET_ACTIVITY_LOG"; clear?: boolean; systemOnly?: boolean }
  | { type: "SAVE_DIAG_CONFIG"; savedRootDir?: string; rootDir?: string; testRunner?: string; extraArgs?: string; watcherPort?: number }
  | { type: "LIST_WORKSPACE_PROJECTS"; project?: string }
  | { type: "READ_SAVED_FILE"; header: string }
  | { type: "GET_SYNTAX_ERROR" }
  | { type: "GET_PATH_ERROR" }
  | { type: "GET_HEADER_ERROR" }
  | { type: "PROCESS_CLIPBOARD_DIRECT"; text: string; project?: string }
  | { type: "RESOLVE_REQUESTED_FILES"; paths: string[]; includeTests?: boolean; project?: string }
  | { type: "GET_PROMPT_TEMPLATES"; project?: string }
  | { type: "GET_FILE_PREV_DIFF"; file: string }
  | { type: "RESTORE_FILE_PREV"; file: string }
  | { type: "TOGGLE_FILE_LOCK"; file: string }
  | { type: "RESET_FILE_EVENT"; subject: string }
  | { type: "IGNORE_FILE_EVENT"; subject: string }
  | { type: "GET_TODO_FILE"; file?: string; project?: string }
  | { type: "SAVE_TODO_FILE"; content: string; file?: string; project?: string }
  | { type: "BUILD_PACKAGE"; project?: string }
  | { type: "START_BUILD_PACKAGE"; project?: string }
  | { type: "POLL_BUILD_STREAM"; offset?: number; project?: string }
  | { type: "STOP_BUILD_PACKAGE"; project?: string }
  | { type: "EXPORT_FOLDERS"; project?: string }
  | { type: "EXPORT_PREVIEW"; subpaths?: string[]; extras?: string[]; project?: string }
  | { type: "EXPORT_PROJECT"; mode?: string; subpaths?: string[]; extras?: string[]; project?: string }
  | { type: "GET_TEST_RUNNER_ARGS"; project?: string }
  | { type: "GIT_STATUS"; project?: string }
  | { type: "GIT_DIFF_SELECTED"; files: string[]; project?: string }
  | { type: "GIT_COMMIT_CONTEXT"; files: string[]; project?: string }
  | { type: "GIT_REPAIR_AND_READ"; files: string[]; project?: string }
  | { type: "GIT_COMMIT"; message: string; files: string[]; project?: string }
  | { type: "POLL_TEST_STREAM"; offset?: number; project?: string }
  | { type: "STOP_PROJECT_TESTS"; project?: string }
  | { type: "RUN_PROJECT_TESTS"; injectIntoActiveTab?: boolean; failedTests?: string[]; extraArgs?: string[]; project?: string }
  | { type: "START_PROJECT_TESTS"; failedTests?: string[]; extraArgs?: string[]; project?: string }
  | { type: "GIT_PUSH"; remote?: string; branch?: string; project?: string }
  | { type: "JOURNAL_ENTRY"; entry: string; project?: string };

/** Messages diffusés du Service Worker vers les onglets IA actifs. */
export type TabPushMessage =
  | { type: "WATCHER_STATE_CHANGED"; state: WatcherState }
  | { type: "INSERT_TEST_RESULT"; output: string; passed: boolean };
/** Réponse enrichie contenant l'état du watcher et d'éventuelles aides. */
export interface WatcherActionReply extends BaseReply {
  state?: WatcherState | null;
  port?: number;
  wokeUp?: boolean;
  alreadyRunning?: boolean;
  missingHost?: boolean;
  installCommand?: string;
  [key: string]: unknown;
}

/** Vérifie que le contexte runtime de l'extension est encore valide. */
export function isRuntimeAlive(): boolean {
  try {
    return typeof chrome !== "undefined" && Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
}

/** Envoie un message typé au Service Worker en consommant chrome.runtime.lastError. */
export function sendRuntimeMessage<TReply extends BaseReply = WatcherActionReply>(
  message: ExtensionMessage
): Promise<TReply> {
  return new Promise((resolve) => {
    if (!isRuntimeAlive() || typeof chrome.runtime?.sendMessage !== "function") {
      resolve({ ok: false, error: "Contexte extension invalidé." } as TReply);
      return;
    }
    try {
      chrome.runtime.sendMessage(message, (response) => {
        if (!isRuntimeAlive() || chrome.runtime?.lastError) {
          const msg = chrome.runtime?.lastError?.message || "Contexte extension invalidé.";
          resolve({ ok: false, error: msg } as TReply);
          return;
        }
        resolve((response || { ok: false }) as TReply);
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erreur communication runtime.";
      resolve({ ok: false, error: msg } as TReply);
    }
  });
}

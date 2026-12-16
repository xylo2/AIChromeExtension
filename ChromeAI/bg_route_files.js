// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Routes HTTP de lecture, erreurs, protection et assemblage direct. */
class GmcBgRouteFiles {
  /** Resynchronise le jeton API depuis l'hôte natif sur décalage. */
  static async resyncApiToken(router, currentToken) {
    if (!router.svc.nativeHelper) return null;
    const freshToken = await router.svc.nativeHelper.fetchSessionToken();
    if (freshToken === null) {
      await chrome.storage.local.remove("watcherApiToken");
      return "";
    }
    if (!freshToken || freshToken === currentToken) return null;
    await chrome.storage.local.set({ watcherApiToken: freshToken });
    return freshToken;
  }

  /** Exécute une requête HTTP locale avec resynchronisation sur HTTP 401. */
  static async fetchWithTokenFallback(router, url, options, apiToken) {
    const auth = apiToken ? { "X-Watcher-Token": apiToken } : {};
    const res = await fetch(url, {
      ...options,
      headers: { ...(options?.headers || {}), ...auth },
    });
    if (res.status !== 401) return res;
    const nextToken = await GmcBgRouteFiles.resyncApiToken(router, apiToken);
    if (nextToken === null || nextToken === apiToken) return res;
    const retryAuth = nextToken ? { "X-Watcher-Token": nextToken } : {};
    return fetch(url, {
      ...options,
      headers: { ...(options?.headers || {}), ...retryAuth },
    });
  }
  /** Construit les routes de lecture de fichiers, erreurs et assemblage. */
  static buildFileErrorRoutes(router, message, msgProj) {
    const enc = encodeURIComponent;
    return {
      READ_SAVED_FILE: () => router.getJson(
        "/read-file?header=" + enc(message.header || ""), 5000
      ),
      GET_SYNTAX_ERROR: () => router.getJson("/last-syntax-error", 5000),
      GET_PATH_ERROR: () => router.getJson("/last-path-error", 5000),
      GET_HEADER_ERROR: () => router.getJson("/last-header-error", 5000),
      PROCESS_CLIPBOARD_DIRECT: async () => {
        const res = await router.postJson(
          "/process-clipboard",
          { text: String(message.text || "") },
          15000,
          "Erreur écriture directe."
        );
        if (res?.ok) {
          await router.svc.checkStatus(true, msgProj);
        }
        return res;
      },
      RESOLVE_REQUESTED_FILES: () => router.postWithProject(
        "/resolve-requested-files",
        {
          paths: Array.isArray(message.paths) ? message.paths : [],
          include_tests: Boolean(message.includeTests),
        },
        20000,
        "Erreur récupération fichiers.",
        msgProj
      ),
    };
  }

  /** Construit les routes de sauvegarde .prev, verrouillage et prompts. */
  static buildFileProtectionRoutes(router, message, msgProj) {
    const enc = encodeURIComponent;
    return {
      GET_PROMPT_TEMPLATES: () => router.getWithProject(
        "/prompt-templates", msgProj
      ),
      GET_FILE_PREV_DIFF: () => router.getJson(
        "/diff-file-prev?file=" + enc(message.file || ""), 5000
      ),
      RESTORE_FILE_PREV: () => router.postJson(
        "/restore-file-prev", { file: message.file || "" }, 8000, "Restauration KO."
      ),
      TOGGLE_FILE_LOCK: () => router.postJson(
        "/toggle-file-lock", { file: message.file || "" }, 8000, "Verrouillage KO."
      ),
      RESET_FILE_EVENT: () => router.postJson(
        "/reset-file-event", { subject: message.subject || "" }, 8000, "Reset KO."
      ),
      IGNORE_FILE_EVENT: () => router.postJson(
        "/ignore-file-event", { subject: message.subject || "" }, 8000, "Ignorer KO."
      ),
      GET_TODO_FILE: () => router.getWithProject(
        message.file ? "/todo-file?file=" + enc(message.file) : "/todo-file",
        msgProj
      ),
      SAVE_TODO_FILE: () => router.postWithProject(
        "/todo-file",
        { content: message.content || "", file: message.file || "" },
        10000,
        "Erreur sauvegarde TODO.",
        msgProj
      ),
    };
  }
}

globalThis.GmcBgRouteFiles = GmcBgRouteFiles;

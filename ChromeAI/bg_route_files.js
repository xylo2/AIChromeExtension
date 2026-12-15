// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Construction des routes fichiers, TODO, diagnostics et protections. */
class GmcBgRouteFiles {
  /** Construit les routes liées aux templates, TODO et diagnostics. */
  static buildFileErrorRoutes(router, message, msgProj) {
    const enc = encodeURIComponent;
    const rawFile = typeof message.file === "string"
      ? message.file.trim()
      : "";
    const todoFile = rawFile ? "?file=" + enc(rawFile) : "";
    const todoBody = {
      content: String(message.content || ""),
    };
    if (rawFile) {
      todoBody.file = rawFile;
    }
    return {
      GET_PROMPT_TEMPLATES: () =>
        router.getWithProject("/prompt-templates", msgProj),
      GET_TODO_FILE: () =>
        router.getWithProject("/todo-file" + todoFile, msgProj),
      SAVE_TODO_FILE: () =>
        router.postWithProject(
          "/todo-file",
          todoBody,
          10000,
          "Erreur sauvegarde TODO.",
          msgProj
        ),
      GET_SYNTAX_ERROR: () =>
        router.getJson(
          "/last-syntax-error",
          5000,
          "Erreur syntaxe indisponible."
        ),
      GET_PATH_ERROR: () =>
        router.getJson(
          "/last-path-error",
          5000,
          "Erreur emplacement indisponible."
        ),
      GET_HEADER_ERROR: () =>
        router.getJson(
          "/last-header-error",
          5000,
          "Erreur en-tête indisponible."
        ),
    };
  }

  /** Resynchronise le jeton API depuis l'hôte natif sur décalage. */
  static async resyncApiToken(router, currentToken) {
    const helper = router.svc.nativeHelper;
    if (!helper || typeof helper.fetchSessionToken !== "function") {
      return null;
    }
    const nativeTok = await helper.fetchSessionToken();
    if (nativeTok === null || nativeTok === currentToken) {
      return null;
    }
    if (nativeTok) {
      await chrome.storage.local.set({ watcherApiToken: nativeTok });
    } else {
      await chrome.storage.local.remove("watcherApiToken");
    }
    return nativeTok;
  }

  /** Exécute une requête HTTP locale avec resynchronisation sur HTTP 401. */
  static async fetchWithTokenFallback(router, url, options, apiToken) {
    /** Envoie la requête HTTP munie du jeton fourni. */
    const sendWith = (tok) => fetch(url, {
      ...options,
      headers: {
        ...(options?.headers || {}),
        ...(tok ? { "X-Watcher-Token": tok } : {}),
      },
    });
    let response = await sendWith(apiToken);
    if (response.status !== 401) {
      return response;
    }
    const syncedToken = await GmcBgRouteFiles.resyncApiToken(router, apiToken);
    if (syncedToken !== null) {
      response = await sendWith(syncedToken);
      if (response.status !== 401) {
        return response;
      }
    }
    if (apiToken) {
      response = await sendWith("");
      if (response.ok) {
        await chrome.storage.local.remove("watcherApiToken");
      }
    }
    return response;
  }

  /** Construit les routes de protection (.prev, verrouillage) et lecture. */
  static buildFileProtectionRoutes(router, message, msgProj) {
    const enc = encodeURIComponent;
    const subjVal = String(message.file || message.subject || "");
    const onlySubj = String(message.subject || "");
    const reqPaths = Array.isArray(message.paths) ? message.paths : [];
    const reqBody = {
      paths: reqPaths,
      include_tests: Boolean(message.includeTests),
    };
    return {
      GET_FILE_PREV_DIFF: () =>
        router.getJson(
          "/diff-file-prev?file=" + enc(subjVal),
          5000,
          "Diff .prev indisponible."
        ),
      RESTORE_FILE_PREV: () =>
        router.postJson(
          "/restore-file-prev",
          { file: subjVal },
          5000,
          "Restauration .prev KO."
        ),
      TOGGLE_FILE_LOCK: () =>
        router.postJson(
          "/toggle-file-lock",
          { file: subjVal },
          5000,
          "Verrouillage KO."
        ),
      PROCESS_CLIPBOARD_DIRECT: () =>
        router.postJson(
          "/process-clipboard",
          { text: String(message.text || "") },
          4500,
          "Assemblage direct KO."
        ),
      RESET_FILE_EVENT: () =>
        router.postJson(
          "/reset-file-event",
          { subject: onlySubj },
          5000,
          "Réinitialisation KO."
        ),
      IGNORE_FILE_EVENT: () =>
        router.postJson(
          "/ignore-file-event",
          { subject: onlySubj },
          5000,
          "Ignorer KO."
        ),
      READ_SAVED_FILE: () =>
        router.getJson(
          "/read-file?header=" + enc(message.header || ""),
          5000,
          "Lecture KO."
        ),
      RESOLVE_REQUESTED_FILES: () =>
        router.postWithProject(
          "/resolve-requested-files",
          reqBody,
          10000,
          "Résolution fichiers KO.",
          msgProj
        ),
    };
  }
}

globalThis.GmcBgRouteFiles = GmcBgRouteFiles;

// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Flux asynchrone de démarrage et d'arrêt du démon watch_clipboard. */
class GmcBgNativeFlow {
  /** Attend que le serveur HTTP réponde après le lancement natif. */
  static awaitNativeStartResult(svc, res, apiToken) {
    return new Promise((resolve) => {
      (async () => {
        if (!res.ok) {
          await chrome.storage.local.remove("watcherApiToken");
          resolve(res);
          return;
        }
        const finalState = await svc.waitForExpectedState(true, 8500);
        if (finalState?.running) {
          await chrome.storage.local.set({ watcherApiToken: apiToken });
          resolve({
            ok: true,
            response: res.response,
            state: finalState,
          });
          return;
        }
        const stderrHint = String(res.response?.stderr || "").trim();
        const errMsg = stderrHint
          ? `Échec démarrage watcher : ${stderrHint}`
          : "Le démon a démarré mais le serveur HTTP 127.0.0.1:18765 ne répond pas.";
        resolve({
          ok: false,
          error: errMsg,
          response: res.response,
          state: finalState,
        });
      })();
    });
  }

  /** Exécute la séquence complète de démarrage du watcher. */
  static async executeStartSequence(
    helper,
    svc,
    cleanTarget,
    extraArgs,
    explicitTimeoutSec
  ) {
    const current = await svc.checkStatus(false);
    if (current?.running) {
      return {
        ok: true,
        alreadyRunning: true,
        state: current,
      };
    }
    const stored = await chrome.storage.local.get("browserCloseTimeoutSec");
    const rawVal = stored?.browserCloseTimeoutSec ?? 60;
    const timeoutSec = explicitTimeoutSec ?? Number(rawVal);
    const apiToken = helper.generateSessionToken();
    await chrome.storage.local.set({ watcherApiToken: apiToken });
    return new Promise((resolve) => {
      helper.sendStartNativeMessage(
        cleanTarget,
        extraArgs,
        apiToken,
        async (res) => {
          const out = await GmcBgNativeFlow.awaitNativeStartResult(
            svc,
            res,
            apiToken
          );
          resolve(out);
        },
        timeoutSec
      );
    });
  }
  /** Arrête le serveur local watch_clipboard via POST /shutdown. */
  static async stopWatcherFlow(helper, svc) {
    svc.isStopping = true;
    helper.closeLifecyclePort();
    svc.consecutiveStatusFailures = svc.MAX_CONSECUTIVE_STATUS_FAILURES;
    svc.lastOnlineState = null;
    let stopError = "";
    try {
      const tok = await svc.getApiToken();
      const opts = {
        method: "POST",
        signal: AbortSignal.timeout(2500),
      };
      const res = await svc.fetchWithTokenFallback(
        svc.BASE_URL + "/shutdown",
        opts,
        tok
      );
      if (res && !res.ok && res.status !== 404) {
        stopError = "HTTP " + res.status + " lors de l'arrêt.";
      }
    } catch (err) {
      stopError = err?.message || "Serveur local injoignable.";
    }
    svc.consecutiveStatusFailures = svc.MAX_CONSECUTIVE_STATUS_FAILURES;
    svc.lastOnlineState = null;
    await chrome.storage.local.remove("watcherApiToken");
    const finalState = await svc.waitForExpectedState(false, 4500);
    svc.isStopping = false;
    if (finalState?.running) {
      return {
        ...finalState,
        ok: false,
        error: stopError || "Le processus watch_clipboard est toujours actif.",
      };
    }
    return {
      ...finalState,
      ok: true,
    };
  }
}

globalThis.GmcBgNativeFlow = GmcBgNativeFlow;

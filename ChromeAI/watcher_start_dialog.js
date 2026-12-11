// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Démarrage du watcher depuis la pastille OFF, popin d'erreur Native Messaging
 * et helpers de cycle de vie par onglet pour content.js.
 */
class WatcherStartDialogHelper {
  /** Lit le sous-projet épinglé dans sessionStorage pour l'onglet actif. */
  static readTabProject() {
    try {
      if (typeof sessionStorage !== "undefined") {
        const val = sessionStorage.getItem("gmcTabActiveProject");
        if (val !== null) return String(val).trim();
      }
    } catch (_e) {}
    return null;
  }

  /** Enregistre le sous-projet actif dans sessionStorage pour l'onglet courant. */
  static writeTabProject(proj) {
    try {
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.setItem("gmcTabActiveProject", String(proj || "").trim());
      }
    } catch (_e) {}
  }

  /** Attache les écouteurs nettoyant la barre de fichiers cités à l'envoi. */
  static bindClearFileReqOnSend(chatInjector, fileRequestDetector) {
    const clearBar = () => { fileRequestDetector?.clearBar?.(true); };
    const onKey = (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey && !ev.ctrlKey && !ev.altKey) {
        const inp = chatInjector?.findChatInputElement?.();
        if (!inp || ev.target === inp || inp.contains?.(ev.target)) clearBar();
      }
    };
    const onClick = (ev) => {
      const btn = ev.target?.closest?.("button, [role='button']");
      if (!btn || btn.closest?.(".gmc-floating-bar, .gmc-file-req-bar")) return;
      const meta = `${btn.getAttribute?.("aria-label") || ""} ${btn.getAttribute?.("title") || ""} ${btn.textContent || ""}`;
      if (/\b(?:envoyer|send|submit|ask|poser)\b/i.test(meta)) clearBar();
    };
    document.addEventListener?.("keydown", onKey, true);
    document.addEventListener?.("click", onClick, true);
    return () => {
      document.removeEventListener?.("keydown", onKey, true);
      document.removeEventListener?.("click", onClick, true);
    };
  }
  /** Affiche une alerte avec la commande d'enregistrement Native Messaging en cas d'échec. */
  static showStartErrorDialog(reply) {
    if (typeof document === "undefined" || !document.body?.appendChild) return;
    document.querySelector?.(".gmc-start-error-panel")?.remove?.();
    const extId = (typeof chrome !== "undefined" && chrome.runtime?.id) ? chrome.runtime.id : "<ID_EXTENSION>";
    const fallbackCmd = `python "C:\\git\\tools\\watch_clipboard\\install_native_host.py" ${extId}`;
    const rawCmd = String(reply?.installCommand || (reply?.missingHost ? fallbackCmd : "")).trim();
    const installCmd = rawCmd.replace(/([\\/])tools\1tools\1watch_clipboard/gi, "$1tools$1watch_clipboard");
    const detail = String(
      reply?.error
      || reply?.response?.error
      || (reply?.ok ? "Le démon a démarré mais le serveur HTTP 127.0.0.1:18765 ne répond pas." : "Échec du démarrage natif de watch_clipboard.")
    ).trim();
    const mk = (tag, cls, txt = "") => {
      const el = document.createElement(tag);
      el.className = cls;
      if (txt) el.textContent = txt;
      return el;
    };
    const panel = mk("div", "gmc-git-panel gmc-start-error-panel");
    const header = mk("div", "gmc-git-panel-header", reply?.missingHost ? "⚠️ Autorisation Native Messaging requise" : "❌ Échec démarrage Watch Clipboard");
    const body = mk("div", "gmc-git-panel-list");
    body.appendChild(mk("div", "gmc-git-item-row", detail));
    const actions = mk("div", "gmc-git-panel-actions");
    if (installCmd) {
      body.append(
        mk("div", "gmc-git-item-row", "Exécute cette commande dans PowerShell (en tant qu'Administrateur) pour enregistrer l'ID de l'extension :"),
        mk("pre", "gmc-test-output-pre", installCmd)
      );
      const copyBtn = mk("button", "gmc-git-btn-validate", "📋 Copier la commande");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", async (e) => {
        e?.stopPropagation?.();
        try { await navigator.clipboard.writeText(installCmd); } catch (_err) {}
        copyBtn.textContent = "✅ Copié !";
      });
      actions.appendChild(copyBtn);
    }
    const closeBtn = mk("button", "gmc-git-btn-close", "Fermer");
    closeBtn.type = "button";
    closeBtn.addEventListener("click", (e) => { e?.stopPropagation?.(); panel.remove(); });
    actions.appendChild(closeBtn);
    panel.append(header, body, actions);
    document.body.appendChild(panel);
    window.GmcPanelDragHelper?.attach?.(panel, header, "start_error_panel");
  }

  /** Démarre le watcher local sur clic de la pastille OFF et affiche l'aide en cas d'échec. */
  static startFromPill(ctrl) {
    const { els, sendBgMessage } = ctrl.ctx;
    if (ctrl.ctx.getWatcherState()?.running || ctrl.ctx.isStarting()) return;
    if (ctrl.auto?.autoFixEnabled !== false) ctrl.auto?.enableAutoFixOnStart();
    ctrl.ctx.setStarting(true);
    if (els.statusPill) els.statusPill.textContent = "⏳ Démarrage...";
    chrome.storage?.local?.get?.(["savedExtraArgs", "browserCloseTimeoutSec"], (res) => {
      sendBgMessage(
        {
          type: "START_WATCHER",
          targetDir: ".",
          extraArgs: (res?.savedExtraArgs || "").trim(),
          browserCloseTimeoutSec: res?.browserCloseTimeoutSec
        },
        (reply) => {
          ctrl.ctx.setStarting(false);
          if (reply?.state) ctrl.handleStateUpdate(reply.state);
          else ctrl.ctx.updateIndicators();
          if (!reply?.ok || (reply?.state && !reply.state.running)) {
            WatcherStartDialogHelper.showStartErrorDialog(reply || {});
          }
        }
      );
    });
  }
}
window.GmcWatcherStartDialogHelper = WatcherStartDialogHelper;

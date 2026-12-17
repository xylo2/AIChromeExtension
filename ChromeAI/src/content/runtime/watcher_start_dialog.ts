// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { FloatingBarControls } from "../ui/floating_bar_ui";
import { PanelDragHelper } from "../ui/panel_drag_helper";

/** Réponse retournée par START_WATCHER. */
export interface StartWatcherReply {
  ok?: boolean;
  error?: string;
  missingHost?: boolean;
  installCommand?: string;
  response?: { error?: string };
  state?: Record<string, unknown>;
}

/**
 * Démarrage du watcher depuis la pastille OFF, barre de repli
 * et helpers de cycle de vie par onglet pour content.ts.
 */
export class WatcherStartDialogHelper {
  /** Lit le sous-projet épinglé dans sessionStorage. */
  static readTabProject(): string | null {
    try {
      if (typeof sessionStorage !== "undefined") {
        const val = sessionStorage.getItem("gmcTabActiveProject");
        if (val !== null) return String(val).trim();
      }
    } catch {}
    return null;
  }

  /** Enregistre le sous-projet actif dans sessionStorage. */
  static writeTabProject(proj: string): void {
    try {
      if (typeof sessionStorage !== "undefined") {
        const clean = String(proj || "").trim();
        sessionStorage.setItem("gmcTabActiveProject", clean);
      }
    } catch {}
  }

  /** Construit la barre flottante de repli si besoin. */
  static createFallbackBar(): {
    floatingBar: HTMLDivElement;
    projectRow: HTMLDivElement;
    testsRow: HTMLDivElement;
    domRow: HTMLDivElement;
    els: FloatingBarControls;
  } {
    const fb = document.createElement("div");
    fb.className = "gmc-floating-bar";
    document.body.appendChild(fb);
    const sel = Object.assign(
      document.createElement("select"),
      { className: "gmc-project-select" }
    );
    const els: Record<string, HTMLElement> = { projectSelect: sel };
    const map: Array<[string, string]> = [
      ["statusPill", "gmc-global-status-pill"],
      ["budgetPill", "gmc-budget-pill"],
      ["autoSyntaxBtn", "gmc-auto-syntax-btn"],
      ["autoTestBtn", "gmc-auto-test-btn"],
      ["newChatBtn", "gmc-new-chat-btn"],
      ["todoBtn", "gmc-todo-btn"],
      ["exportBtn", "gmc-export-btn"],
      ["buildBtn", "gmc-build-btn"],
      ["buildLogBtn", "gmc-build-log-btn"],
      ["gitBtn", "gmc-git-btn"],
      ["commitMsgBtn", "gmc-commit-msg-btn"],
      ["testsBtn", "gmc-tests-btn"],
      ["rerunFailedBtn", "gmc-rerun-failed-btn"],
      ["testLogBtn", "gmc-test-log-btn"],
      ["coverageBtn", "gmc-coverage-btn"],
      ["eventPill", "gmc-global-event-pill"],
      ["purgeBtn", "gmc-purge-all-btn"],
      ["guidedBtn", "gmc-guided-btn"],
      ["nextChunkBtn", "gmc-next-chunk-btn"],
      ["yesBtn", "gmc-yes-btn"],
      ["nextBtn", "gmc-next-btn"],
      ["consignesBtn", "gmc-composer-consignes"],
      ["excuseBtn", "gmc-composer-excuse"],
    ];
    for (const [k, cls] of map) {
      els[k] = Object.assign(
        document.createElement("button"),
        { className: cls, style: { display: "none" } }
      );
    }
    return {
      floatingBar: fb,
      projectRow: document.createElement("div"),
      testsRow: document.createElement("div"),
      domRow: document.createElement("div"),
      els: els as unknown as FloatingBarControls,
    };
  }
  /** Nettoie la barre de fichiers cités lors de l'envoi. */
  static bindClearFileReqOnSend(
    chatInjector: { findChatInputElement?: () => HTMLElement | null } | null,
    detector: { clearBar?: (suppressCurrent?: boolean) => void } | null
  ): () => void {
    /** Supprime et mémorise la barre courante de fichiers cités. */
    const clearBar = () => {
      detector?.clearBar?.(true);
    };
    /** Efface la barre lorsque la touche Entrée soumet le champ actif. */
    const onKey = (ev: KeyboardEvent) => {
      const plain = !ev.shiftKey && !ev.ctrlKey && !ev.altKey;
      if (ev.key === "Enter" && plain) {
        const inp = chatInjector?.findChatInputElement?.();
        const hit = !inp || ev.target === inp
          || inp.contains?.(ev.target as Node);
        if (hit) clearBar();
      }
    };
    /** Efface la barre au clic sur un bouton natif d'envoi du chat. */
    const onClick = (ev: MouseEvent) => {
      const btn = (ev.target as Element | null)?.closest?.("button, [role='button']");
      const own = ".gmc-floating-bar, .gmc-file-req-bar";
      if (!btn || btn.closest?.(own)) return;
      const aria = btn.getAttribute?.("aria-label") || "";
      const title = btn.getAttribute?.("title") || "";
      const meta = `${aria} ${title} ${btn.textContent || ""}`;
      if (/\b(?:envoyer|send|submit|ask|poser)\b/i.test(meta)) {
        clearBar();
      }
    };
    document.addEventListener?.("keydown", onKey, true);
    document.addEventListener?.("click", onClick, true);
    return () => {
      document.removeEventListener?.("keydown", onKey, true);
      document.removeEventListener?.("click", onClick, true);
    };
  }

  /** Affiche la popin d'erreur Native Messaging. */
  static showStartErrorDialog(reply: StartWatcherReply): void {
    if (typeof document === "undefined" || !document.body) return;
    document.querySelector?.(".gmc-start-error-panel")?.remove?.();
    const hasId = typeof chrome !== "undefined" && chrome.runtime?.id;
    const extId = hasId ? chrome.runtime.id : "<ID_EXTENSION>";
    const pyScript = "C:\\git\\tools\\watch_clipboard"
      + "\\install_native_host.py";
    const fbCmd = `python "${pyScript}" ${extId}`;
    const rawCmd = String(
      reply?.installCommand || (reply?.missingHost ? fbCmd : "")
    ).trim();
    const dupRe = /([\\/])tools\1tools\1watch_clipboard/gi;
    const installCmd = rawCmd.replace(dupRe, "$1tools$1watch_clipboard");
    const defaultMsg = reply?.ok
      ? "Le serveur HTTP 127.0.0.1:18765 ne répond pas."
      : "Échec du démarrage natif de watch_clipboard.";
    const detail = String(
      reply?.error || reply?.response?.error || defaultMsg
    ).trim();
    /** Instancie un élément DOM avec classe et texte optionnel. */
    const mk = (tag: string, cls: string, txt = "") => {
      const el = document.createElement(tag);
      el.className = cls;
      if (txt) el.textContent = txt;
      return el;
    };
    const title = reply?.missingHost
      ? "⚠️ Autorisation Native Messaging requise"
      : "❌ Échec démarrage Watch Clipboard";
    const panel = mk("div", "gmc-git-panel gmc-start-error-panel");
    const header = mk("div", "gmc-git-panel-header", title);
    const body = mk("div", "gmc-git-panel-list");
    body.appendChild(mk("div", "gmc-git-item-row", detail));
    const actions = mk("div", "gmc-git-panel-actions");
    if (installCmd) {
      const hint = "Exécute cette commande dans PowerShell "
        + "(en tant qu'Administrateur) :";
      body.append(
        mk("div", "gmc-git-item-row", hint),
        mk("pre", "gmc-test-output-pre", installCmd)
      );
      const copyBtn = mk("button", "gmc-git-btn-validate", "📋 Copier") as HTMLButtonElement;
      copyBtn.type = "button";
      copyBtn.addEventListener("click", async (e) => {
        e?.stopPropagation?.();
        try {
          await navigator.clipboard.writeText(installCmd);
        } catch {}
        copyBtn.textContent = "✅ Copié !";
      });
      actions.appendChild(copyBtn);
    }
    const closeBtn = mk("button", "gmc-git-btn-close", "Fermer") as HTMLButtonElement;
    closeBtn.type = "button";
    closeBtn.addEventListener("click", (e) => {
      e?.stopPropagation?.();
      panel.remove();
    });
    actions.appendChild(closeBtn);
    panel.append(header, body, actions);
    document.body.appendChild(panel);
    PanelDragHelper.attach(panel, header, "start_error_panel");
  }

  /** Démarre le watcher local sur clic de la pastille OFF. */
  static startFromPill(ctrl: {
    auto?: { autoFixEnabled?: boolean; enableAutoFixOnStart?: () => void } | null;
    ctx: {
      els: Partial<FloatingBarControls>;
      getWatcherState?: () => { running?: boolean } | null;
      isStarting: () => boolean;
      setStarting: (v: boolean) => void;
      updateIndicators: () => void;
      sendBgMessage: (
        msg: Record<string, unknown>,
        cb: (reply?: StartWatcherReply) => void
      ) => void;
    };
    handleStateUpdate: (st: Record<string, unknown>) => void;
  }): void {
    const { els, sendBgMessage } = ctrl.ctx;
    if (ctrl.ctx.getWatcherState()?.running || ctrl.ctx.isStarting()) return;
    if (ctrl.auto?.autoFixEnabled !== false) ctrl.auto?.enableAutoFixOnStart?.();
    ctrl.ctx.setStarting(true);
    if (els.statusPill) els.statusPill.textContent = "⏳ Démarrage...";
    const keys = ["savedExtraArgs", "browserCloseTimeoutSec"];
    chrome.storage?.local?.get?.(keys, (res) => {
      sendBgMessage(
        {
          type: "START_WATCHER",
          targetDir: ".",
          extraArgs: String(res?.savedExtraArgs || "").trim(),
          browserCloseTimeoutSec: res?.browserCloseTimeoutSec,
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

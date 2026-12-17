// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

import type { WatcherState } from "../../shared/storage";
import { PanelDragHelper } from "./panel_drag_helper";

/** Dictionnaire des contrôles interactifs de la barre flottante. */
export interface FloatingBarControls {
  statusPill: HTMLButtonElement;
  projectSelect: HTMLSelectElement;
  budgetPill: HTMLButtonElement;
  autoSyntaxBtn: HTMLButtonElement;
  autoTestBtn: HTMLButtonElement;
  newChatBtn: HTMLButtonElement;
  todoBtn: HTMLButtonElement;
  exportBtn: HTMLButtonElement;
  nextChunkBtn: HTMLButtonElement;
  buildBtn: HTMLButtonElement;
  buildLogBtn: HTMLButtonElement;
  gitBtn: HTMLButtonElement;
  commitMsgBtn: HTMLButtonElement;
  testsBtn: HTMLButtonElement;
  rerunFailedBtn: HTMLButtonElement;
  testLogBtn: HTMLButtonElement;
  coverageBtn: HTMLButtonElement;
  eventPill: HTMLButtonElement;
  purgeBtn: HTMLButtonElement;
  guidedBtn: HTMLButtonElement;
  yesBtn: HTMLButtonElement;
  nextBtn: HTMLButtonElement;
  consignesBtn: HTMLButtonElement;
  excuseBtn: HTMLButtonElement;
}

/** Capacités stables mémorisées par projet pour éviter tout clignotement. */
interface StableProjectCaps {
  hasTodo: boolean;
  hasExporter: boolean;
  hasBuildPackage: boolean;
  hasGit: boolean;
  hasRunTestsClip: boolean;
}

/** Construction DOM, positionnement et synchronisation de la barre flottante. */
export class FloatingBarUiHelper {
  static _knownCapsByProject = new Map<string, StableProjectCaps>();
  static _lastKnownCaps: StableProjectCaps | null = null;

  /** Crée un bouton stylisé dans la barre flottante. */
  static makeBtn(
    cls: string,
    label: string,
    title = "",
    hidden = false
  ): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = cls;
    btn.textContent = label;
    if (title) btn.title = title;
    if (hidden) btn.style.display = "none";
    return btn;
  }

  /** Attache la barre flottante au body si elle a été détachée par la SPA. */
  static ensureBarAttached(floatingBar: HTMLElement | null): void {
    if (!floatingBar || typeof document === "undefined" || !document.body) {
      return;
    }
    if (floatingBar.getAttribute?.("data-gmc-live") === "false") return;
    if (!floatingBar.isConnected || !floatingBar.parentElement) {
      document.body.appendChild(floatingBar);
    }
  }

  /** Indique si un nœud appartient à l'interface ChromeAI. */
  private static _isOwnUiNode(node: Node | null): boolean {
    if (!node || node.nodeType !== 1) return false;
    const el = node as Element;
    const cls = String(el.className || "");
    const ownSel = ".gmc-floating-bar, .gmc-git-panel, .gmc-placeholder";
    return cls.includes("gmc-") || Boolean(el.closest?.(ownSel));
  }

  /** Indique si une mutation DOM est externe à l'interface ChromeAI. */
  static isExternalMutation(records: Iterable<MutationRecord>): boolean {
    return Array.from(records || []).some((rec) => {
      const added = Array.from(rec.addedNodes || []);
      const removed = Array.from(rec.removedNodes || []);
      return added.some((n) => !FloatingBarUiHelper._isOwnUiNode(n))
        || removed.some((n) => !FloatingBarUiHelper._isOwnUiNode(n));
    });
  }

  /** Supprime les éléments DOM injectés par une instance précédente. */
  static cleanupExtensionDom(
    blockManager: { trackedBlocks?: unknown[] } | null = null
  ): void {
    const selectors = [
      ".gmc-floating-bar",
      ".gmc-git-panel",
      ".gmc-consignes-menu",
      ".gmc-prompt-queue-pill",
      ".gmc-missing-prompt-panel",
      ".gmc-budget-pill",
      ".gmc-composer-quick-group",
      ".gmc-file-req-bar",
    ];
    for (const sel of selectors) {
      document.querySelectorAll?.(sel)?.forEach?.((el) => {
        el.setAttribute?.("data-gmc-live", "false");
        el.remove?.();
      });
    }
    if (blockManager?.trackedBlocks) blockManager.trackedBlocks = [];
  }

  /** Instancie le dictionnaire des boutons et contrôles de la barre. */
  private static _createBarControls(): FloatingBarControls {
    const mk = FloatingBarUiHelper.makeBtn;
    const projectSelect = Object.assign(document.createElement("select"), {
      className: "gmc-project-select",
      title: "Sélectionner le projet actif",
    });
    return {
      statusPill: mk("gmc-global-status-pill", "", "", true),
      projectSelect,
      budgetPill: mk("gmc-budget-pill", "📊 0 / 1M tok", "Vérifier tokens", true),
      autoSyntaxBtn: mk("gmc-auto-syntax-btn", "⚡ Fix ON", "Auto-fix syntaxe"),
      autoTestBtn: mk("gmc-auto-test-btn", "🔄 Cycle OFF", "Cycle automatique"),
      newChatBtn: mk("gmc-new-chat-btn", "💬 Nouveau chat", "Nouveau chat"),
      todoBtn: mk("gmc-todo-btn", "📝 TODO", "Afficher TODO.md", true),
      exportBtn: mk("gmc-export-btn", "📦 Exporter", "Exporter le projet", true),
      nextChunkBtn: mk("gmc-next-chunk-btn", "📤 Lot suivant", "Lot suivant", true),
      buildBtn: mk("gmc-build-btn", "🔨 Générer le package", "Build package", true),
      buildLogBtn: mk("gmc-build-log-btn", "📋 Log build", "Log de build", true),
      gitBtn: mk("gmc-git-btn", "🔀 Modifications Git", "Afficher git status", true),
      commitMsgBtn: mk("gmc-commit-msg-btn", "✍️ Générer commit", "Commit", true),
      testsBtn: mk("gmc-tests-btn", "🧪 Lancer les tests", "Lancer les tests", true),
      rerunFailedBtn: mk(
        "gmc-rerun-failed-btn",
        "🎯 Relancer les tests KO (0)",
        "Tests KO",
        true
      ),
      testLogBtn: mk("gmc-test-log-btn", "📄 Sortie tests", "Sortie tests", true),
      coverageBtn: mk("gmc-coverage-btn", "📊 Couverture", "Couverture", true),
      eventPill: mk("gmc-global-event-pill", "ℹ️ Prêt", "Suivi d'assemblage", true),
      purgeBtn: mk("gmc-purge-all-btn", "🧹 Purger DOM", "Purger les blocs", true),
      guidedBtn: mk("gmc-guided-btn", "🚨 Action", "Action guidée", true),
      yesBtn: mk("gmc-composer-btn gmc-quick-yes-btn", "Oui", "Envoyer Oui"),
      nextBtn: mk("gmc-composer-btn gmc-quick-next-btn", "Continue", "Continue"),
      consignesBtn: mk("gmc-composer-btn gmc-composer-consignes", "💡 Consignes ▾"),
      excuseBtn: mk("gmc-composer-btn gmc-composer-excuse", "😅 Excuse"),
    };
  }
  /** Construit la barre flottante, ses rangées et l'objet els. */
  static buildBarElements(): {
    floatingBar: HTMLDivElement;
    projectRow: HTMLDivElement;
    testsRow: HTMLDivElement;
    domRow: HTMLDivElement;
    els: FloatingBarControls;
  } {
    document.querySelectorAll?.(".gmc-floating-bar")?.forEach?.((b) => b.remove?.());
    document.querySelectorAll?.(".gmc-project-select")?.forEach?.((s) => s.remove?.());
    const floatingBar = document.createElement("div");
    floatingBar.className = "gmc-floating-bar";
    floatingBar.setAttribute?.("role", "region");
    floatingBar.setAttribute?.("aria-label", "Barre d'outils Watch Clipboard");
    /** Crée une rangée interne de la barre flottante. */
    const mkRow = (cls: string) => Object.assign(
      document.createElement("div"),
      { className: `gmc-floating-row ${cls}` }
    );
    const serviceRow = mkRow("gmc-floating-row-status");
    const projectRow = mkRow("gmc-floating-row-actions");
    const testsRow = mkRow("gmc-floating-row-tests");
    const domRow = mkRow("gmc-floating-row-dom");
    const els = FloatingBarUiHelper._createBarControls();
    serviceRow.append(els.projectSelect, els.autoSyntaxBtn, els.autoTestBtn);
    projectRow.append(
      els.newChatBtn,
      els.todoBtn,
      els.exportBtn,
      els.nextChunkBtn,
      els.buildBtn,
      els.buildLogBtn,
      els.gitBtn,
      els.commitMsgBtn
    );
    testsRow.append(
      els.testsBtn,
      els.rerunFailedBtn,
      els.testLogBtn,
      els.coverageBtn
    );
    domRow.append(els.eventPill, els.purgeBtn);
    floatingBar.append(serviceRow, projectRow, testsRow, domRow);
    document.body?.appendChild?.(floatingBar);
    PanelDragHelper.attach(floatingBar, floatingBar, "floating_bar");
    return { floatingBar, projectRow, testsRow, domRow, els };
  }

  /** Attache les boutons rapides dans le groupe du compositeur. */
  static attachQuickButtons(
    composerUi: { groupEl?: HTMLElement } | null,
    els: FloatingBarControls | null
  ): void {
    if (!composerUi?.groupEl || !els) return;
    composerUi.groupEl.append(
      els.yesBtn,
      els.nextBtn,
      els.consignesBtn,
      els.excuseBtn,
      els.guidedBtn
    );
  }

  /** Met à jour les options du sélecteur de sous-projet actif. */
  static renderProjectOptions(
    selectEl: HTMLSelectElement | null,
    list: string[],
    activeProj: string
  ): void {
    if (!selectEl) return;
    const cleanActive = String(activeProj || "").trim();
    const merged = Array.from(
      new Set([...(list || []), ...(cleanActive ? [cleanActive] : [])])
    );
    while (selectEl.firstChild) selectEl.removeChild(selectEl.firstChild);
    const rootOpt = document.createElement("option");
    rootOpt.value = "";
    rootOpt.textContent = "📁 . (Racine)";
    selectEl.appendChild(rootOpt);
    for (const proj of merged) {
      const opt = document.createElement("option");
      opt.value = proj;
      opt.textContent = `📁 ${proj}`;
      selectEl.appendChild(opt);
    }
    selectEl.value = cleanActive;
  }

  /** Produit un libellé synthétique sécurisé pour la pastille d'événement. */
  static formatCleanEventPill(state: Partial<WatcherState> | null | undefined): {
    text: string;
    cls: string;
    isNonFunc: boolean;
  } {
    const raw = String(state?.lastEvent || "").trim();
    const rules: Array<[boolean, string, string]> = [
      [Boolean(state?.hasHeaderError) || /^\[ENT[ÊE]TE CASS[ÉE]\]/i.test(raw), "⚠️ [ENTÊTE CASSÉ]", "state-fail"],
      [Boolean(state?.hasPathError) || /^\[BLOQU[EÉ]\]/i.test(raw), "⛔ [BLOQUÉ]", "state-fail"],
      [Boolean(state?.hasSyntaxError) || /^\[SYNTAXE\]/i.test(raw), "⚠️ [SYNTAXE]", "state-fail"],
      [/^\[TRUNC\]/i.test(raw), "✂️ [TRUNC]", "state-fail"],
      [/^\[TAILLE\]/i.test(raw), "📏 [TAILLE]", "state-warn"],
      [Boolean(state?.hasPendingParts) || /^\[ATTENTE\]/i.test(raw), "⏳ [EN ATTENTE]", "state-warn"],
      [/^\[VERROUILL[EÉ]\]/i.test(raw), "🔒 [VERROUILLÉ]", ""],
      [/^\[D[ÉE]VERROUILL[EÉ]\]/i.test(raw), "🔓 [DÉVERROUILLÉ]", ""],
      [/^\[SUPPRIM[EÉ]\]/i.test(raw), "🗑️ [SUPPRIMÉ]", ""],
      [/^\[COMPLET\]/i.test(raw), "✅ [COMPLET]", "state-pass"],
      [/^\[OK\]/i.test(raw), "✅ [OK]", "state-pass"],
    ];
    for (const [cond, text, cls] of rules) {
      if (cond) {
        return {
          text,
          cls,
          isNonFunc: cls === "state-fail" || cls === "state-warn",
        };
      }
    }
    return { text: "ℹ️ Prêt", cls: "", isNonFunc: false };
  }

  /** Résout les capacités stables d'un projet sans clignotement au réveil. */
  private static _resolveStableCaps(
    st: Partial<WatcherState> | null | undefined,
    selectEl: HTMLSelectElement | null
  ): StableProjectCaps {
    const proj = String(st?.activeProject || selectEl?.value || "").trim();
    if (st?.running) {
      const caps: StableProjectCaps = {
        hasTodo: Boolean(st.hasTodo),
        hasExporter: Boolean(st.hasExporter),
        hasBuildPackage: Boolean(st.hasBuildPackage),
        hasGit: Boolean(st.hasGit),
        hasRunTestsClip: Boolean(st.hasRunTestsClip),
      };
      FloatingBarUiHelper._knownCapsByProject.set(proj, caps);
      FloatingBarUiHelper._lastKnownCaps = caps;
      return caps;
    }
    const cached = FloatingBarUiHelper._knownCapsByProject.get(proj)
      || FloatingBarUiHelper._lastKnownCaps;
    if (cached) return cached;
    return {
      hasTodo: true,
      hasExporter: true,
      hasBuildPackage: false,
      hasGit: true,
      hasRunTestsClip: true,
    };
  }

  /** Affiche ou masque un bouton selon la condition donnée. */
  private static _toggleElDisplay(
    el: HTMLElement | null | undefined,
    cond: boolean,
    displayMode = "inline-flex"
  ): void {
    if (el?.style) el.style.display = cond ? displayMode : "none";
  }

  /** Synchronise la visibilité des contrôles selon l'interrupteur maître. */
  static syncBarVisibility(ctx: {
    floatingBar: HTMLElement | null;
    els: FloatingBarControls;
    watcherState: Partial<WatcherState> | null | undefined;
    setBtnState?: (btn: HTMLButtonElement | null, cls: string | null, txt: string) => void;
    canRequestCommitMsg?: boolean;
    todoPanel?: { close?: () => void } | null;
    eventHistoryPanel?: { close?: () => void; refresh?: (st: unknown) => void } | null;
    eventsCtrl?: {
      buildRunner?: { panel?: { fullReport?: string } };
      syncToggleButtons?: () => void;
    } | null;
    testActions?: {
      panel?: { fullReport?: string };
      renderCoverageIndicator?: () => void;
    } | null;
  }): void {
    const { floatingBar, els, watcherState: st, setBtnState } = ctx;
    FloatingBarUiHelper.ensureBarAttached(floatingBar);
    const enabled = st?.extensionEnabled !== false;
    if (floatingBar) floatingBar.style.display = enabled ? "flex" : "none";
    if (!enabled) {
      ctx.todoPanel?.close?.();
      ctx.eventHistoryPanel?.close?.();
      return;
    }
    const caps = FloatingBarUiHelper._resolveStableCaps(st, els.projectSelect);
    const showIf = FloatingBarUiHelper._toggleElDisplay;
    showIf(els.projectSelect, true, "inline-block");
    showIf(els.autoSyntaxBtn, true);
    showIf(els.autoTestBtn, true);
    showIf(els.newChatBtn, true);
    showIf(els.todoBtn, caps.hasTodo);
    showIf(els.exportBtn, caps.hasExporter);
    showIf(els.buildBtn, caps.hasBuildPackage);
    showIf(els.buildLogBtn, Boolean(ctx.eventsCtrl?.buildRunner?.panel?.fullReport));
    showIf(els.gitBtn, caps.hasGit);
    showIf(els.commitMsgBtn, Boolean(caps.hasGit && ctx.canRequestCommitMsg));
    showIf(els.testsBtn, caps.hasRunTestsClip);
    showIf(els.testLogBtn, Boolean(ctx.testActions?.panel?.fullReport));
    showIf(els.eventPill, true);
    showIf(els.purgeBtn, true);
    const pill = FloatingBarUiHelper.formatCleanEventPill(st);
    setBtnState?.(els.eventPill, pill.cls || null, pill.text);
    els.eventPill.title = st?.lastEvent
      ? `${st.lastEvent} (cliquer pour le suivi)`
      : "Suivi d'assemblage";
    ctx.eventsCtrl?.syncToggleButtons?.();
    ctx.testActions?.renderCoverageIndicator?.();
    ctx.eventHistoryPanel?.refresh?.(st);
  }
}

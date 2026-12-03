// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Construction et nettoyage DOM de la barre flottante ChromeAI et du sélecteur de projets.
 */
class FloatingBarUiHelper {
  /** Crée un bouton standardisé dans une rangée de la barre flottante. */
  static makeBarButton(floatingBar, parent, cls, text, title = "", hidden = false, ariaLabel = "") {
    const firstCls = cls.split(" ").at(0);
    let el = floatingBar.querySelector("." + firstCls) || parent.querySelector("." + firstCls);
    if (!el) {
      el = document.createElement("button");
      el.type = "button";
      el.className = cls;
      el.textContent = text;
      if (hidden) el.style.display = "none";
    }
    if (title) el.title = title;
    el.setAttribute?.("aria-label", ariaLabel || title || text);
    if (el.parentElement !== parent) parent.appendChild(el);
    return el;
  }

  /** Initialise la barre flottante, ses 3 rangées, le sélecteur projet et tous ses boutons. */
  static buildBarElements() {
    let floatingBar = document.querySelector(".gmc-floating-bar");
    if (!floatingBar) {
      floatingBar = document.createElement("div");
      floatingBar.className = "gmc-floating-bar";
      document.body.appendChild(floatingBar);
    }
    floatingBar.setAttribute?.("role", "region");
    floatingBar.setAttribute?.("aria-label", "Barre d'outils Watch Clipboard");
    floatingBar.querySelector(".gmc-floating-row-tests")?.remove();
    const ensureRow = (cls) => {
      let row = floatingBar.querySelector("." + cls);
      if (!row) { row = document.createElement("div"); row.className = "gmc-floating-row " + cls; floatingBar.appendChild(row); }
      return row;
    };
    const serviceRow = ensureRow("gmc-floating-row-status");
    const projectRow = ensureRow("gmc-floating-row-actions");
    const domRow = ensureRow("gmc-floating-row-dom");
    let projectSelect = floatingBar.querySelector(".gmc-project-select") || serviceRow.querySelector(".gmc-project-select");
    if (!projectSelect) { projectSelect = document.createElement("select"); projectSelect.className = "gmc-project-select"; projectSelect.style.display = "none"; }
    projectSelect.title = "Sélectionner le projet actif";
    projectSelect.setAttribute?.("aria-label", "Sélectionner le projet actif");
    const mk = (parent, cls, text, title, hidden, aria) => FloatingBarUiHelper.makeBarButton(floatingBar, parent, cls, text, title, hidden, aria);
    const els = {
      statusPill: mk(serviceRow, "gmc-global-status-pill offline", "🔴 Watcher OFF", "Démarrer ou inspecter Watch Clipboard", false, "Statut Watch Clipboard"),
      projectSelect,
      budgetPill: mk(serviceRow, "gmc-budget-pill", "📊 0 tok", "Budget de contexte actif", true, "Budget estimé de tokens"),
      autoSyntaxBtn: mk(serviceRow, "gmc-auto-syntax-btn", "⚡ Fix ON", "Corriger automatiquement les erreurs de syntaxe", true, "Correction automatique de syntaxe"),
      autoTestBtn: mk(serviceRow, "gmc-auto-test-btn", "🧪 Auto OFF", "Lancer automatiquement les tests après assemblage", true, "Exécution automatique des tests"),
      newChatBtn: mk(projectRow, "gmc-new-chat-btn", "🆕 Chat", "Ouvrir une nouvelle conversation AI vierge", true, "Ouvrir un nouveau chat"),
      todoBtn: mk(projectRow, "gmc-todo-btn", "📝 TODO", "Afficher le fichier TODO.md du projet actif", true, "Afficher TODO.md"),
      exportBtn: mk(projectRow, "gmc-export-btn", "📦 Exporter", "Exporter le projet vers le chat", true, "Exporter le projet"),
      buildBtn: mk(projectRow, "gmc-build-btn", "🔨 Build", "Générer le package (tools/build_package.py)", true, "Générer le package"),
      buildLogBtn: mk(projectRow, "gmc-build-log-btn", "📄 Sortie build", "Afficher le journal de build", true, "Afficher le journal de build"),
      gitBtn: mk(projectRow, "gmc-git-btn", "🔀 Git", "Inspecter les fichiers modifiés (Git status)", true, "Inspecter Git status"),
      commitMsgBtn: mk(projectRow, "gmc-commit-msg-btn", "💬 Msg commit", "Demander le message de commit à l'IA", true, "Demander le message de commit"),
      testsBtn: mk(projectRow, "gmc-tests-btn", "🧪 Tests", "Lancer la suite de tests unitaires", true, "Lancer les tests unitaires"),
      rerunFailedBtn: mk(projectRow, "gmc-rerun-failed-btn", "🎯 Relancer KO (0)", "Relancer uniquement les tests KO", true, "Relancer les tests en échec"),
      testLogBtn: mk(projectRow, "gmc-test-log-btn", "📋 Sortie tests", "Afficher le rapport complet des tests", true, "Afficher le rapport des tests"),
      coverageBtn: mk(projectRow, "gmc-coverage-btn", "📊 Couverture", "Insérer le rapport de couverture", true, "Afficher la couverture"),
      eventPill: mk(domRow, "gmc-global-event-pill", "", "Afficher les 10 derniers statuts de fichiers", true, "Dernier statut de fichier assemblé"),
      purgeBtn: mk(domRow, "gmc-purge-all-btn", "🧹 Purger DOM", "Purger tous les blocs de code du DOM", true, "Purger tous les blocs de code du DOM")
    };
    els.eventPill.setAttribute?.("aria-live", "polite");
    if (els.projectSelect.parentElement !== serviceRow) serviceRow.insertBefore(els.projectSelect, els.budgetPill);
    return { floatingBar, serviceRow, projectRow, domRow, els };
  }
  /** Attache les boutons rapides près du compositeur (Continue, jamais Suite seul -> erreurs serveur IA). */
  static attachQuickButtons(composerUi, els) {
    const mkQuick = (cls, text, title = "", hidden = false) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = ("gmc-composer-btn " + cls).trim();
      b.textContent = text;
      if (title) b.title = title;
      if (hidden) b.style.display = "none";
      composerUi.groupEl.appendChild(b);
      return b;
    };
    els.guidedBtn = mkQuick("gmc-composer-primary", "", "", true);
    els.nextChunkBtn = mkQuick("gmc-composer-primary", "", "Envoyer le lot suivant", true);
    els.yesBtn = mkQuick("", "Oui", "Envoyer « Oui »");
    els.nextBtn = mkQuick("", "Continue", "Envoyer « Continue »");
    els.excuseBtn = mkQuick("gmc-composer-muted", "🎲 Excuse", "Insérer une excuse");
  }

  /** Met à jour les options du sélecteur déroulant de projets. */
  static renderProjectOptions(selectEl, projects, activeProj) {
    const cleanActive = String(activeProj || "").trim();
    const list = Array.isArray(projects) ? projects : [];
    const sig = cleanActive + "|" + list.join(",");
    if (!selectEl.dataset) selectEl.dataset = {};
    if (selectEl.dataset.sig === sig) { selectEl.value = cleanActive; return; }
    selectEl.dataset.sig = sig;
    while (selectEl.firstChild) selectEl.removeChild(selectEl.firstChild);
    const rootOpt = document.createElement("option");
    rootOpt.value = "";
    rootOpt.textContent = "📁 . (Racine)";
    selectEl.appendChild(rootOpt);
    const allNames = cleanActive && !list.includes(cleanActive) ? [cleanActive, ...list] : list;
    for (const pName of allNames) {
      const opt = document.createElement("option");
      opt.value = pName;
      opt.textContent = "📂 " + pName;
      selectEl.appendChild(opt);
    }
    selectEl.value = cleanActive;
  }

  /** Nettoie intégralement les éléments et attributs injectés par l'extension dans le DOM. */
  static cleanupExtensionDom(blockManager) {
    window.__gmcInitialized = false;
    for (const item of blockManager?.trackedBlocks || []) {
      if (item?.isSecondaryInGroup && item.origParent && item.el?.parentNode && item.el.parentNode !== item.origParent) {
        item.origParent.insertBefore(item.el, item.origNextSibling || null);
      }
    }
    const panelSel = [".gmc-floating-bar", ".gmc-composer-quick-group", ".gmc-placeholder", ".gmc-purge-btn", ".gmc-verify-btn", ".gmc-batch-purge-btn", ".gmc-git-panel", ".gmc-commit-action-bar", ".gmc-svg-preview-tooltip", ".gmc-autosuite-banner"].join(", ");
    document.querySelectorAll(panelSel).forEach((node) => node.remove());
    const hiddenCls = ["gmc-collapsed-code", "gmc-spilled-hidden", "gmc-collapsed-turn", "gmc-grouped-secondary-block", "gmc-hidden-native-copy", "gmc-hidden-native-footer", "gmc-code-header-compact", "gmc-purged-code"];
    document.querySelectorAll("." + hiddenCls.join(", .")).forEach((el) => el.classList?.remove(...hiddenCls));
    document.querySelectorAll("[data-gmc-orig-lang]").forEach((el) => { if (el.dataset?.gmcOrigLang) el.textContent = el.dataset.gmcOrigLang; delete el.dataset.gmcOrigLang; });
    const attrs = ["data-gmc-processed", "data-gmc-commit-processed", "data-gmc-svg-bound", "data-gmc-hidden-card", "data-gmc-turn-state", "data-gmc-purged", "data-gmc-has-purge", "data-gmc-copy-watched"];
    document.querySelectorAll(attrs.map((a) => "[" + a + "]").join(", ")).forEach((el) => { attrs.forEach((a) => el.removeAttribute(a)); });
  }
}
window.GmcFloatingBarUiHelper = FloatingBarUiHelper;

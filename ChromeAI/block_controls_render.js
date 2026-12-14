// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/** Construction des placeholders et synchronisation visuelle des blocs. */
class GmcBlockControlsRender {
  /** Instancie l'objet de suivi d'un <pre> et sa carte placeholder. */
  static buildTrackedBlockItem(ui, pre, headerName, preExisting, mgr) {
    const placeholderEl = document.createElement("div");
    placeholderEl.className = "gmc-placeholder";
    const mainRow = document.createElement("div");
    mainRow.className = "gmc-placeholder-main";
    const labelEl = document.createElement("span");
    const actionsEl = document.createElement("div");
    actionsEl.className = "gmc-placeholder-actions";
    const groupListEl = document.createElement("div");
    groupListEl.className = "gmc-group-list";
    groupListEl.style.display = "none";
    const item = {
      el: pre, headerName, placeholderEl, mainRow, groupListEl, labelEl,
      toggleBtn: null, verifyBtn: null, batchBtn: null, downloadBtn: null,
      purgeButtons: [], spilledNodes: [], purged: false, preExisting,
      cardEl: placeholderEl, _groupPurgeBtn: null, _capturedPayload: "",
    };
    GmcBlockControlsRender.populateItemButtons(
      ui, item, actionsEl, headerName, mgr
    );
    mainRow.append(labelEl, actionsEl);
    placeholderEl.append(mainRow, groupListEl);
    return item;
  }

  /** Attache les boutons d'action sur un item de suivi nouvellement créé. */
  static populateItemButtons(ui, item, actionsEl, headerName, mgr) {
    item.toggleBtn = ui.createCardActionBtn(
      "gmc-toggle-btn", "Afficher", "Afficher ou masquer le code",
      () => mgr.toggleBlockDisplay(item)
    );
    item.verifyBtn = ui.createCardActionBtn(
      "gmc-verify-btn", "", "Vérifier ce bloc avec l'IA",
      () => mgr.verifyWithAi(item)
    );
    const verifySvg = window.GmcSvgSanitizerHelper?.buildIconSvg?.("verify")
      || document.createElement("svg");
    item.verifyBtn.appendChild?.(verifySvg);
    item.downloadBtn = ui.createDownloadBtn(
      item, (it) => mgr.extractCombinedCode(it)
    );
    item.placeholderPurgeBtn = ui.createPurgeBtn(
      item, (it) => mgr.copyAndPurgeSingle(it),
      (it) => mgr.captureTargetSnapshot?.(it)
    );
    item.batchBtn = ui.createCardActionBtn(
      "gmc-batch-purge-btn gmc-header-batch-btn",
      "📋 Copier & purger",
      "Copier et purger ce bloc et les suivants",
      () => mgr.copyAndPurgeFrom(item)
    );
    actionsEl.append(
      item.toggleBtn, item.downloadBtn, item.verifyBtn, item.placeholderPurgeBtn
    );
    const isTestRe = /(?:\.test\.(?:js|mjs|cjs|ts)|(?:^|\/)test_[^/]+\.py)$/i;
    if (typeof mgr?.onRunFileTest === "function" && isTestRe.test(headerName)) {
      item.testFileBtn = ui.createCardActionBtn(
        "gmc-test-file-btn", "🧪 Tester ce fichier", "Exécuter ce fichier de test",
        () => mgr.onRunFileTest(headerName)
      );
      actionsEl.appendChild(item.testFileBtn);
    }
  }
  /** Synchronise le libellé de langages et le bouton de lot de l'en-tête. */
  static syncHeaderAndBatchButton(ui, item, members, mgr) {
    const rem = typeof mgr.getUnpurgedBlocksFrom === "function"
      ? mgr.getUnpurgedBlocksFrom(item)
      : members.filter((m) => !mgr.isItemPurged(m));
    const wrapper = ui.spill.findCodeBlockWrapper(item.el);
    if (wrapper && ui.headerUi) {
      const langs = ui.formatCombinedLanguages(
        members.map((m) => ui.detectFileTypeBadge(m.headerName))
      );
      ui.headerUi.updateHeaderLanguageLabel(wrapper, langs);
    }
    if (item.batchBtn?.style && !item.awaitingWatcherAck) {
      item.batchBtn.style.display = rem.length === 0 ? "none" : "inline-flex";
      if (rem.length > 0) {
        const plural = rem.length > 1 ? "s" : "";
        item.batchBtn.textContent = mgr.isItemPurged(item)
          ? `📋 Copier le reste & purger (${rem.length} bloc${plural})`
          : (rem.length > 1
            ? `📋 Copier à partir d'ici & purger (${rem.length} blocs)`
            : "📋 Copier & purger");
      }
    }
  }

  /** Synchronise le contenu et les alertes d'un bloc individuel actif. */
  static syncSingleBlockContent(ui, item, mgr) {
    const code = mgr.extractSingleItemCode(item);
    const lineCount = code ? code.split("\n").length : 0;
    const hasSpill = Boolean(item.spilledNodes?.length > 0);
    ui.reintegrateSpilledIntoPre(item, code);
    const badge = ui.detectFileTypeBadge(item.headerName);
    const hasSvg = ui.isSvgCapableBadge(badge)
      && Boolean(ui.svgPreview?.hasSvg(code));
    item.hasSpill = hasSpill;
    if (item.downloadBtn?.style) {
      item.downloadBtn.style.display = hasSvg ? "inline-flex" : "none";
    }
    if (hasSvg && ui.svgPreview?.bindHoverTarget) {
      /** Extrait le texte complet du bloc pour l'aperçu SVG. */
      const getText = () => mgr.extractCombinedCode(item);
      ui.svgPreview.bindHoverTarget(item.placeholderEl, getText);
      ui.svgPreview.bindHoverTarget(item.el, getText);
    }
    item.placeholderEl.classList?.toggle("gmc-spilled", hasSpill);
    const oversized = !hasSpill && lineCount > ui.MAX_SAFE_LINES;
    item.placeholderEl.classList?.toggle("gmc-oversized", oversized);
    if (item.labelEl) {
      item.labelEl.textContent = mgr.formatLabel(
        item.headerName, lineCount, hasSpill, hasSvg
      );
    }
  }
}

window.GmcBlockControlsRender = GmcBlockControlsRender;

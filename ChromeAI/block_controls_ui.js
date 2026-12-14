// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Utilisateur_A

/**
 * Création des placeholders, boutons d'action et synchronisation visuelle.
 */
class BlockControlsUiHelper {
  /** Initialise l'assistant UI avec le détecteur et l'aperçu SVG. */
  constructor(spillDetector, svgPreview = null) {
    this.spill = spillDetector;
    this.svgPreview = svgPreview;
    this.headerUi = window.GmcBlockHeaderUiHelper
      ? new window.GmcBlockHeaderUiHelper()
      : null;
    this.MAX_SAFE_LINES = 75;
  }

  /** Vérifie si le badge correspond à un format affichable en SVG. */
  isSvgCapableBadge(badge) {
    return ["SVG", "HTML", "XML"].includes(String(badge || "").toUpperCase());
  }

  /** Déduit le badge d'extension en majuscules depuis l'en-tête FILE. */
  detectFileTypeBadge(headerName) {
    if (this.headerUi) return this.headerUi.detectFileTypeBadge(headerName);
    const cleanPath = String(headerName || "").split("|").at(0).trim();
    const ext = cleanPath.includes(".")
      ? cleanPath.split(".").pop().toUpperCase()
      : "TXT";
    return ext || "TXT";
  }

  /** Formate la liste des types de fichiers affichés. */
  formatCombinedLanguages(badges) {
    if (this.headerUi) return this.headerUi.formatCombinedLanguages(badges);
    const unique = Array.from(
      new Set(badges.map((b) => String(b || "").toLowerCase()))
    );
    if (unique.length <= 1) return unique.at(0) || "";
    if (unique.length === 2) return `${unique.at(0)} et ${unique.at(1)}`;
    return `${unique.slice(0, -1).join(", ")} et ${unique.at(-1)}`;
  }

  /** Crée un bouton d'action standardisé avec capture au pointeur. */
  createCardActionBtn(
    className, text, title, onClickFn, onPrepareFn = null
  ) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = text;
    btn.title = title;
    if (typeof onPrepareFn === "function") {
      /** Capture l'instantané du bloc avant le clic. */
      const prep = (e) => {
        e?.stopPropagation?.();
        onPrepareFn();
      };
      btn.addEventListener("pointerdown", prep);
      btn.addEventListener("mousedown", prep);
    }
    btn.addEventListener("click", (e) => {
      e?.stopPropagation?.();
      if (btn.disabled) return;
      return onClickFn();
    });
    return btn;
  }
  /** Rapatrie le code débordé dans le <pre>. */
  reintegrateSpilledIntoPre(item, combinedCode) {
    if (item?._mgrRef?.grouper?.reintegrateSpilledIntoPre) {
      item._mgrRef.grouper.reintegrateSpilledIntoPre(item, combinedCode);
      return;
    }
    const hasNodes = Array.isArray(item?.spilledNodes) && item.spilledNodes.length > 0;
    if (!item?.el || !hasNodes) return;
    item.spilledNodes.forEach((n) => n.classList?.add("gmc-spilled-hidden"));
  }

  /** Applique la purge DOM sur un bloc suivi. */
  applyDomPurge(item, customMessage, purgeDomNode = true) {
    if (item?._mgrRef?.grouper?.applyDomPurge) {
      return item._mgrRef.grouper.applyDomPurge(item, customMessage, purgeDomNode);
    }
    item.purged = true;
    item.purgeMessage = customMessage;
    item._capturedPayload = "";
    if (purgeDomNode) {
      const codeNode = item.el.tagName === "CODE"
        ? item.el
        : (item.el.querySelector("code") || item.el);
      codeNode.textContent = item.headerName
        ? `${item.headerName} — ${customMessage}`
        : customMessage;
      item.el.setAttribute("data-gmc-purged", "true");
      item.el.classList.add("gmc-purged-code", "gmc-collapsed-code");
    }
    (item.spilledNodes || []).forEach((n) => n.remove());
    item.spilledNodes = [];
    if (item.labelEl) {
      const hdr = item.headerName || "Bloc";
      item.labelEl.textContent = `✅ ${hdr} — ${customMessage}`;
    }
    (item.purgeButtons || []).forEach((btn) => {
      btn.disabled = true;
      btn.classList.add("gmc-purged-btn");
    });
    if (item.batchBtn?.style) {
      item.batchBtn.disabled = true;
      item.batchBtn.style.display = "none";
    }
    return true;
  }

  /** Crée un bouton de téléchargement .svg. */
  createDownloadBtn(item, getCodeFn) {
    /** Construit une icône vectorielle SVG. */
    const iconSvg = (kind) => (
      window.GmcSvgSanitizerHelper?.buildIconSvg?.(kind)
      || document.createElement("svg")
    );
    const btn = this.createCardActionBtn(
      "gmc-verify-btn gmc-svg-download-btn",
      "",
      "Télécharger l'image SVG (.svg)",
      () => {
        if (this.svgPreview?.downloadSvg(getCodeFn(item), item.headerName)) {
          btn.textContent = "";
          btn.appendChild?.(iconSvg("done"));
          btn.classList.add("gmc-verified-btn");
          setTimeout(() => {
            btn.textContent = "";
            btn.appendChild?.(iconSvg("download"));
            btn.classList.remove("gmc-verified-btn");
          }, 1400);
        }
      }
    );
    btn.style.display = "none";
    btn.appendChild?.(iconSvg("download"));
    return btn;
  }
  /** Crée un bouton d'action "Copier & purger". */
  createPurgeBtn(item, onPurgeFn, onPrepareFn = null) {
    const btn = this.createCardActionBtn(
      "gmc-purge-btn",
      "",
      "Copier ce bloc dans watch_clipboard et le purger du DOM",
      () => onPurgeFn(item),
      onPrepareFn ? () => onPrepareFn(item) : null
    );
    const copySvg = window.GmcSvgSanitizerHelper?.buildIconSvg?.("copy")
      || document.createElement("svg");
    btn.appendChild?.(copySvg);
    if (!Array.isArray(item.purgeButtons)) item.purgeButtons = [];
    item.purgeButtons.push(btn);
    return btn;
  }

  /** Attache les boutons d'action sur un item de suivi nouvellement créé. */
  _populateTrackedItemButtons(item, actionsEl, headerName, mgr) {
    item.toggleBtn = this.createCardActionBtn(
      "gmc-toggle-btn", "Afficher", "Afficher ou masquer le code",
      () => mgr.toggleBlockDisplay(item)
    );
    item.verifyBtn = this.createCardActionBtn(
      "gmc-verify-btn", "", "Vérifier ce bloc avec l'IA",
      () => mgr.verifyWithAi(item)
    );
    const verifySvg = window.GmcSvgSanitizerHelper?.buildIconSvg?.("verify")
      || document.createElement("svg");
    item.verifyBtn.appendChild?.(verifySvg);
    item.downloadBtn = this.createDownloadBtn(item, (it) => mgr.extractCombinedCode(it));
    item.placeholderPurgeBtn = this.createPurgeBtn(
      item, (it) => mgr.copyAndPurgeSingle(it), (it) => mgr.captureTargetSnapshot?.(it)
    );
    item.batchBtn = this.createCardActionBtn(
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
      item.testFileBtn = this.createCardActionBtn(
        "gmc-test-file-btn", "🧪 Tester ce fichier", "Exécuter ce fichier de test",
        () => mgr.onRunFileTest(headerName)
      );
      actionsEl.appendChild(item.testFileBtn);
    }
  }

  /** Instancie l'objet de suivi d'un <pre> et sa carte placeholder. */
  buildTrackedBlockItem(pre, headerName, preExisting, mgr) {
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
      cardEl: placeholderEl, _groupPurgeBtn: null, _capturedPayload: ""
    };
    this._populateTrackedItemButtons(item, actionsEl, headerName, mgr);
    mainRow.append(labelEl, actionsEl);
    placeholderEl.append(mainRow, groupListEl);
    return item;
  }
  /** Délègue l'attachement des boutons d'en-tête à BlockHeaderUiHelper. */
  attachHeaderControls(pre, item) {
    this.headerUi?.attachHeaderControls(this.spill, pre, item);
  }

  /** Synchronise le libellé de langages et le bouton de lot de l'en-tête. */
  _syncHeaderAndBatchButton(item, members, mgr) {
    const rem = typeof mgr.getUnpurgedBlocksFrom === "function"
      ? mgr.getUnpurgedBlocksFrom(item)
      : members.filter((m) => !mgr.isItemPurged(m));
    const wrapper = this.spill.findCodeBlockWrapper(item.el);
    if (wrapper && this.headerUi) {
      const langs = this.formatCombinedLanguages(
        members.map((m) => this.detectFileTypeBadge(m.headerName))
      );
      this.headerUi.updateHeaderLanguageLabel(wrapper, langs);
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
  _syncSingleBlockContent(item, mgr) {
    const code = mgr.extractSingleItemCode(item);
    const lineCount = code ? code.split("\n").length : 0;
    const hasSpill = Boolean(item.spilledNodes?.length > 0);
    this.reintegrateSpilledIntoPre(item, code);
    const badge = this.detectFileTypeBadge(item.headerName);
    const hasSvg = this.isSvgCapableBadge(badge) && Boolean(this.svgPreview?.hasSvg(code));
    item.hasSpill = hasSpill;
    if (item.downloadBtn?.style) {
      item.downloadBtn.style.display = hasSvg ? "inline-flex" : "none";
    }
    if (hasSvg && this.svgPreview?.bindHoverTarget) {
      /** Extrait le texte complet du bloc pour l'aperçu SVG. */
      const getText = () => mgr.extractCombinedCode(item);
      this.svgPreview.bindHoverTarget(item.placeholderEl, getText);
      this.svgPreview.bindHoverTarget(item.el, getText);
    }
    item.placeholderEl.classList?.toggle("gmc-spilled", hasSpill);
    const oversized = !hasSpill && lineCount > this.MAX_SAFE_LINES;
    item.placeholderEl.classList?.toggle("gmc-oversized", oversized);
    if (item.labelEl) {
      item.labelEl.textContent = mgr.formatLabel(
        item.headerName, lineCount, hasSpill, hasSvg
      );
    }
  }
  /** Synchronise le libellé, le style d'alerte et la visibilité. */
  syncItemVisuals(item, mgr) {
    mgr?.grouper?.hideNativeFooterCaution?.(this.spill, null, item.el);
    if (item.isSecondaryInGroup) {
      if (item.placeholderEl?.style) item.placeholderEl.style.display = "none";
      return;
    }
    if (item.placeholderEl?.style) item.placeholderEl.style.display = "flex";
    const hasGroup = Array.isArray(item.groupItems) && item.groupItems.length > 1;
    const members = hasGroup ? item.groupItems : [item];
    this._syncHeaderAndBatchButton(item, members, mgr);
    const isMulti = members.length > 1;
    item.placeholderEl.classList?.toggle("gmc-group-card", isMulti);
    if (item.mainRow?.style) item.mainRow.style.display = isMulti ? "none" : "flex";
    if (item.groupListEl?.style) item.groupListEl.style.display = isMulti ? "flex" : "none";
    if (isMulti) {
      mgr.grouper?.renderGroupMembersList(item, members, mgr, this);
      return;
    }
    if (!mgr.isItemPurged(item) && !item.awaitingWatcherAck) {
      this._syncSingleBlockContent(item, mgr);
    }
  }
}
window.GmcBlockControlsUiHelper = BlockControlsUiHelper;
